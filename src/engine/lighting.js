// Material lighting patch. Every lit material in the world goes through patchShader():
//   * sun: light 0 gets our cascaded shadow term (csm.js); the zero-intensity cascade
//     lights 1..N-1 are skipped entirely;
//   * ambient: the hemisphere/probe/env diffuse is replaced by the baked irradiance volume
//     (gi.js): sky visibility + multi-bounce sun, sampled per fragment with an L1 SH;
//   * specular IBL is occluded by the same volume so metal in a tunnel doesn't mirror the sky;
//   * opaque surfaces write (indirect / total) luminance into alpha, so the post AO pass
//     darkens ambient light only and leaves direct sunlight untouched.
// Viewmodel materials (RP_VIEWMODEL) sample the volume at the world camera position with
// normals rotated into world space, and take a CPU-traced sun visibility.
import * as THREE from 'three';
import { SHADOW_GLSL, shadowUniforms, shadowConfig } from './csm.js';

export const lightUniforms = {
  rpSunDir: null, // bound to skyUniforms.rpSunDir by the pipeline
  rpGI0: { value: null }, rpGI1: { value: null }, rpGI2: { value: null }, rpGI3: { value: null },
  rpGIMin: { value: new THREE.Vector3() },
  rpGIInvSize: { value: new THREE.Vector3(1, 1, 1) },
  rpGIBias: { value: 32 },
  rpGIOn: { value: 0 },
  rpAmbSky: { value: new THREE.Color(0.35, 0.42, 0.55) },     // fallback when no volume
  rpAmbGround: { value: new THREE.Color(0.30, 0.24, 0.17) },
  rpSpecRef: { value: 1 },   // luminance of open-sky irradiance (specular occlusion reference)
  rpIndirect: { value: 1 },  // debug / global ambient multiplier
  rpIndoor: { value: 1.55 },
  rpIndoorFloor: { value: 0.64 }, // min ambient in sealed spaces, as a fraction of open-sky irradiance
  rpOpenFill: { value: 0.48 },     // ambient scale in the open: CS:GO shade is ~1:3.5 vs sun on plaster
  rpVMRot: { value: new THREE.Matrix3() },
  rpVMPos: { value: new THREE.Vector3() },
  rpVMSun: { value: 1 },
  rpDebug: { value: 0 },
  rpWallGrad: { value: 1 },
  rpSkyFill: { value: 1 },
  rpSurfDust: { value: 0 },   // settled dust on surfaces (r_style duststorm)    // cool sky fill toward the top of walls
  rpClothT: { value: 0.22 },   // sun transmission through thin cloth
  rpAlbFloor: { value: 0.035 }, // indirect-only albedo floor (no crushed-black dyed cloth/wood in shade)  // wall shade gradation (ground bounce low, sky fill high)
};

const COMMON_GLSL = /* glsl */`
uniform vec3 rpSunDir;
uniform highp sampler3D rpGI0, rpGI1, rpGI2, rpGI3;
uniform vec3 rpGIMin, rpGIInvSize, rpAmbSky, rpAmbGround;
uniform float rpGIBias, rpGIOn, rpSpecRef, rpIndirect, rpDebug, rpIndoor, rpIndoorFloor, rpOpenFill, rpWallGrad, rpSkyFill, rpClothT, rpAlbFloor, rpSurfDust;
// cosine-weighted sky visibility baked with the volume (1 open, 0 enclosed)
float rpGISky(vec3 wp) {
  if (rpGIOn < 0.5) return 1.0;
  return clamp(texture(rpGI3, (wp - rpGIMin) * rpGIInvSize).r, 0.0, 1.0);
}
// normalize() of a zero vector is NaN, and a single NaN pixel becomes a bloom blob
vec3 rpSafeN(vec3 v, vec3 fb) { float l = dot(v, v); return l > 1e-12 ? v * inversesqrt(l) : fb; }
vec3 rpGIEval(vec3 wp, vec3 wn) {
  if (rpGIOn < 0.5) return mix(rpAmbGround, rpAmbSky, wn.y * 0.5 + 0.5);
  vec3 uvw = (wp - rpGIMin) * rpGIInvSize;
  vec4 t0 = texture(rpGI0, uvw), t1 = texture(rpGI1, uvw), t2 = texture(rpGI2, uvw);
  vec3 a = t0.rgb;
  vec3 e = a + vec3(t0.a, t1.rg) * wn.x + vec3(t1.ba, t2.r) * wn.y + t2.gba * wn.z;
  // L1 can ring negative opposite a strong source; keep a floor of the average
  return max(e, a * 0.2);
}
`;

