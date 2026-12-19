// Third-person agents (CONTRACT.md §12).
//  * procedural skinned mesh per team (one draw call per LOD, shared geometry + material),
//  * procedural animation from entity state (models/pose.js),
//  * third-person weapon in the right hand (viewmodel's buildWorldModel or a stand-in),
//  * CS-style capsule hitboxes that follow the pose (hitboxes.js),
//  * verlet ragdoll with world collision (models/ragdoll.js).
import * as THREE from 'three';
import { World } from '../core/world.js';
import { defCvar } from '../core/cvars.js';
import { buildSkeleton, BONE, HAND_R } from './models/skeleton.js';
import { buildAgent } from './models/agents.js';
import { VARIANTS } from './models/styles.js';
import { layoutAtlas, bakeAtlas, bakeAtlasAsync, vertexPaint } from './models/paint.js';
import { Animator, HOLDS, holdKind } from './models/pose.js';
import { makeHeldItem, vmAvailable } from './models/weapon.js';
import { Ragdoll } from './models/ragdoll.js';
import { createHitboxSet, poseHitboxes, debugDrawHitboxes, rayVsHitboxes } from './hitboxes.js';
export { rayVsHitboxes };

defCvar('r_drawhitboxes', 0, 0, 1, 'draw character hitbox capsules');
defCvar('r_character_async_bake', 0, 0, 1, 'bake agent textures time-sliced (shows vertex paint meanwhile)');
defCvar('r_character_lod_dist', 1500, 200, 8000, 'distance where agents switch to the low LOD');

const DEG = Math.PI / 180;
const IDENT = new THREE.Matrix4();
const cache = new Map();   // team -> assets
const nextVariant = { T: 0, CT: 0 };   // round-robin when the caller doesn't pick one

