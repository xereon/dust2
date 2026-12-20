// Material shader patch shared by every TextureLib material:
//   * uv source: mesh uv * repeat, or world-space box projection ({ world: true })
//   * stochastic anti-tiling (IQ "texture repetition" #3: two offset lookups blended by a
//     low-frequency index noise, textureGrad keeps mips/aniso correct). Albedo, normal and
//     ORM share the same offsets + blend weight so the maps stay registered.
//   * macro variation: low-frequency albedo/roughness modulation so big surfaces never
//     read as a grid.
//   * parallax occlusion mapping (AT_POM): steep parallax through ORM.a with a binary
//     refine, distance/angle fade and optional self-shadowing toward the sun, which is
//     folded into the sun light term (works with the stock three lights and the render
//     pipeline's lighting.js patch alike).
//   * height-blended layering (AT_LAYER / AT_PAINT / AT_GRIME): a second material, dust,
//     grime and wetness fill the base material's low areas first (mortar, joints, pits),
//     driven by the `paint` vertex attribute and by world-space masks from a top-down
//     ground height field (groundfield.js): dirt at the feet of walls, run-off streaks
//     under wall tops, sand banked against walls on floors.
//   * detail normal (AT_DETAIL): a tiling micro-normal (plaster grain, stone pitting, wood
//     fibre) UDN-blended over the base normal near the camera.
//   * mid-scale (AT_MID): a ~1 m relief normal (1 tap, no fade) and ~8 m albedo/roughness
//     patches (2 taps of the shared noise) so 2-5 m views and big walls stop looking procedural.
// The patch is installed through a chaining onBeforeCompile property so that other
// modules (e.g. CSM.setupMaterial, which *assigns* onBeforeCompile) compose with it.
import * as THREE from 'three';
import { World } from '../core/world.js';

let noiseTex = null;

// 256² RGBA8: R = white noise (anti-tile index), G/B/A = smooth periodic value noise at
// three scales (macro variation). Built on the CPU once; tiny.
export function atNoiseTexture() {
  if (noiseTex) return noiseTex;
  const N = 256;
  const data = new Uint8Array(N * N * 4);
  let s = 1234567;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const lattice = (n) => { const a = new Float32Array(n * n); for (let i = 0; i < a.length; i++) a[i] = rnd(); return a; };
  const smooth = (t) => t * t * (3 - 2 * t);
  const octave = (lat, n, x, y) => {
    const fx = x * n / N, fy = y * n / N;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = smooth(fx - x0), ty = smooth(fy - y0);
    const g = (i, j) => lat[((j % n + n) % n) * n + ((i % n + n) % n)];
    const a = g(x0, y0), b = g(x0 + 1, y0), c = g(x0, y0 + 1), d = g(x0 + 1, y0 + 1);
    return (a + (b - a) * tx) + ((c + (d - c) * tx) - (a + (b - a) * tx)) * ty;
  };
  const L = [4, 8, 16, 32, 64].map((n) => [n, lattice(n)]);
  const fb = (x, y, o0, cnt) => {
    let t = 0, amp = 1, norm = 0;
    for (let k = o0; k < o0 + cnt; k++) { t += amp * octave(L[k][1], L[k][0], x, y); norm += amp; amp *= 0.5; }
    return t / norm;
  };
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4;
      data[i] = Math.min(255, Math.max(0, fb(x, y, 4, 1) * 255));   // smooth index field (64-cell lattice)
      data[i + 1] = Math.min(255, Math.max(0, (fb(x, y, 0, 3) - 0.5) * 1.8 * 255 + 128));
      data[i + 2] = Math.min(255, Math.max(0, (fb(x, y, 1, 3) - 0.5) * 1.8 * 255 + 128));
      data[i + 3] = Math.min(255, Math.max(0, (fb(x, y, 2, 3) - 0.5) * 1.8 * 255 + 128));
    }
  }
  noiseTex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
  noiseTex.magFilter = noiseTex.minFilter = THREE.LinearFilter;
  noiseTex.generateMipmaps = false;
  noiseTex.needsUpdate = true;
  noiseTex.name = 'antitile_noise';
  return noiseTex;
}

// ---- uniforms shared by every patched material (live: read every frame) -----------------
const _sunFallback = new THREE.Vector3(0.55, 0.75, 0.42).normalize();
const cvar = (k, d) => { const v = World.cvar?.[k]; return typeof v === 'number' ? v : d; };
const _pomOn = new THREE.Vector4();
const _grime = new THREE.Vector4();
const _r6 = new THREE.Vector4();
const _blank = new THREE.DataTexture(new Float32Array([-6e4, -6e4, 0, 0]), 1, 1, THREE.RGBAFormat, THREE.FloatType);
_blank.needsUpdate = true;
export const SHARED = {
  sunFallback: _sunFallback,
  // world-space unit vector TO the sun: the pipeline's, else whatever setSunDir() gave us
  atSun: { get value() { return World.renderer?.sunDir || _sunFallback; } },
  // x POM on (cvar r_pom), y self-shadow strength (r_pom_shadow), z depth scale (r_pom_scale)
  atPomOn: { get value() { return _pomOn.set(cvar('r_pom', 1), cvar('r_pom_shadow', 1), cvar('r_pom_scale', 1), 0); } },
  atGround: { value: _blank },
  atGroundXf: { value: new THREE.Vector4(0, 0, 0, 0) },
  // x on (ground field ready * r_grime), y feet dirt, z run-off, w drift against walls
  atGrime: { get value() { const g = SHARED.groundReady ? cvar('r_grime', 1) : 0; return _grime.set(g, 1, 1, 1); } },
  atMidOn: { get value() { return cvar('r_mid', 1); } },
  // round-6 layers, each 0 = the previous look exactly: x close detail, y edge wear, z sill streaks
  // they ride with the scanned look: r_scanned 0 (r_style classic) is exactly round 5
  atR6: { get value() { const sc = cvar('r_scanned', 1) >= 0.5 ? 1 : 0; return _r6.set(cvar('r_detail_close', 1) * sc, cvar('r_wear', 1) * sc, cvar('r_streaks', 1) * sc, 0); } },
  groundReady: false,
};

