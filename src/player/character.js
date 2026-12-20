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
import { humanReady, humanAssets, humanVariants } from './models/human.js';
import { buildHumanAgent, heroReshape } from './models/humanagent.js';
import { stylisedColors, stylisedMaterial } from './models/stylised.js';
export { rayVsHitboxes };

defCvar('r_drawhitboxes', 0, 0, 1, 'draw character hitbox capsules');
defCvar('r_character_async_bake', 0, 0, 1, 'bake agent textures time-sliced (shows vertex paint meanwhile)');
defCvar('r_character_lod_dist', 1500, 200, 8000, 'distance where agents switch to the low LOD');
// character model path: "classic" (procedural agents) or "human" (MakeHuman-based bodies). The
// classic path is the default and the automatic fallback if the human assets fail to load.
defCvar('cl_charmodel', 'classic', 0, 0, 'character model: classic | human | stylised');
try {
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('cl_charmodel') : null;
  if (q === 'human' || q === 'classic' || q === 'stylised') World.cvar.cl_charmodel = q;
} catch (err) { /* no location */ }
/** Resolves once the optional human bodies are loaded (null if unavailable). */
export function characterHumanReady() { return humanReady(); }
const LIVE = new Set();   // live character models (re-dressed when cl_charmodel changes)
const refreshAll = () => { for (const m of LIVE) { try { m._refreshMode(); } catch (err) { console.warn('[character] re-dress failed', err); } } };
const wantsBody = (m) => m === 'human' || m === 'stylised';
if (wantsBody(World.cvar.cl_charmodel)) humanReady().then(refreshAll);
World.on?.('cvar', (e) => {
  if (e?.name !== 'cl_charmodel') return;
  if (wantsBody(e.value)) humanReady().then(refreshAll); else refreshAll();
});
/** Model set for a new / refreshed agent: human and stylised need the body assets, else classic. */
const modeOf = (opt) => { const m = opt?.model ?? World.cvar.cl_charmodel; return (m === 'human' || m === 'stylised') && humanAssets() ? m : 'classic'; };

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
function teamAssets(team, mode = 'classic') {
  const key = team === 'CT' ? 'CT' : 'T';
  const ck = mode === 'classic' ? key : key + ':' + mode;
  let a = cache.get(ck);
  if (a) return a;
  let mb0, mb1 = null, human = null;
  if (mode === 'human' || mode === 'stylised') { human = buildHumanAgent(key, humanAssets(), { style: mode }); mb0 = human.mb; }
  else { mb0 = buildAgent(key, 0); mb1 = buildAgent(key, 1); }
  // high / ultra bake the atlas at 2048² (4x texels: legible weave, seams and eyes up close)
  const atlasSize = World.quality === 'low' || World.quality === 'medium' ? 1024 : 2048;
  const layout = layoutAtlas(mb0, atlasSize);
  let geo;
  if (mb1) {
    const local1 = Float32Array.from(mb1.uv);            // island-local inches, before the remap
    layout.remap(mb1);
    geo = [mb0.build(), mb1.build()];
    // island-local world-unit UVs drive a tiled weave detail normal (resolution independent of the
    // atlas: a thread every ~0.08" however large the garment's atlas island is)
    geo[0].setAttribute('agLocal', new THREE.Float32BufferAttribute(mb0.localUV, 2));
    geo[1].setAttribute('agLocal', new THREE.Float32BufferAttribute(local1, 2));
    geo[0].setAttribute('color', new THREE.BufferAttribute(vertexPaint(mb0), 3));
    // LOD1 has different vertices: sample LOD0 colours by nearest bind position per island
    geo[1].setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo[1].attributes.position.count * 3).fill(0.35), 3));
  } else {
    // human: LOD1 is the same vertex set with the simplified triangle list
    const g0 = mb0.build();
    g0.setAttribute('agLocal', new THREE.Float32BufferAttribute(mb0.localUV, 2));
    g0.setAttribute('color', new THREE.BufferAttribute(vertexPaint(mb0), 3));
    const g1 = new THREE.BufferGeometry();
    for (const [k, attr] of Object.entries(g0.attributes)) g1.setAttribute(k, attr);
    g1.setIndex(human.idx1);
    geo = [g0, g1];
  }
  // per-vertex part names for variant tints (both LODs share the part order)
  const partNames = (mb1 ? [mb0, mb1] : [mb0, mb0]).map((mb) => {
    const out = new Array(mb.pos.length / 3);
    for (const is of mb.islands) for (let k = is.vStart; k < is.vEnd; k++) out[k] = is.part.name;
    return out;
  });
  // per-vertex scanned-detail class (0 none, 1 linen, 2 hessian/cordura, 3 twill/canvas, 4 leather)
  partNames.forEach((names, lod) => {
    const cls = new Float32Array(names.length);
    for (let i = 0; i < names.length; i++) cls[i] = clothClass(key, names[i] || '');
    geo[lod].setAttribute('agCls', new THREE.BufferAttribute(cls, 1));
  });
  if (mode === 'stylised') {
    // stylised: flat faction palette in the vertex colours + a soft toon ramp, no atlas bake
    const col = stylisedColors(key, mb0, partNames[0]);
    geo[0].setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo[1].setAttribute('color', geo[0].attributes.color);
    const material = stylisedMaterial();
    try { World.renderer?.setupMaterial?.(material); } catch (err) { /* renderer without hooks */ }
    a = { key, mode, geo, material, partNames, human, variants: new Map(), tris: geo.map((g) => g.index.count / 3), ready: Promise.resolve(), baked: false };
    cache.set(ck, a);
    return a;
  }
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
  a = { key, mode, geo, material, partNames, human, variants: new Map(), tris: geo.map((g) => g.index.count / 3), ready: null, baked: false };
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
  cache.set(ck, a);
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