function flatTex(r, g, b, srgb, a = 255) {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/**
 * Shared per-team assets. Geometry is built synchronously (~50 ms); the texture atlas bakes
 * time-sliced in the background. Until it lands, the material shows per-vertex paint through
 * 1x1 placeholder maps (same shader program, so swapping maps later doesn't recompile).
 */
function teamAssets(team) {
  const key = team === 'CT' ? 'CT' : 'T';
  let a = cache.get(key);
  if (a) return a;
  const mb0 = buildAgent(key, 0), mb1 = buildAgent(key, 1);
  // high / ultra bake the atlas at 2048² (4x texels: legible weave, seams and eyes up close)
  const atlasSize = World.quality === 'low' || World.quality === 'medium' ? 1024 : 2048;
  const layout = layoutAtlas(mb0, atlasSize);
  const local1 = Float32Array.from(mb1.uv);            // island-local inches, before the remap
  layout.remap(mb1);
  const geo = [mb0.build(), mb1.build()];
  // island-local world-unit UVs drive a tiled weave detail normal (resolution independent of the
  // atlas: a thread every ~0.08" however large the garment's atlas island is)
  geo[0].setAttribute('agLocal', new THREE.Float32BufferAttribute(mb0.localUV, 2));
  geo[1].setAttribute('agLocal', new THREE.Float32BufferAttribute(local1, 2));
  const vcol = vertexPaint(mb0);
  geo[0].setAttribute('color', new THREE.BufferAttribute(vcol, 3));
  // LOD1 has different vertices: sample LOD0 colours by nearest bind position per island
  geo[1].setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo[1].attributes.position.count * 3).fill(0.35), 3));
  // per-vertex part names for variant tints (both LODs share the part order)
  const partNames = [mb0, mb1].map((mb) => {
    const out = new Array(mb.pos.length / 3);
    for (const is of mb.islands) for (let k = is.vStart; k < is.vEnd; k++) out[k] = is.part.name;
    return out;
  });
  // physical: a soft fabric sheen at grazing angles (most of an agent is cloth)
  const material = new THREE.MeshPhysicalMaterial({
    sheen: 0.4, sheenRoughness: 0.65, sheenColor: new THREE.Color(0.55, 0.53, 0.5),
    map: flatTex(255, 255, 255, true), normalMap: flatTex(128, 128, 255), roughnessMap: null, metalnessMap: null, aoMap: null,
    roughness: 0.9, metalness: 0, vertexColors: true,
  });
  const orm = flatTex(255, 235, 0, false, 0);
  material.roughnessMap = orm; material.metalnessMap = orm; material.aoMap = orm;
  material.roughness = 1; material.metalness = 1;
  // the renderer's screen-space AO already darkens ambient; keep the baked AO to cavities
  material.aoMapIntensity = 0.85;
  material.name = `agent_${key}`;
  skinShading(material);
  // hook the renderer's lighting patch now so the first visible frame doesn't recompile
  try { World.renderer?.setupMaterial?.(material); } catch (err) { /* renderer without hooks */ }
  a = { key, geo, material, partNames, variants: new Map(), tris: geo.map((g) => g.index.count / 3), ready: null, baked: false };
  const applyMaps = ({ maps }) => {
    material.map = maps.map; material.normalMap = maps.normalMap;
    material.roughnessMap = maps.ormMap; material.metalnessMap = maps.ormMap; material.aoMap = maps.ormMap;
    a.baked = true;
    for (const v of a.variants.values()) refreshVariantColors(a, v);
  };
  // Default: bake synchronously (one-time ~0.5-1 s per team, at match start) so an agent is
  // never seen untextured. r_character_async_bake 1 time-slices it behind the vertex paint.
  if (!World.cvar.r_character_async_bake) {
    try { applyMaps(bakeAtlas(mb0, atlasSize)); } catch (err) { console.error('[character] atlas bake failed', err); }
    a.ready = Promise.resolve();
  } else {
    a.ready = bakeAtlasAsync(mb0, layout).then(applyMaps).catch((err) => console.error('[character] atlas bake failed', err));
  }
  cache.set(key, a);
  return a;
}
/**
 * Skin shading on the shared agent material: the atlas ORM alpha marks skin texels, which get
 * wrapped sun diffuse tinted toward red (light scattering under the skin softens the
 * terminator) plus a thin back-scatter rim. Inserted after the direct-light loop so it composes
 * with the renderer's own lighting patch (which replaces only the include itself).
 */
let weaveTex = null;
/** Tileable 128² twill weave normal map (8 x 8 threads per tile). */
function weaveNormal() {
  if (weaveTex) return weaveTex;
  const N = 128, h = new Float32Array(N * N), d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x / N) * 8, v = (y / N) * 8;
    const iu = Math.floor(u), iv = Math.floor(v), fu = u - iu, fv = v - iv;
    const over = ((iu + iv * 2) % 4) < 2;           // 2/2 twill: diagonal wales
    const a = Math.sin(Math.PI * fv), b = Math.sin(Math.PI * fu);
    h[y * N + x] = over ? a * 0.9 + b * 0.25 : b * 0.9 + a * 0.25;
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (h[y * N + ((x + 1) % N)] - h[y * N + ((x - 1 + N) % N)]) * 2.2;
    const dy = (h[((y + 1) % N) * N + x] - h[((y - 1 + N) % N) * N + x]) * 2.2;
    const l = Math.hypot(dx, dy, 1), i = (y * N + x) * 4;
    d[i] = (-dx / l * 0.5 + 0.5) * 255; d[i + 1] = (-dy / l * 0.5 + 0.5) * 255; d[i + 2] = (1 / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  weaveTex = new THREE.DataTexture(d, N, N);
  weaveTex.wrapS = weaveTex.wrapT = THREE.RepeatWrapping;
  weaveTex.generateMipmaps = true; weaveTex.minFilter = THREE.LinearMipmapLinearFilter; weaveTex.magFilter = THREE.LinearFilter;
  weaveTex.anisotropy = 4; weaveTex.needsUpdate = true;
  return weaveTex;
}