const VPARS = /* glsl */`
varying vec2 vAtUv;
uniform vec4 atWorld;
#ifdef AT_GRIME
varying vec3 vAtWP; varying vec3 vAtWN;
#endif
#ifdef AT_PAINT
attribute vec4 paint;
varying vec4 vAtPaint;
#endif
`;

const FPARS = /* glsl */`
uniform float atBase;   // base-map uv scale (scanned sets keep their real size; 1 = procedural)
uniform vec4 atR6;      // round-6 switches: x r_detail_close, y r_wear, z r_streaks
varying vec2 vAtUv;
uniform sampler2D atNoise;
uniform vec4 atCfg;     // x macro albedo, y macro roughness, z macro scale (per tile), w anti-tile scale
uniform vec4 atCfg2;    // x height-blend depth (small = crisp, stones; large = soft, plaster)
#ifdef AT_GRIME
varying vec3 vAtWP; varying vec3 vAtWN;
#endif
#ifdef AT_PAINT
varying vec4 vAtPaint;
#endif
`;

const VERT_UV = /* glsl */`
#if defined( AT_WORLD ) || defined( AT_GRIME )
{
  vec4 atP = vec4(transformed, 1.0);
  vec3 atN = objectNormal;
  #ifdef USE_BATCHING
    atP = batchingMatrix * atP; atN = mat3(batchingMatrix) * atN;
  #endif
  #ifdef USE_INSTANCING
    atP = instanceMatrix * atP; atN = mat3(instanceMatrix) * atN;
  #endif
  atP = modelMatrix * atP;
  atN = mat3(modelMatrix) * atN;
  #ifdef AT_GRIME
    vAtWP = atP.xyz; vAtWN = atN;
  #endif
  #ifdef AT_WORLD
    vec3 an = abs(atN);
    vec2 wuv;
    if (an.y >= an.x && an.y >= an.z) wuv = vec2(atP.x, -atP.z);
    else if (an.x >= an.z) wuv = vec2(-atP.z * sign(atN.x), atP.y);
    else wuv = vec2(atP.x * sign(atN.z), atP.y);
    vAtUv = wuv * atWorld.xy + atWorld.zw;
  #else
    vAtUv = uv * atWorld.xy + atWorld.zw;
  #endif
}
#else
  vAtUv = uv * atWorld.xy + atWorld.zw;
#endif
#ifdef AT_PAINT
  vAtPaint = paint;
#endif
#ifdef USE_MAP
  vMapUv = vAtUv;
#endif
#ifdef USE_NORMALMAP
  vNormalMapUv = vAtUv;
#endif
#ifdef USE_ROUGHNESSMAP
  vRoughnessMapUv = vAtUv;
#endif
#ifdef USE_METALNESSMAP
  vMetalnessMapUv = vAtUv;
#endif
#ifdef USE_AOMAP
  vAoMapUv = vAtUv;
#endif
`;