const VM_GLSL = /* glsl */`
uniform mat3 rpVMRot;
uniform vec3 rpVMPos;
uniform float rpVMSun;
`;

const BASE_LFB = THREE.ShaderChunk.lights_fragment_begin;
const BASE_LFM = THREE.ShaderChunk.lights_fragment_maps;

function buildLightsBegin(vm) {
  const a = BASE_LFB.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )');
  const b = BASE_LFB.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )');
  if (a < 0 || b < 0) return null;
  const pre = /* glsl */`
vec3 rpWP = (vec4(-vViewPosition, 0.0) * viewMatrix).xyz + cameraPosition;
vec3 rpGN = rpSafeN((vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz, vec3(0.0, 1.0, 0.0));
float rpSunVis = 1.0;
float rpSkyVis = ${vm ? 'rpGISky(rpVMPos)' : 'rpGISky(rpWP + rpGN * rpGIBias)'};
${vm ? '' : `
#ifndef RP_STABLE_SHADOW
  if (rpSurfDust > 0.0) {
    // settled dust: pale ochre, heaviest on upward faces, light film on walls (not on agents)
    float rpDu = rpSurfDust * (0.22 + 0.78 * smoothstep(0.3, 0.9, rpGN.y));
  #ifdef STANDARD
    rpDu *= 1.0 - metalnessFactor * 0.7;
  #endif
    material.diffuseColor = mix(material.diffuseColor, vec3(0.56, 0.44, 0.31), rpDu);
  }
#endif`}
${vm ? 'rpSunVis = rpVMSun;' : `
#if defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS > 0 )
  rpSunVis = rpSunShadow( rpWP, rpGN, vViewPosition.z, rpSunDir );
  // sealed interiors can't see the sun: kills 1px light leaks along ceiling/wall seams while
  // sun patches under skylights/openings (which do see sky) survive
  rpSunVis *= smoothstep(0.002, 0.014, rpSkyVis);
#endif`}
`;
  const dir = /* glsl */`
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
  DirectionalLight directionalLight;
  #pragma unroll_loop_start
  for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
    #if ( UNROLLED_LOOP_INDEX == 0 ) || ( UNROLLED_LOOP_INDEX >= NUM_DIR_LIGHT_SHADOWS )
    directionalLight = directionalLights[ i ];
    getDirectionalLightInfo( directionalLight, directLight );
    #if ( UNROLLED_LOOP_INDEX == 0 )
    directLight.color *= rpSunVis;
    #endif
    RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
    #endif
  }
  #pragma unroll_loop_end
  #if defined( RP_FOLIAGE ) && defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS > 0 )
  {
    // leaves: wrap + transmission (~0.3 of the sun on every face, shadowed as seen from the sun)
    vec3 rpFN = dot(rpGN, rpSunDir) < 0.0 ? -rpGN : rpGN;
    float rpFV = rpSunShadow(rpWP, rpFN, vViewPosition.z, rpSunDir) * smoothstep(0.002, 0.014, rpSkyVis);
    reflectedLight.directDiffuse += BRDF_Lambert(material.diffuseColor) * directionalLights[0].color * rpFV * 0.3;
  }
  #endif
  #if defined( RP_CLOTH ) && defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS > 0 )
  {
    // thin cloth (awnings, canopies, banners): sunlight through the fabric lights the face away
    // from the sun, tinted by the dye (transmitted colour ~ sqrt(albedo): deeper, more saturated)
    float rpNS = dot(rpGN, rpSunDir);
    if (rpNS < 0.0) {
      float rpCV = rpSunShadow(rpWP, -rpGN, vViewPosition.z, rpSunDir) * smoothstep(0.002, 0.014, rpSkyVis);
      reflectedLight.directDiffuse += sqrt(max(material.diffuseColor, vec3(0.0))) * RECIPROCAL_PI
        * directionalLights[0].color * (rpCV * min(-rpNS * 1.5, 1.0) * rpClothT);
    }
  }
  #endif