function skinShading(m) {
  const agWeave = { value: weaveNormal() };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.agWeave = agWeave;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 agLocal;\nvarying vec2 vAgLocal;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvAgLocal = agLocal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D agWeave;\nvarying vec2 vAgLocal;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
#if defined( USE_NORMALMAP_TANGENTSPACE ) && defined( USE_ROUGHNESSMAP )
  {
    // cloth weave detail: only where the atlas says rough, non-metal, non-skin (i.e. fabric)
    vec4 agO = texture2D( roughnessMap, vRoughnessMapUv );
    float agCloth = ( 1.0 - agO.b ) * ( 1.0 - agO.a ) * smoothstep( 0.72, 0.86, agO.g );
    if ( agCloth > 0.01 ) {
      vec2 agUV = vAgLocal / 0.66;
      vec3 agN = texture2D( agWeave, agUV ).xyz * 2.0 - 1.0;
      mat3 agTBN = getTangentFrame( - vViewPosition, normal, agUV );
      normal = normalize( normal + agTBN * vec3( agN.xy * 0.55 * agCloth, 0.0 ) );
    }
  }
#endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
#if defined( USE_ROUGHNESSMAP ) && ( NUM_DIR_LIGHTS > 0 )
  {
    float agSSS = texture2D( roughnessMap, vRoughnessMapUv ).a;
    if ( agSSS > 0.02 ) {
      DirectionalLight agL = directionalLights[ 0 ];
      vec3 agC = directLight.color;          // sun after shadowing (last processed = sun when 1 light)
      #if ( NUM_DIR_LIGHTS > 1 )
        agC = agL.color;
      #endif
      float ndl = dot( geometryNormal, agL.direction );
      float wrap = max( 0.0, ( ndl + 0.45 ) / 1.45 ) - max( 0.0, ndl );
      float back = pow( clamp( 1.0 - abs( dot( geometryNormal, geometryViewDir ) ), 0.0, 1.0 ), 3.0 ) * max( 0.0, -ndl * 0.5 + 0.5 );
      reflectedLight.directDiffuse += agSSS * agC * material.diffuseColor * vec3( 1.0, 0.5, 0.36 ) * ( wrap * 0.3 + back * 0.12 );
    }
    {
      // silhouette rim, kept subtle (<= 0.15 of the light) and tinted from the sky, never the
      // sun's orange: sun luminance only where the sun actually reaches (shadowed directLight),
      // plus the local sky/ambient irradiance. Separates a figure from same-coloured plaster.
      DirectionalLight agL2 = directionalLights[ 0 ];
      vec3 agSunC = directLight.color;
      #if ( NUM_DIR_LIGHTS > 1 )
        agSunC = agL2.color;
      #endif
      const vec3 agLum = vec3( 0.2126, 0.7152, 0.0722 );
      vec3 agSky = vec3( 0.74, 0.84, 1.0 );
      float nv = clamp( dot( geometryNormal, geometryViewDir ), 0.0, 1.0 );
      float rim = pow( 1.0 - nv, 3.0 );
      float backLit = clamp( dot( -geometryViewDir, agL2.direction ) * 0.5 + 0.5, 0.0, 1.0 );
      float facing = clamp( dot( geometryNormal, agL2.direction ) + 0.35, 0.0, 1.0 );
      float agE = dot( agSunC, agLum ) * backLit * facing * 0.15 + dot( irradiance, agLum ) * RECIPROCAL_PI * 0.35;
      reflectedLight.directDiffuse += material.diffuseColor * agSky * rim * agE;
    }
  }
#endif`);
  };
  m.customProgramCacheKey = () => 'agentSkin3';
}

/**
 * Variant geometry: shares every attribute + index with the team geometry except `color`,
 * which carries the variant's per-part tint (times the vertex paint until the atlas bakes).
 */