// Injected right before main(): every varying / sampler of the stock shader is declared.
const FRAG_FUNCS = /* glsl */`
vec2 atUv;                       // final (parallax-shifted) uv every map is read at
vec2 at_dx, at_dy, at_oa, at_ob;
float at_w = 0.0, at_wraw = 0.0, at_macro = 0.0, at_macro8 = 0.0;
vec2 at_mid = vec2(0.0);
float at_detA = 0.0, at_wearT = 0.0;   // close-range detail albedo, texture-space arris wear
float at_nvar = 0.0;   // normal variance for Toksvig-style roughness widening (AT_MID)
vec4 at_orm = vec4(1.0);
float at_pomShadow = 1.0;        // sun visibility from POM self-shadowing (folded into light 0)
float at_flat = 0.0;             // 1 = normal map flattened (standing water, deep dust)
float at_lw = 0.0;               // layer-material weight
#ifdef AT_LAYER
uniform sampler2D atLMap, atLNrm, atLOrm;
uniform vec4 atLCfg;   // x uv scale (base uv -> layer uv), y constant amount, z amount at wall feet, w blend softness
vec2 atLUv() { return atUv * atLCfg.x + vec2(0.37, 0.11); }
#endif
#ifdef AT_MID
uniform sampler2D atMid;
uniform float atMidOn;   // cvar r_mid
uniform vec4 atMidCfg;    // x uv scale for the ~1 m relief normal, y strength, z uv scale for the ~8 m macro, w macro amount
vec2 atMidUv() { vec2 q = atUv * atMidCfg.x; return vec2(0.866 * q.x - 0.5 * q.y, 0.5 * q.x + 0.866 * q.y) + 0.31; }
#endif
#ifdef AT_DETAIL
uniform sampler2D atDetail;
uniform vec4 atDetailCfg; // x uv scale, y strength, z fade start, w fade end (view distance, units)
#endif
#if defined( AT_PAINT ) || defined( AT_GRIME ) || defined( AT_LAYER )
uniform vec3 atDustCol;
#endif
#ifdef AT_GRIME
uniform sampler2D atGround;      // top-down height field: r = highest surface, g = lowest
uniform vec4 atGroundXf;         // uv = (xz - xf.xy) * xf.zw
uniform vec4 atGrime;            // x on, y feet dirt, z run-off, w drift
vec2 atGroundAt(vec2 xz) {
  vec2 u = (xz - atGroundXf.xy) * atGroundXf.zw;
  if (u.x <= 0.0 || u.y <= 0.0 || u.x >= 1.0 || u.y >= 1.0) return vec2(-6e4);
  return textureLod(atGround, u, 0.0).rg;
}
#endif

void atSetup() {
  atUv = vAtUv;
  at_dx = dFdx(vAtUv); at_dy = dFdy(vAtUv);
  #ifdef AT_ANTITILE
    float k = texture2D(atNoise, vAtUv * atCfg.w).r * 6.0;
    float i = floor(k);
    at_w = fract(k);
    at_oa = sin(vec2(3.0, 7.0) * i);
    at_ob = sin(vec2(3.0, 7.0) * (i + 1.0));
  #endif
  at_wraw = at_w;
  #ifdef AT_MACRO
    vec2 mu = vAtUv * atCfg.z;
    float m1 = texture2D(atNoise, mu).g - 0.5;
    float m2 = texture2D(atNoise, mu * 0.29 + vec2(0.37, 0.61)).b - 0.5;
    at_macro = m1 + 0.8 * m2;
  #endif
  #ifdef AT_MID
  {
    float on = min(atMidOn, 2.0);
    #ifdef AT_MID_RELIEF
    // ~1 m relief (uneven mortar / worn arrises): faint, faded out between ~8 and ~15 m, and
    // later masked to joints and edges in atTexN. Rotated 30 deg against the base tile.
    vec2 mdx = at_dx * atMidCfg.x, mdy = at_dy * atMidCfg.x;
    mdx = vec2(0.866 * mdx.x - 0.5 * mdx.y, 0.5 * mdx.x + 0.866 * mdx.y);
    mdy = vec2(0.866 * mdy.x - 0.5 * mdy.y, 0.5 * mdy.x + 0.866 * mdy.y);
    vec3 mr = textureGrad(atMid, atMidUv(), mdx, mdy).xyz * 2.0 - 1.0;
    float fade = 1.0 - smoothstep(315.0, 590.0, length(vViewPosition));
    vec2 m = mr.xy * atMidCfg.y * on * fade;
    at_mid = vec2(0.866 * m.x + 0.5 * m.y, -0.5 * m.x + 0.866 * m.y);
    float ml = length(mr);
    at_nvar += atMidCfg.y * fade * max(0.0, 1.0 - ml) / max(ml, 0.05);
    #endif
    // ~8 m value / roughness patches (sun bleaching, damp, traffic), one noise cell ~300 u.
    // Albedo / roughness only (no normal), hard-limited to +-8 %.
    vec2 mu8 = vAtUv * atMidCfg.z;
    float m8 = (texture2D(atNoise, mu8 + vec2(0.13, 0.71)).g - 0.5) + 0.5 * (texture2D(atNoise, mu8 * 2.7 + vec2(0.57, 0.29)).b - 0.5);
    at_macro8 = clamp(m8 * atMidCfg.w, -0.08, 0.08) * min(on, 1.0);
  }
  #endif
}

vec4 atSample(sampler2D t, vec2 uv) {
  #ifdef AT_ANTITILE
    return mix(textureGrad(t, (uv + at_oa) * atBase, at_dx * atBase, at_dy * atBase), textureGrad(t, (uv + at_ob) * atBase, at_dx * atBase, at_dy * atBase), at_w);
  #else
    return textureGrad(t, (uv) * atBase, at_dx * atBase, at_dy * atBase);
  #endif
}
vec4 atTex(sampler2D t) { return atSample(t, atUv); }

// normals switch over a much narrower band than colour: a 20% share of the hidden sample
// keeps its strong edge normals (flake rims, brick joints) visible as ghost embossing
vec4 atTexN(sampler2D t) {
  vec4 n;
  #ifdef AT_ANTITILE
    float wn = smoothstep(0.42, 0.58, at_w);
    n = mix(textureGrad(t, (atUv + at_oa) * atBase, at_dx * atBase, at_dy * atBase), textureGrad(t, (atUv + at_ob) * atBase, at_dx * atBase, at_dy * atBase), wn);
  #else
    n = textureGrad(t, (atUv) * atBase, at_dx * atBase, at_dy * atBase);
  #endif
  #if defined( AT_LAYER ) || defined( AT_DETAIL ) || defined( AT_PAINT ) || defined( AT_GRIME ) || defined( AT_MID ) || defined( AT_WEAR )
  {
    vec3 v = n.xyz * 2.0 - 1.0;
    #ifdef AT_WEAR
      // worn arrises in the texture: steep base normal on an exposed (high-AO) texel = convex edge
      at_wearT = smoothstep(0.22, 0.5, length(v.xy) / max(length(v), 0.05)) * smoothstep(0.8, 0.97, at_orm.r) * atR6.y;
    #endif
    #ifdef AT_MID
    {
      // Toksvig: a mip-averaged (shortened) base normal means sub-pixel bumpiness -> rougher
      float bl = length(v);
      at_nvar += max(0.0, 1.0 - bl) / max(bl, 0.05);
      #ifdef AT_MID_RELIEF
      // relief only in joints / cavities (low AO) and on bevelled edges (tilted base normal)
      float jm = max(1.0 - smoothstep(0.55, 0.9, at_orm.r), smoothstep(0.12, 0.45, length(v.xy) / max(bl, 0.05)));
      v.xy += at_mid * jm;
      #endif
    }
    #endif
    #ifdef AT_LAYER
      if (at_lw > 0.0) v = mix(v, textureGrad(atLNrm, atLUv(), at_dx * atLCfg.x, at_dy * atLCfg.x).xyz * 2.0 - 1.0, at_lw);
    #endif
    #ifdef AT_DETAIL
    {
      float dd = length(vViewPosition);
      // round 6: within ~3 m the ~0.5 m detail also carries albedo and +0.25 normal (r_detail_close)
      float close = (1.0 - smoothstep(60.0, 118.0, dd)) * atR6.x;
      float df = (atDetailCfg.y * (1.0 - smoothstep(atDetailCfg.z, atDetailCfg.w, dd)) + 0.25 * close) * (1.0 - at_flat);
      if (df > 0.0) {
        vec4 d4 = textureGrad(atDetail, atUv * atDetailCfg.x, at_dx * atDetailCfg.x, at_dy * atDetailCfg.x);
        vec3 d = d4.xyz * 2.0 - 1.0;
        at_detA = (d4.a - 0.5) * 0.5 * close * (1.0 - at_flat);
        v = vec3(v.xy + d.xy * df, v.z);       // UDN blend
      }
    }
    #endif
    v = normalize(mix(v, vec3(0.0, 0.0, 1.0), at_flat));
    n.xyz = v * 0.5 + 0.5;
  }
  #endif
  return n;
}

#if defined( AT_POM ) && defined( USE_ROUGHNESSMAP )
uniform vec4 atPom;    // x depth in uv units (world depth / world units per uv), y fade start, z fade end, w min steps
uniform vec4 atPomOn;  // x on, y self-shadow strength, z depth scale
uniform vec3 atSun;    // world-space direction to the sun
float atHeight(vec2 uv) {
  #ifdef AT_ANTITILE
    float wl = smoothstep(0.1, 0.9, at_wraw);
    return mix(textureGrad(roughnessMap, (uv + at_oa) * atBase, at_dx * atBase, at_dy * atBase).a, textureGrad(roughnessMap, (uv + at_ob) * atBase, at_dx * atBase, at_dy * atBase).a, wl);
  #else
    return textureGrad(roughnessMap, (uv) * atBase, at_dx * atBase, at_dy * atBase).a;
  #endif
}
// Steep parallax (linear search front-to-back, fewer layers when seen head-on) + binary
// refine. Tangent frame from screen derivatives (works for mesh uvs and world box
// projection alike). Cost: <= AT_POM_STEPS + 4 ORM taps (x2 with anti-tiling), + 6 for the
// self-shadow ray; skipped entirely beyond the fade distance.
void atPOM() {
  float dist = length(vViewPosition);
  float fade = atPomOn.x * (1.0 - smoothstep(atPom.y, atPom.z, dist));
  if (fade <= 0.001) return;
  vec3 V = normalize(vViewPosition);
  vec3 N = normalize(vNormal);
  #ifdef DOUBLE_SIDED
    N *= gl_FrontFacing ? 1.0 : -1.0;
  #endif
  vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
  vec3 q1p = cross(q1, N), q0p = cross(N, q0);
  vec3 T = q1p * at_dx.x + q0p * at_dy.x;
  vec3 B = q1p * at_dx.y + q0p * at_dy.y;
  float det = max(dot(T, T), dot(B, B));
  if (det <= 1e-20) return;
  float isc = inversesqrt(det);
  T *= isc; B *= isc;
  vec3 vt = vec3(dot(V, T), dot(V, B), dot(V, N));
  if (vt.z <= 0.02) return;
  // fade out at grazing angles too: the offset (and the swim) grows as 1/cos
  fade *= smoothstep(0.02, 0.12, vt.z);
  float depthUV = atPom.x * atPomOn.z * fade;
  vec2 P = vt.xy / max(vt.z, 0.14) * depthUV;
  float n = floor(mix(float(AT_POM_STEPS), atPom.w, vt.z));
  float stepD = 1.0 / n;
  vec2 dUV = P * stepD;
  vec2 uv = atUv, pUv = atUv;
  float d = 0.0, pd = 0.0;
  float hgt = atHeight(uv);
  for (int i = 0; i < AT_POM_STEPS; i++) {
    if (float(i) >= n || d >= 1.0 - hgt) break;
    pUv = uv; pd = d;
    uv -= dUV; d += stepD;
    hgt = atHeight(uv);
  }
  for (int i = 0; i < 4; i++) {
    vec2 mUv = 0.5 * (pUv + uv);
    float md = 0.5 * (pd + d);
    if (md >= 1.0 - atHeight(mUv)) { uv = mUv; d = md; } else { pUv = mUv; pd = md; }
  }
  atUv = uv;
  #ifdef AT_POM_SHADOW
  if (atPomOn.y > 0.0) {
    vec3 L = normalize((viewMatrix * vec4(atSun, 0.0)).xyz);
    vec3 lt = vec3(dot(L, T), dot(L, B), dot(L, N));
    if (lt.z > 0.02) {
      float h0 = 1.0 - d;
      vec2 LP = lt.xy / max(lt.z, 0.2) * depthUV;
      float occ = 0.0;
      for (int i = 1; i <= 6; i++) {
        float t = float(i) / 6.0 * (1.0 - h0);
        occ = max(occ, (atHeight(uv + LP * t) - (h0 + t)) * (1.0 - float(i) / 7.0));
      }
      at_pomShadow = 1.0 - clamp(occ * 10.0, 0.0, 1.0) * atPomOn.y * fade;
    }
  }
  #endif
}
#endif

#if defined( AT_LAYER ) || defined( AT_PAINT ) || defined( AT_GRIME )
// Fill-level layering: every mask m (0..1) first fills the base surface's low areas
// (ORM.a below the tile mean: mortar, joints, pits), then covers the crowns.
float atFill(float m, float lo, float soft) { return smoothstep(-soft, soft, m * 1.6 - 0.8 + lo); }
void atLayers(inout vec3 col) {
  float lo = 0.5 - at_orm.a;          // + in recesses
  float layerM = 0.0, dust = 0.0, grime = 0.0, wet = 0.0, feet = 0.0, runs = 0.0, nz = 0.5, wearW = 0.0;
  #ifdef AT_PAINT
    layerM = vAtPaint.r; dust = vAtPaint.g; grime = vAtPaint.b; wet = vAtPaint.a;
  #endif
  #ifdef AT_GRIME
  if (atGrime.x > 0.0) {
    vec3 wp = vAtWP;
    vec3 wn = normalize(vAtWN);
    nz = texture2D(atNoise, wp.xz * 0.0031 + vec2(wp.y * 0.0023, 0.0)).g;
    float wall = 1.0 - smoothstep(0.4, 0.75, abs(wn.y));
    if (wall > 0.0) {
      vec2 n2 = wn.xz / max(length(wn.xz), 1e-4);
      // ground in front of the wall: the top surface, or the lowest one under an overhang
      vec2 g = atGroundAt(wp.xz + n2 * 10.0);
      float gy = g.x <= wp.y + 4.0 ? g.x : g.y;
      float above = wp.y - gy;
      float splash = texture2D(atNoise, vec2(dot(wp.xz, vec2(-n2.y, n2.x)) * 0.03, wp.y * 0.01)).b;
      float rag = texture2D(atNoise, vec2(dot(wp.xz, vec2(-n2.y, n2.x)) * 0.09, wp.y * 0.06)).g;
      feet = wall * atGrime.y * (1.0 - smoothstep(2.0, 10.0 + 18.0 * nz + 16.0 * splash + 8.0 * rag, above)) * step(-8.0, above);
      // run-off streaks hanging from the top of this wall (parapet, roof edge, ledge)
      float dTop = atGroundAt(wp.xz - n2 * 4.0).x - wp.y;
      float along = dot(wp.xz, vec2(-n2.y, n2.x));
      float s1 = texture2D(atNoise, vec2(along * 0.021, wp.y * 0.0009)).g;
      float s2 = texture2D(atNoise, vec2(along * 0.067 + 0.5, wp.y * 0.0021)).b;
      float len = 40.0 + 260.0 * s2 * s2;
      float s3 = texture2D(atNoise, vec2(along * 0.006, 0.37)).g;         // whole stretches stay clean
      runs = wall * atGrime.z * smoothstep(0.62, 0.85, 0.7 * s1 + 0.45 * s2) * smoothstep(0.35, 0.65, s3)
           * step(0.5, dTop) * (1.0 - smoothstep(0.0, len, dTop));
      // round 6 (r_streaks): water / dust streaks hanging below sills, ledges, pipes, AC units:
      // something protrudes from this face somewhere above us in the column just in front of it
      if (atR6.z > 0.0) {
        float dS = atGroundAt(wp.xz + n2 * 5.0).x - wp.y;
        float lenS = 24.0 + 110.0 * s2 * s2 + 30.0 * s1;
        float st = texture2D(atNoise, vec2(along * 0.11, wp.y * 0.0035)).g;
        float sill = step(1.0, dS) * (1.0 - smoothstep(0.0, lenS, dS)) * smoothstep(0.3, 0.7, st);
        runs = max(runs, wall * atGrime.z * 0.85 * sill * atR6.z);
      }
      #ifdef AT_WEAR
      // round 6 (r_wear): worn arrises on wall tops and outer vertical corners (the solid
      // column behind this face ends within ~6 u along the wall)
      if (atR6.y > 0.0) {
        vec2 t2 = vec2(-n2.y, n2.x);
        float cA = atGroundAt(wp.xz - n2 * 3.0 + t2 * 6.0).x, cB = atGroundAt(wp.xz - n2 * 3.0 - t2 * 6.0).x;
        float corner = max(step(cA, wp.y - 2.0), step(cB, wp.y - 2.0));
        float topE = step(0.0, dTop) * (1.0 - smoothstep(0.5, 6.0, dTop));
        float chip = smoothstep(0.35, 0.6, texture2D(atNoise, vec2(along * 0.07, wp.y * 0.07)).g);
        wearW = wall * max(corner, topE) * (0.35 + 0.65 * chip) * atR6.y;
      }
      #endif
    }
    float flo = smoothstep(0.65, 0.9, wn.y);
    if (flo > 0.0) {
      // floors: sand banks against the foot of walls, deepest in corners (not under roofs:
      // a roof covers both diagonal probes, a wall only one)
      float roof = smoothstep(6.0, 14.0, min(atGroundAt(wp.xz + vec2(5.0, 5.0)).x, atGroundAt(wp.xz - vec2(5.0, 5.0)).x) - wp.y);
      float near = 0.0, sum = 0.0;
      for (int i = 0; i < 4; i++) {
        vec2 dir = i == 0 ? vec2(1.0, 0.0) : i == 1 ? vec2(-1.0, 0.0) : i == 2 ? vec2(0.0, 1.0) : vec2(0.0, -1.0);
        float a = smoothstep(8.0, 32.0, atGroundAt(wp.xz + dir * 10.0).x - wp.y);
        float b = smoothstep(8.0, 32.0, atGroundAt(wp.xz + dir * 24.0).x - wp.y);
        float c = smoothstep(8.0, 32.0, atGroundAt(wp.xz + dir * 44.0).x - wp.y);
        float k = max(a, max(0.75 * b, 0.45 * c));
        near = max(near, k); sum += k;
      }
      near = min(1.0, near + 0.35 * (sum - near));                     // corners collect more
      float bank = texture2D(atNoise, wp.xz * 0.011).b;                  // drifts come and go along a wall
      dust = max(dust, near * flo * (1.0 - roof) * atGrime.w * (0.2 + 0.9 * bank) * (0.7 + 0.6 * nz));
    }
  }
  #endif
  #ifdef AT_LAYER
  {
    float m = clamp(layerM + atLCfg.y + atLCfg.z * feet, 0.0, 1.0);
    if (m > 0.0) {
      vec2 lu = atLUv();
      vec2 ldx = at_dx * atLCfg.x, ldy = at_dy * atLCfg.x;
      vec4 lorm = textureGrad(atLOrm, lu, ldx, ldy);
      at_lw = atFill(m, lo + 0.6 * (lorm.a - 0.5), atLCfg.w);
      if (at_lw > 0.0) {
        col = mix(col, textureGrad(atLMap, lu, ldx, ldy).rgb, at_lw);
        at_orm = mix(at_orm, lorm, at_lw);
        lo = 0.5 - at_orm.a;
      }
    }
  }
  #endif
  float dirt = clamp(grime + feet, 0.0, 1.0);
  if (dirt > 0.0) {
    float w = atFill(dirt, lo * 1.2, 0.3) * (0.75 + 0.25 * nz);
    col *= mix(vec3(1.0), vec3(0.62, 0.55, 0.47), w * 0.65);     // umber soil / soot
    at_orm.g = min(1.0, at_orm.g + 0.05 * w);
    at_orm.r *= 1.0 - 0.12 * w;
  }
  if (runs > 0.0) col *= 1.0 - runs * vec3(0.2, 0.21, 0.23);
  if (wearW > 0.0) {
    col = mix(col, col * 1.1 + 0.012, wearW * 0.8);
    at_orm.g = min(1.0, at_orm.g + 0.1 * wearW);
  }
  if (dust > 0.0) {
    float w = atFill(dust, lo * 1.3, 0.22);
    col = mix(col, atDustCol * (0.9 + 0.2 * nz), w * 0.8);
    at_orm.g = mix(at_orm.g, 0.95, w);
    at_flat = max(at_flat, w * 0.65);
  }
  if (wet > 0.0) {
    float damp = atFill(wet, lo * 1.5, 0.2);
    float pud = smoothstep(0.0, 0.06, wet * 1.3 - 0.85 + lo * 1.6);   // standing water in the lowest areas
    float w = max(damp, pud);
    col *= mix(1.0, 0.55, w);
    at_orm.g = mix(at_orm.g, at_orm.g * 0.35, damp);
    at_orm.g = mix(at_orm.g, 0.04, pud);
    at_flat = max(at_flat, pud);
  }
}
#endif
`;