#endif
`;
  const post = /* glsl */`
#if defined( RE_IndirectDiffuse )
  {
    vec3 rpWN = rpSafeN((vec4(geometryNormal, 0.0) * viewMatrix).xyz, rpGN);
    ${vm ? 'irradiance = rpGIEval(rpVMPos, normalize(rpVMRot * rpWN));'
         : 'irradiance = rpGIEval(rpWP + rpGN * rpGIBias, rpWN);'}
    float rpEncl = 1.0 - rpSkyVis;
    // enclosed spaces in Dust II read warm (sand bounce through the openings), not grey
    // (covered areas + tunnels: ~+1..1.5 EV of the missing multi-bounce; open shade untouched)
    float rpCov = smoothstep(0.3, 0.85, rpEncl);
    ${vm ? '' : `
    // shade gradation on walls: warm ground bounce low on walls that face sunlit ground.
    // Scan a column 1.2 m out from the wall down through the static sun cascade: a lit sample
    // with a shadowed one right below it is sunlit ground; the closer below, the stronger.
    float rpVert = 1.0 - abs(rpWN.y);
    if (rpVert > 0.4 && rpShadowOn > 0.5 && rpGIOn > 0.5 && rpWallGrad > 0.0) {
      vec3 rpQ = rpWP + normalize(vec3(rpWN.x, 0.0, rpWN.z) + 1e-4) * 48.0 + vec3(0.0, 8.0, 0.0);
      float rpPrev = rpStaticVisRaw(rpQ), rpGB = 0.0;
      for (int k = 1; k <= 5; k++) {
        float rpV = rpStaticVisRaw(rpQ - vec3(0.0, float(k) * 14.0, 0.0));
        rpGB = max(rpGB, rpPrev * (1.0 - rpV) * (1.0 - float(k - 1) * 0.18));
        rpPrev = rpV;
      }
      vec3 rpGE = max(rpGIEval(rpWP + rpGN * rpGIBias, vec3(0.0, -1.0, 0.0)), vec3(0.0));
      irradiance += rpGE * (0.2 * rpWallGrad * rpGB * smoothstep(0.4, 0.8, rpVert)) * vec3(1.06, 1.0, 0.86);
    }`}
    irradiance *= rpIndirect * mix(rpOpenFill, 1.0, rpCov) * (1.0 + rpIndoor * rpCov * vec3(1.04, 1.0, 0.9));
    // CS:GO's radiosity never lets a tunnel go black: floor the ambient in sealed spaces
    irradiance = max(irradiance, vec3(1.04, 1.0, 0.92) * (rpSpecRef * rpIndoorFloor * rpEncl * rpIndirect));
    ${vm ? '' : `
    // cool sky fill toward the top of walls (more sky seen higher up): ~3% of open-sky light
    irradiance += vec3(0.82, 0.94, 1.2) * (0.03 * rpSkyFill * rpSpecRef * rpIndirect * rpSkyVis * rpSkyVis * smoothstep(0.4, 0.8, 1.0 - abs(rpWN.y)));`}
  }