/** Scanned-detail class of a part (see agCls). Team-aware: Raider straps are leather, Warden webbing is cordura. */
function clothClass(team, n) {
  if (team === 'T') {
    if (/^(shirt|sleeve|skirt|hips|leg_|cargo)/.test(n)) return 1;
    if (/^(scarf|wrap|sash)/.test(n)) return 2;
    if (/^(rig$|rig_pouch|hip_pouch)/.test(n)) return 3;
    if (/^(belt$|harness$|sheath|holster$|boot|kneepad|kneestrap|goggle_strap|flask|sling$|glove)/.test(n)) return 4;
    return 0;
  }
  if (/^(shirt|sleeve|collar|epaulette|hips|leg_|cargo|cap$|cap_brim)/.test(n)) return 3;
  if (/^(plates|cummerbund|pc_strap|id_panel|mag_pouch|belt_pouch|belt$|sling$|kneestrap)/.test(n)) return 2;
  if (/^(boot|glove)/.test(n)) return 4;
  return 0;
}

// CC0 scans (assets/CREDITS.md), packed RG = normal XY, B = high-passed albedo detail. Tile
// sizes in inches. Loaded lazily in the browser; until then (or headless) the procedural weave
// stands in and `agScanOn` stays 0, so nothing depends on the download.
const SCANS = [['linen', 10.0], ['hessian', 8.0], ['twill', 7.0], ['leather', 12.0]];   // weave scaled up ~3x so it reads at 1080p play distances
const scanU = { agScan0: { value: null }, agScan1: { value: null }, agScan2: { value: null }, agScan3: { value: null }, agScanOn: { value: 0 } };
let scansRequested = false, scansDone = null, scansResolve = null;
/** Resolves once the scanned cloth details have loaded (or failed: procedural fallback). */
export function characterScansReady() { requestScans(); return scansDone; }
function requestScans() {
  if (scansRequested) return;
  scansRequested = true;
  scansDone = new Promise((r) => { scansResolve = r; });
  const ph = weaveNormal();
  SCANS.forEach((_, i) => { scanU['agScan' + i].value = ph; });
  if (typeof document === 'undefined' || typeof Image === 'undefined') { scansResolve(false); return; }
  try {
    const loader = new THREE.TextureLoader();
    let left = SCANS.length, failed = false;
    const done = () => { if (--left === 0) { if (!failed) scanU.agScanOn.value = 1; scansResolve(!failed); } };
    SCANS.forEach(([name], i) => {
      const url = new URL(`../../assets/textures/char/${name}_nd.jpg`, import.meta.url).href;
      loader.load(url, (t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace;
        t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
        t.needsUpdate = true;
        scanU['agScan' + i].value = t;
        done();
      }, undefined, () => { failed = true; done(); });   // keep the procedural weave
    });
  } catch (err) { scansResolve(false); }
}