function variantAssets(a, vi) {
  const list = VARIANTS[a.key] || [{ tint: {}, hide: [] }];
  const idx = ((vi % list.length) + list.length) % list.length;
  let v = a.variants.get(idx);
  if (v) return v;
  const def = list[idx];
  const rules = Object.entries(def.tint || {}).map(([re, c]) => [new RegExp(re), c]);
  v = { def, idx, geo: [], tints: [] };
  a.geo.forEach((base, lod) => {
    const g = new THREE.BufferGeometry();
    for (const [k, attr] of Object.entries(base.attributes)) if (k !== 'color') g.setAttribute(k, attr);
    g.setIndex(base.index);
    const n = base.attributes.position.count, tint = new Float32Array(n * 3).fill(1);
    const names = a.partNames[lod];
    for (let i = 0; i < n; i++) {
      for (const [re, c] of rules) if (re.test(names[i] || '')) { tint[i * 3] = c[0]; tint[i * 3 + 1] = c[1]; tint[i * 3 + 2] = c[2]; break; }
    }
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.boundingSphere = base.boundingSphere;
    v.geo.push(g); v.tints.push(tint);
  });
  refreshVariantColors(a, v);
  a.variants.set(idx, v);
  return v;
}
function refreshVariantColors(a, v) {
  v.geo.forEach((g, lod) => {
    const out = g.attributes.color.array, tint = v.tints[lod], ph = a.geo[lod].attributes.color.array;
    for (let i = 0; i < out.length; i++) out[i] = a.baked ? tint[i] : tint[i] * ph[i];
    g.attributes.color.needsUpdate = true;
  });
}

/** Resolves when the team's texture atlas has been baked. */
export function characterReady(team) { return teamAssets(team).ready; }
/** Start building both teams' assets early (e.g. during loading). */
export function preloadCharacters() { teamAssets('T'); teamAssets('CT'); return Promise.all([characterReady('T'), characterReady('CT')]); }
export function characterAssets(team) { return teamAssets(team); }

// one global 'fire' listener -> the shooter's model
let fireHooked = false;
function hookEvents() {
  if (fireHooked || !World.on) return;
  fireHooked = true;
  const agent = (e) => { const m = e?.ent?.model; return m && m._isAgent ? m : null; };
  World.on('fire', (e) => agent(e)?.anim.fire(e));
  World.on('grenade_pin', (e) => agent(e)?.anim.pin());
  World.on('grenade_throw', (e) => agent(e)?.anim.throwNade());
}

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _rootQ = new THREE.Quaternion(), _Y = new THREE.Vector3(0, 1, 0);