#endif
`;
  // geometryPosition etc. are declared at the top of the stock chunk, so inject after them
  const head = BASE_LFB.slice(0, a);
  const tail = BASE_LFB.slice(b);
  return head + pre + dir + tail + post;
}

const LFB_WORLD = buildLightsBegin(false);
const LFB_VM = buildLightsBegin(true);

// Drop env diffuse (the volume already holds occluded sky light), occlude env specular.
const LFM = BASE_LFM.replace('iblIrradiance += getIBLIrradiance( geometryNormal );', '') + /* glsl */`
#if defined( STANDARD ) && defined( OPAQUE ) && !defined( RP_VM )
  // direct light is already accumulated here, so this only lifts the indirect term: very dark
  // dyes (indigo awnings, stained wood) keep a little shade detail instead of crushing to black
  material.diffuseColor = max(material.diffuseColor, vec3(rpAlbFloor * (1.0 - metalnessFactor)));
#endif
#if defined( RE_IndirectSpecular ) && defined( STANDARD )
  {
    float rpR2 = clamp(material.roughness * material.roughness, 0.0, 1.0);
    float rpSO = clamp(dot(irradiance, vec3(0.2126, 0.7152, 0.0722)) / rpSpecRef, 0.0, 1.0);
    // smooth surfaces mirror the sky they can actually see: occlude by baked sky visibility
    // rather than by (sun-bounce-dominated) irradiance, so polished stone / puddles / metal in
    // the open read glossy; SSR (post) replaces this where the screen has the real reflection
    rpSO = mix(rpSO, max(rpSO, smoothstep(0.04, 0.5, rpSkyVis)), 1.0 - rpR2);
    // occluded directions reflect the surroundings (approximated by the local irradiance),
    // not black: recessed window glass / metal in an alley must not turn into a black hole
    radiance = mix(irradiance * RECIPROCAL_PI, radiance, rpSO);
    radiance = mix(radiance, irradiance * RECIPROCAL_PI, rpR2 * 0.85);
  }
#endif
`;

// World materials also write a G-buffer attachment (location 1) for screen-space reflections:
//   RG = octahedral world normal (after normal maps)
//   B  = roughness * 0.5 (+ 0.5 if metallic)
//   A  = 1 + luminance of the environment-probe specular the material already shaded, so SSR can
//        replace exactly that (A >= 1 marks "written by a lit opaque surface"; cleared to 0).
// Transparent world materials write vec4(0): with normal blending (src alpha 0) that leaves the
// opaque surface's G-buffer behind them untouched.
// WebGL rejects a draw into the MRT world target if any active draw buffer lacks a fragment
// output, so EVERY built-in material gets a location-1 output that defaults to 0 ("no G-buffer";
// with normal blending, alpha 0 also keeps what is underneath). Declared in a fragment-only chunk,
// written at the top of main(); lit world materials overwrite it below (GBUF_OUT). Extra outputs
// are harmless when rendering to single-attachment targets.
{
  const C = THREE.ShaderChunk;
  if (C.clipping_planes_pars_fragment && !C.clipping_planes_pars_fragment.includes('rpGBuf')) {
    C.clipping_planes_pars_fragment = 'layout(location = 1) out highp vec4 rpGBuf;\n' + C.clipping_planes_pars_fragment;
    C.clipping_planes_fragment = 'rpGBuf = vec4(0.0);\n' + C.clipping_planes_fragment;
  }
}
export const GBUF_DECL_GLSL = 'layout(location = 1) out highp vec4 rpGBuf;\n';

const GBUF_PARS = /* glsl */`
vec2 rpOctWrap(vec2 v) { return (1.0 - abs(v.yx)) * vec2(v.x >= 0.0 ? 1.0 : -1.0, v.y >= 0.0 ? 1.0 : -1.0); }
vec2 rpOctEncode(vec3 n) {
  n /= (abs(n.x) + abs(n.y) + abs(n.z));
  n.xy = n.z >= 0.0 ? n.xy : rpOctWrap(n.xy);
  return n.xy * 0.5 + 0.5;
}
`;

const GBUF_OUT = /* glsl */`
#ifdef OPAQUE
  {
  #ifdef STANDARD
    float rpRough = clamp(material.roughness, 0.0, 1.0), rpMetal = clamp(metalnessFactor, 0.0, 1.0);
  #else
    float rpRough = 1.0, rpMetal = 0.0;
  #endif
    vec3 rpWNo = rpSafeN((vec4(normal, 0.0) * viewMatrix).xyz, rpGN);
    float rpISL = dot(reflectedLight.indirectSpecular, vec3(0.2126, 0.7152, 0.0722));
    rpISL = (isnan(rpISL) || isinf(rpISL)) ? 0.0 : clamp(rpISL, 0.0, 1000.0);
    rpGBuf = vec4(rpOctEncode(rpWNo), rpRough * 0.499 + (rpMetal > 0.5 ? 0.5 : 0.0), 1.0 + rpISL);
  }