function skinShading(m) {
  const agWeave = { value: weaveNormal() };
  requestScans();
  m.onBeforeCompile = (sh) => {
    sh.uniforms.agWeave = agWeave;
    Object.assign(sh.uniforms, scanU);
    const T = SCANS.map(([, s]) => (1 / s).toFixed(4));
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 agLocal;\nattribute float agCls;\nvarying vec2 vAgLocal;\nvarying float vAgCls;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvAgLocal = agLocal;\nvAgCls = agCls;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D agWeave, agScan0, agScan1, agScan2, agScan3;
uniform float agScanOn;
varying vec2 vAgLocal;
varying float vAgCls;
// scanned detail for this fragment's class: xy = normal, z = albedo detail (0.5 neutral)
vec3 agScan( vec2 p, out float tileK ) {
  float c = floor( vAgCls + 0.5 );
  tileK = 0.0;
  if ( c < 0.5 || agScanOn < 0.5 ) return vec3( 0.5, 0.5, 0.5 );
  vec2 q; vec4 s;
  if ( c < 1.5 ) { q = p * ${T[0]}; s = texture2D( agScan0, q ); }
  else if ( c < 2.5 ) { q = p * ${T[1]}; s = texture2D( agScan1, q ); }
  else if ( c < 3.5 ) { q = p * ${T[2]}; s = texture2D( agScan2, q ); }
  else { q = p * ${T[3]}; s = texture2D( agScan3, q ); }
  tileK = c;
  return s.xyz;
}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
  {
    float agK; vec3 agS = agScan( vAgLocal, agK );
    // scanned albedo detail (weave/grain/scuffs), fading out with screen-space density so far
    // agents keep their atlas tone instead of a grey moire average
    float agFade = 1.0 - smoothstep( 0.6, 2.4, length( fwidth( vAgLocal ) ) );
    float agAmp = agK > 3.5 ? 0.4 : 0.45;
    diffuseColor.rgb *= 1.0 + ( agS.z - 0.5 ) * 2.0 * agAmp * agFade * step( 0.5, agK );
  }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
#if defined( USE_NORMALMAP_TANGENTSPACE ) && defined( USE_ROUGHNESSMAP )
  {
    vec4 agO = texture2D( roughnessMap, vRoughnessMapUv );
    float agK; vec3 agS = agScan( vAgLocal, agK );
    if ( agK > 0.5 ) {
      // scanned fabric / leather normal on its own island-local tiling (CC0 scans)
      float agStr = agK > 3.5 ? 1.1 : 1.5;
      mat3 agTBN = getTangentFrame( - vViewPosition, normal, vAgLocal );
      normal = normalize( normal + agTBN * vec3( ( agS.xy * 2.0 - 1.0 ) * agStr * ( 1.0 - agO.b ), 0.0 ) );
    } else {
      // procedural weave fallback: only where the atlas says rough, non-metal, non-skin (fabric)
      float agCloth = ( 1.0 - agO.b ) * ( 1.0 - agO.a ) * smoothstep( 0.72, 0.86, agO.g );
      if ( agCloth > 0.01 && agScanOn < 0.5 ) {
        vec2 agUV = vAgLocal / 0.66;
        vec3 agN = texture2D( agWeave, agUV ).xyz * 2.0 - 1.0;
        mat3 agTBN = getTangentFrame( - vViewPosition, normal, agUV );
        normal = normalize( normal + agTBN * vec3( agN.xy * 0.55 * agCloth, 0.0 ) );
      }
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
      reflectedLight.directDiffuse += agSSS * agC * material.diffuseColor * vec3( 1.0, 0.46, 0.32 ) * ( wrap * 0.42 + back * 0.16 );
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
  m.customProgramCacheKey = () => 'agentSkin4';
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
  const rules = a.mode === 'stylised' ? [] : Object.entries(def.tint || {}).map(([re, c]) => [new RegExp(re), c]);
  v = { def, idx, geo: [], tints: [] };
  // human: this variant's face/body positions replace the body vertex range (shared by both LODs)
  let hpos = null, hnrm = null;
  if (a.human) {
    const hv = humanVariants(a.key);
    let face = hv[idx % Math.max(1, hv.length)];
    if (face && idx % hv.length !== 0) {
      const P0 = a.geo[0].attributes.position.array, N0 = a.geo[0].attributes.normal.array;
      const P = Float32Array.from(P0), N = Float32Array.from(N0);
      const order = a.human.bodyOrder;
      if (a.mode === 'stylised') { const HA = humanAssets(); face = { ...face, pos: heroReshape(Float32Array.from(face.pos), HA.raw.si, HA.raw.sw) }; }
      for (let k = 0; k < order.length; k++) {
        const i = order[k];
        P[k * 3] = face.pos[i * 3]; P[k * 3 + 1] = face.pos[i * 3 + 1]; P[k * 3 + 2] = face.pos[i * 3 + 2];
        if (a.human.mb.parts[0] && k < a.human.nBody) { N[k * 3] = face.nrm[i * 3]; N[k * 3 + 1] = face.nrm[i * 3 + 1]; N[k * 3 + 2] = face.nrm[i * 3 + 2]; }
      }
      hpos = new THREE.BufferAttribute(P, 3); hnrm = new THREE.BufferAttribute(N, 3);
    }
  }
  a.geo.forEach((base, lod) => {
    const g = new THREE.BufferGeometry();
    for (const [k, attr] of Object.entries(base.attributes)) if (k !== 'color') g.setAttribute(k, attr);
    if (hpos) { g.setAttribute('position', hpos); g.setAttribute('normal', hnrm); }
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
export function characterAssets(team, mode) { return teamAssets(team, mode); }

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
  constructor(team, variant, opt) {
    hookEvents();
    this.mode = modeOf(opt);
    this.human = this.mode !== 'classic';
    const A = teamAssets(team, this.mode);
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
    this.opt = opt;
    this.meshes = [];
    this.lod = 0;
    this._makeMeshes(A, V);
    this.anim = new Animator();
    LIVE.add(this);
    this.held = null; this.heldKey = null; this.heldKind = null;
    this.rag = null;
    this.posed = false;
    this.dbg = null;
    this.rootQuat = new THREE.Quaternion();
  }

  onFire(e) { this.anim.fire(e); }

  _makeMeshes(A, V) {
    for (const m of this.meshes) m.removeFromParent();
    this.meshes = V.geo.map((g, lod) => {
      const m = new THREE.SkinnedMesh(g, A.material);
      m.bind(this.skeleton, IDENT);
      m.castShadow = true; m.receiveShadow = true;
      m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 36, this.rag ? 12 : 0), this.rag ? 60 : 52);
      m.visible = lod === this.lod;
      m.name = `agent_${this.team}_lod${lod}`;
      this.root.add(m);
      return m;
    });
    this.hitboxes = createHitboxSet(this.team, this.human ? 'human' : undefined);
  }

  /** Re-dress in place when cl_charmodel changes (same skeleton, pose, weapon and variant). */
  _refreshMode() {
    const want = modeOf(this.opt);
    if (want === this.mode) return;
    this.mode = want; this.human = want !== 'classic';
    const A = teamAssets(this.team, want);
    this._makeMeshes(A, variantAssets(A, this.variant));
  }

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
    LIVE.delete(this);
    this.root.removeFromParent();
    if (this.dbg) this.dbg.removeFromParent();
    this.skeleton.dispose?.();
  }
}

export function createCharacterModel(team = 'T', variant, opt) {
  return new CharacterModel(team, variant, opt);
}