const FRAG_MAP = /* glsl */`
atSetup();
#if defined( AT_POM ) && defined( USE_ROUGHNESSMAP )
  atPOM();
#endif
#if defined( AT_ANTITILE ) && defined( USE_ROUGHNESSMAP )
  // height blend of the two stochastic samples: ORM.a holds height, higher features win
  {
    vec4 atOa = textureGrad(roughnessMap, (atUv + at_oa) * atBase, at_dx * atBase, at_dy * atBase);
    vec4 atOb = textureGrad(roughnessMap, (atUv + at_ob) * atBase, at_dx * atBase, at_dy * atBase);
    float t = smoothstep(0.1, 0.9, at_w);
    float ha = atOa.a + 1.0 - t, hb = atOb.a + t;
    float m = max(ha, hb) - atCfg2.x;
    float wa = max(ha - m, 0.0), wb = max(hb - m, 0.0);
    at_w = wb / (wa + wb + 1e-5);
    at_orm = mix(atOa, atOb, at_w);
  }
#elif defined( AT_ANTITILE )
  at_w = smoothstep(0.3, 0.7, at_w);
#elif defined( USE_ROUGHNESSMAP )
  at_orm = textureGrad(roughnessMap, (atUv) * atBase, at_dx * atBase, at_dy * atBase);
#endif
#ifdef USE_MAP
  vec4 sampledDiffuseColor = atTex(map);
  diffuseColor *= sampledDiffuseColor;
#endif
#ifdef AT_MACRO
  // darker patches drift towards a dusty umber, lighter ones towards sun-bleached
  float atM = at_macro * atCfg.x;
  diffuseColor.rgb *= 1.0 + atM * vec3(1.0, 1.06, 1.18);
#endif
#ifdef AT_MID
  diffuseColor.rgb *= 1.0 + at_macro8 * vec3(1.0, 1.03, 1.08);
  at_orm.g *= 1.0 - at_macro8;                      // damp/traffic patches a touch glossier
  #ifdef AT_RMIN
  at_orm.g = mix(at_orm.g, max(at_orm.g, AT_RMIN), min(atMidOn, 1.0));   // matte stone: no sparkle
  #endif
#endif
#if defined( AT_LAYER ) || defined( AT_PAINT ) || defined( AT_GRIME )
  atLayers(diffuseColor.rgb);
#endif
`;