#else
  rpGBuf = vec4(0.0);
#endif
`;

const ALPHA_OUT = GBUF_OUT + /* glsl */`
// upstream NaN guard (degenerate tangent frames / normal maps): re-shade with the geometric
// normal so a bad mesh reads as matte instead of a black hole or a bloom blob
if (any(isnan(outgoingLight)) || any(isinf(outgoingLight))) {
  vec3 rpAlb = (any(isnan(diffuseColor.rgb)) ? vec3(0.5) : diffuseColor.rgb);
  vec3 rpE = rpGIEval(rpWP + rpGN * rpGIBias, rpGN);
  #if NUM_DIR_LIGHTS > 0
    rpE += directionalLights[0].color * max(dot(rpGN, rpSunDir), 0.0) * (isnan(rpSunVis) ? 1.0 : rpSunVis);
  #endif
  outgoingLight = rpAlb * RECIPROCAL_PI * rpE;
  reflectedLight.indirectDiffuse = vec3(0.0); reflectedLight.indirectSpecular = vec3(0.0);
}
#include <opaque_fragment>
#ifdef OPAQUE
  {
    const vec3 rpLW = vec3(0.2126, 0.7152, 0.0722);
    vec3 rpInd = reflectedLight.indirectDiffuse + reflectedLight.indirectSpecular;
    gl_FragColor.a = clamp(dot(rpInd, rpLW) / max(dot(outgoingLight, rpLW), 1e-5), 0.0, 1.0);
    if (rpDebug > 0.5) {
      if (rpDebug < 1.5) gl_FragColor.rgb = rpInd;                 // 1: indirect only
      else if (rpDebug < 2.5) gl_FragColor.rgb = vec3(rpSunVis);   // 2: sun visibility
      else if (rpDebug < 3.5) gl_FragColor.rgb = irradiance * 0.3; // 3: raw irradiance
      else gl_FragColor.rgb = vec3(rpSkyVis, rpSkyVis * rpSkyVis, 0.0) * 4.0;   // 5: baked sky visibility
    }
  }
#endif
`;

/** Patch a compiled-shader object in place. Returns false if the material isn't lit. */
export function patchShader(shader, vm, foliage = false, cloth = false) {
  if (!LFB_WORLD || !shader.fragmentShader.includes('#include <lights_fragment_begin>')) return false;
  const U = shader.uniforms;
  for (const k in lightUniforms) if (lightUniforms[k]) U[k] = lightUniforms[k];
  if (!vm) for (const k in shadowUniforms) U[k] = shadowUniforms[k];
  const pcf = shadowConfig.pcf;
  let fs = shader.fragmentShader;
  const pars = `#define RP_PCF ${pcf}\n` + COMMON_GLSL + (vm ? VM_GLSL : SHADOW_GLSL + GBUF_PARS);
  fs = fs.replace('#include <common>', '#include <common>\n' + pars);
  fs = fs.replace('#include <lights_fragment_begin>', vm ? LFB_VM : LFB_WORLD);
  fs = fs.replace('#include <lights_fragment_maps>', LFM);
  if (!vm) fs = fs.replace('#include <opaque_fragment>', ALPHA_OUT);
  if (!vm && foliage) fs = '#define RP_FOLIAGE\n' + fs;
  if (!vm && cloth && !foliage) fs = '#define RP_CLOTH\n' + fs;
  // skinned/morphing meshes (agents) move every frame, so TAA cannot integrate the sun-disc
  // penumbra jitter on them: they keep the stable PCF kernel
  if (!vm && (shader.skinning || shader.morphTargets)) fs = '#define RP_STABLE_SHADOW\n' + fs;
  shader.fragmentShader = fs;
  return true;
}