class CharacterModel {
  constructor(team, variant) {
    hookEvents();
    const A = teamAssets(team);
    this._isAgent = true;
    this.team = team === 'CT' ? 'CT' : 'T';
    const V = variantAssets(A, variant ?? nextVariant[this.team]++);
    this.variant = V.idx; this.variantName = V.def.name;
    this.root = new THREE.Group();
    this.root.name = `agent_${this.team}_${V.def.name || V.idx}`;
    const { bones, skeleton, root } = buildSkeleton();
    this.bones = bones; this.skeleton = skeleton;
    for (const b of V.def.hide || []) if (BONE[b] !== undefined) bones[BONE[b]].scale.setScalar(1e-4);
    this.root.add(root);
    this.meshes = V.geo.map((g, lod) => {
      const m = new THREE.SkinnedMesh(g, A.material);
      m.bind(skeleton, IDENT);
      m.castShadow = true; m.receiveShadow = true;
      m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 36, 0), 52);
      m.visible = lod === 0;
      m.name = `agent_${this.team}_lod${lod}`;
      this.root.add(m);
      return m;
    });
    this.lod = 0;
    this.anim = new Animator();
    this.hitboxes = createHitboxSet(this.team);
    this.held = null; this.heldKey = null; this.heldKind = null;
    this.rag = null;
    this.posed = false;
    this.dbg = null;
    this.rootQuat = new THREE.Quaternion();
  }

  onFire(e) { this.anim.fire(e); }

  _syncHeld(ent) {
    const kind = holdKind(ent);
    const key = ent?.active?.key || ent?.active?.def?.key || (kind === 'rifle' ? (this.team === 'CT' ? 'm4a4' : 'ak47') : kind);
    const vm = vmAvailable();
    if (key === this.heldKey && kind === this.heldKind && vm === this.heldVM) return;
    this.heldVM = vm;
    if (this.held) { this.held.removeFromParent(); }
    this.held = makeHeldItem(kind, key, this.team);
    this.heldKey = key; this.heldKind = kind;
    this.bones[BONE.hand_R].add(this.held);
    const ud = this.held.userData;
    this.anim.setHeld(kind, ud.butt, ud.lGrip);
  }

  update(ent, dt) {
    if (this.rag) {
      this.rag.step(dt);
      this.rag.apply(this);
      this._finish();
      return;
    }
    this._syncHeld(ent);
    const a = this.anim.update(ent, dt);
    a.apply(this.bones);
    this.root.position.copy(a.rootPos);
    this.root.rotation.set(0, a.rootYaw * DEG, 0);
    this.rootQuat.setFromAxisAngle(_Y, a.rootYaw * DEG);
    // weapon rigidly attached to the right hand (hand-local offset)
    if (this.held) {
      const hq = a.Qm[BONE.hand_R];
      _q.copy(hq).invert().multiply(a.weaponQuat);            // weapon rotation in hand space
      const rGrip = HOLDS[this.heldKind]?.rGrip;
      _v.copy(rGrip || _v.set(0, 0, 0)).applyQuaternion(_q).negate().add(HAND_R.grip);
      this.held.position.copy(_v);
      this.held.quaternion.copy(_q);
    }
    this.posed = true;
    this._finish();
  }

  _finish() {
    // LOD by camera distance (hysteresis)
    const cam = World.camera;
    if (cam) {
      const d = cam.position.distanceTo(this.root.position);
      const L = World.cvar.r_character_lod_dist || 1500;
      const want = this.lod === 0 ? (d > L * 1.05 ? 1 : 0) : (d < L * 0.95 ? 0 : 1);
      if (want !== this.lod) { this.lod = want; this.meshes[0].visible = want === 0; this.meshes[1].visible = want === 1; }
    }
    if (World.cvar.r_drawhitboxes) {
      poseHitboxes(this.hitboxes, this._Qm(), this._Pm(), this.root.position, this._rq());
      this.dbg = debugDrawHitboxes(World.scene || this.root.parent, this.hitboxes, this.dbg);
      this.dbg.visible = true;
    } else if (this.dbg) this.dbg.visible = false;
  }

  _Qm() { return this.rag ? this.rag.Qm : this.anim.Qm; }
  _Pm() { return this.rag ? this.rag.Pm : this.anim.Pm; }
  _rq() { return this.rag ? this.rag.rootQuat : this.rootQuat; }

  /** Hitboxes posed for the last rendered frame (what the shooter saw). */
  worldHitboxes(ent) {
    if (!this.posed && !this.rag && ent) this.update(ent, 0);
    return poseHitboxes(this.hitboxes, this._Qm(), this._Pm(), this.root.position, this._rq());
  }

  ragdoll(dir, force = 1, hitgroup = 0) {
    if (this.rag) { this.rag.impulse(dir, force, hitgroup); return; }
    if (!this.posed) return;
    this.rag = new Ragdoll(this);
    this.rag.impulse(dir, force, hitgroup);
    for (const m of this.meshes) m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 12, 0), 60);
    // drop the weapon out of the hand
    if (this.held) { this.held.removeFromParent(); this.held = null; this.heldKey = null; }
  }

  dispose() {
    this.root.removeFromParent();
    if (this.dbg) this.dbg.removeFromParent();
    this.skeleton.dispose?.();
  }
}

export function createCharacterModel(team = 'T', variant) {
  return new CharacterModel(team, variant);
}