const FRAG_ROUGH = /* glsl */`
float roughnessFactor = roughness;
#ifdef USE_ROUGHNESSMAP
  roughnessFactor *= at_orm.g;
#endif
#ifdef AT_MACRO
  roughnessFactor = clamp(roughnessFactor - at_macro * atCfg.y, 0.03, 1.0);
#endif
`;

const FRAG_METAL = /* glsl */`
float metalnessFactor = metalness;
#ifdef USE_METALNESSMAP
  #ifndef USE_ROUGHNESSMAP
    at_orm = atTex(metalnessMap);
  #endif
  metalnessFactor *= at_orm.b;
#endif
`;

const SUN_HOOK = 'getDirectionalLightInfo( directionalLight, directLight );';
const SUN_INJECT = `${SUN_HOOK}
		#if ( UNROLLED_LOOP_INDEX == 0 )
		directLight.color *= at_pomShadow;
		#endif`;

function patch(shader, u, flags) {
  Object.assign(shader.uniforms, u);
  // feature switches go into the source (material.defines does not survive .clone())
  const defs = flags.map((f) => `#define ${f}\n`).join('');
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', defs + '#include <common>\n' + VPARS)
    .replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT_UV);
  let aoChunk = THREE.ShaderChunk.aomap_fragment
    .replace('texture2D( aoMap, vAoMapUv ).r', 'at_orm.r');
  aoChunk = '#if defined( USE_AOMAP ) && !defined( USE_ROUGHNESSMAP )\n at_orm = atTex(aoMap);\n#endif\n' + aoChunk;
  const nrmChunk = THREE.ShaderChunk.normal_fragment_maps
    .replaceAll('texture2D( normalMap, vNormalMapUv )', 'atTexN( normalMap )')
    + '\n#ifdef AT_MID\n  roughnessFactor = clamp(sqrt(roughnessFactor * roughnessFactor + 1.5 * at_nvar * min(atMidOn, 1.0)), 0.03, 1.0);\n#endif\n'
    + '#ifdef AT_DETAIL\n  diffuseColor.rgb *= 1.0 + at_detA;\n#endif\n'
    + '#ifdef AT_WEAR\n  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.1 + 0.012, at_wearT);\n  roughnessFactor = min(1.0, roughnessFactor + 0.1 * at_wearT);\n#endif\n';
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', defs + '#include <common>\n' + FPARS)
    .replace('void main() {', FRAG_FUNCS + '\nvoid main() {')
    .replace('#include <map_fragment>', FRAG_MAP)
    .replace('#include <roughnessmap_fragment>', FRAG_ROUGH)
    .replace('#include <metalnessmap_fragment>', FRAG_METAL)
    .replace('#include <normal_fragment_maps>', nrmChunk)
    .replace('#include <aomap_fragment>', aoChunk);
}