const LIT = (m) => m && (m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial || m.isMeshToonMaterial);

/**
 * Hook a material so its shader gets patched. Composes with existing onBeforeCompile
 * (including TextureLib's chaining setter) and keeps program cache keys distinct.
 */
export function setupMaterial(m, vm = false, version = 1) {
  if (!LIT(m)) return false;
  const tag = `${vm ? 'vm' : 'w'}${version}`;
  const cur = m.userData.rpPatched;
  if (cur === tag) return false;
  // a material seen in the viewmodel stays a viewmodel material (never flip back and forth)
  if (cur && cur.startsWith('vm') && !vm) return false;
  const already = !!cur;
  m.userData.rpPatched = tag;
  const desc = Object.getOwnPropertyDescriptor(m, 'onBeforeCompile');
  if (!already) {
    const prevKey = m.customProgramCacheKey;
    const protoKey = THREE.Material.prototype.customProgramCacheKey;
    if (desc && desc.set) {
      // TextureLib-style chaining property: assigning appends us after the owner's patch
      const base = prevKey === protoKey ? '' : prevKey.call(m);
      m.onBeforeCompile = function (s, r) { (m.userData.rpPatched?.startsWith('vm') ? patchVM : patchWorld)(s, r, m); };
      m.customProgramCacheKey = () => `${base}|rp:${m.userData.rpPatched}|${shadowConfig.pcf}|${isFoliage(m) ? 'f' : ''}${isCloth(m) ? 'c' : ''}`;
    } else {
      const prev = typeof m.onBeforeCompile === 'function' && m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile
        ? m.onBeforeCompile : null;
      const base = prevKey === protoKey ? (prev ? prev.toString() : '') : prevKey.call(m);
      m.onBeforeCompile = function (s, r) {
        if (prev) prev.call(this, s, r);
        (m.userData.rpPatched?.startsWith('vm') ? patchVM : patchWorld)(s, r, m);
      };
      m.customProgramCacheKey = () => `${base}|rp:${m.userData.rpPatched}|${shadowConfig.pcf}|${isFoliage(m) ? 'f' : ''}${isCloth(m) ? 'c' : ''}`;
    }
  }
  m.needsUpdate = true;
  return true;
}

// leaves / vines / palm fronds / grass get wrap + transmission (by name or userData.foliage)
const FOLIAGE_RE = /foliage|frond|leaf|leaves|bougain|vine|palm|grass|shrub|hedge|agave|ivy/i;
function isFoliage(m) { return !!(m && (m.userData?.foliage || FOLIAGE_RE.test(m.name || ''))); }
const CLOTH_RE = /awning|canvas|cloth|tarp|banner|canopy|curtain|laundry|flag|drape/i;
function isCloth(m) { return !!(m && (m.userData?.cloth || CLOTH_RE.test(m.name || ''))); }
function patchWorld(shader, r, m) { patchShader(shader, false, isFoliage(m), isCloth(m)); }
function patchVM(shader) { patchShader(shader, true); }

/** Traverse an object tree and hook every lit material. Returns count of new materials. */
export function setupTree(root, vm = false, version = 1) {
  let n = 0;
  root.traverse((o) => {
    if (o.userData?.rpSkip) return;
    const mat = o.material;
    if (!mat) return;
    if (Array.isArray(mat)) { for (const m of mat) if (setupMaterial(m, vm, version)) n++; }
    else if (setupMaterial(mat, vm, version)) n++;
  });
  return n;
}