// Runs after every other patch (lighting.js expands lights_fragment_begin itself; with the
// stock lights we expand it here) so the POM self-shadow reaches the sun term only.
function sunHook(shader) {
  let fs = shader.fragmentShader;
  if (fs.includes('#include <lights_fragment_begin>')) fs = fs.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin);
  shader.fragmentShader = fs.replace(SUN_HOOK, SUN_INJECT);
}

// cfg: { antiTile, macro:[albedo, rough], macroScale, world (units per tile) | 0, repeat:[x,y], offset:[x,y],
//        pom: { depth (uv units), fade:[a,b], steps, minSteps, shadow } | null,
//        detail: { tex, scale, strength, fade:[a,b] } | null,
//        mid: { tex, scale, strength, macroScale, macro } | null   (~1 m normal + ~8 m macro),
//        layer: { scale, amount, feet, soft } | null, paint: bool, grime: bool, dust: hex,
//        onGrime: fn (called at compile while the ground field is missing) }
// Clone-safe: config lives in this closure (not userData / defines, which .clone() rewrites),
// so `copy.onBeforeCompile = base.onBeforeCompile` keeps the full patch.
// Returns the uniform set (textures.js late-binds layer/detail textures into it).
export function installPatch(mat, cfg) {
  const repeat = cfg.repeat || [1, 1];
  const world = cfg.world ? 1 / cfg.world : 0;
  const u = {
    atNoise: { value: atNoiseTexture() },
    atCfg: { value: new THREE.Vector4(cfg.macro?.[0] ?? 0, cfg.macro?.[1] ?? 0, cfg.macroScale ?? 0.11, cfg.antiTileScale ?? 1 / 48) },
    atCfg2: { value: new THREE.Vector4(cfg.blendDepth ?? 0.3, 0, 0, 0) },
    atBase: { value: 1 },
    atR6: SHARED.atR6,
    atWorld: { value: new THREE.Vector4(
      (world || 1) * repeat[0], (world || 1) * repeat[1], cfg.offset?.[0] ?? 0, cfg.offset?.[1] ?? 0) },
  };
  const flags = [];
  if (cfg.antiTile) flags.push('AT_ANTITILE');
  if (cfg.macro && (cfg.macro[0] || cfg.macro[1])) flags.push('AT_MACRO');
  if (world) flags.push('AT_WORLD');
  if (cfg.pom) {
    const p = cfg.pom;
    flags.push('AT_POM', `AT_POM_STEPS ${(p.steps | 0) || 12}`);
    if (p.shadow) flags.push('AT_POM_SHADOW');
    u.atPom = { value: new THREE.Vector4(p.depth, p.fade?.[0] ?? 260, p.fade?.[1] ?? 520, p.minSteps ?? 4) };
    u.atPomOn = SHARED.atPomOn;
    u.atSun = SHARED.atSun;
  }
  if (cfg.detail) {
    const d = cfg.detail;
    flags.push('AT_DETAIL');
    u.atDetail = { value: d.tex || null };
    u.atDetailCfg = { value: new THREE.Vector4(d.scale, d.strength, d.fade?.[0] ?? 90, d.fade?.[1] ?? 320) };
  }
  if (cfg.mid) {
    const m = cfg.mid;
    flags.push('AT_MID');
    if (m.strength > 0) flags.push('AT_MID_RELIEF');
    if (m.rmin > 0) flags.push(`AT_RMIN ${m.rmin.toFixed(3)}`);
    u.atMid = { value: m.tex || null };
    u.atMidOn = SHARED.atMidOn;
    u.atMidCfg = { value: new THREE.Vector4(m.scale, m.strength, m.macroScale, m.macro) };
  }
  if (cfg.layer) {
    const l = cfg.layer;
    flags.push('AT_LAYER');
    u.atLMap = { value: null }; u.atLNrm = { value: null }; u.atLOrm = { value: null };
    u.atLCfg = { value: new THREE.Vector4(l.scale ?? 1, l.amount ?? 0, l.feet ?? 0, l.soft ?? 0.12) };
  }
  if (cfg.paint) flags.push('AT_PAINT');
  if (cfg.wear) flags.push('AT_WEAR');
  if (cfg.grime) {
    flags.push('AT_GRIME');
    u.atGround = SHARED.atGround; u.atGroundXf = SHARED.atGroundXf; u.atGrime = SHARED.atGrime;
  }
  if (cfg.layer || cfg.paint || cfg.grime) u.atDustCol = { value: new THREE.Color(cfg.dust ?? 0xb9a17c) };
  Object.defineProperty(mat, '_atUniforms', { value: u, enumerable: false, configurable: true });

  // Chain instead of overwrite: anything later assigned to onBeforeCompile runs after us
  // (only for this material; a clone that reuses our function gets just the patch).
  let extra = null;
  const pomShadow = flags.includes('AT_POM_SHADOW');
  const mine = function (shader, renderer) {
    patch(shader, u, flags);
    if (extra && this === mat) extra.call(this, shader, renderer);
    if (pomShadow) sunHook(shader);
    if (cfg.grime && !SHARED.groundReady) cfg.onGrime?.();
  };
  Object.defineProperty(mat, 'onBeforeCompile', {
    configurable: true, enumerable: true,
    get: () => mine,
    set: (fn) => { extra = fn === mine ? extra : fn; },
  });
  const key = `at3|${flags.join(',')}`;
  mat.customProgramCacheKey = () => key;
  return u;
}
