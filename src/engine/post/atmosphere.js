// Deferred world composite (before the viewmodel is drawn):
//   * GTAO applied to ambient light only (alpha = indirect fraction written by lit materials),
//     with a colour multi-bounce approximation so corners go warm-dark, not grey;
//   * exponential height fog with sky-matched inscatter + forward sun glow (aerial perspective).
import * as THREE from 'three';
import { fsMaterial } from './common.js';
import { DEPTH_GLSL } from './common.js';
import { SKY_GLSL, skyUniforms } from '../sky.js';
import { lightUniforms } from '../lighting.js';
import { GBUF_GLSL } from './ssr.js';

const FS = DEPTH_GLSL + SKY_GLSL + GBUF_GLSL + /* glsl */`
uniform sampler2D tColor, tDepth, tAO, tAOZ;
uniform vec2 uAOTexel;
uniform float uAOOn, uAOHalf;
uniform vec2 uTanHalf;
uniform mat4 uCamWorld;
uniform vec3 uCamPos;
uniform vec4 uFog;       // x density, y height falloff (1/H), z base height, w max opacity
uniform vec3 uFogTint;
uniform float uDebug;
uniform sampler2D tVol, tSSIL, tGB, tSSR;
uniform vec2 uSSR;        // x on, y env-probe intensity the materials use
uniform float uFogStart, uSkyDust, uOchre;
uniform vec4 uVolOn;      // x vol on, y ssil on, z ssil strength, w vol strength
uniform vec2 uVolTexel;
uniform vec4 uCS;         // x on, y length (units), z thickness (units), w fade distance
uniform vec3 uSunView;    // to-sun direction in view space
uniform float uFrame, uAODirect, uSkySat;
uniform highp sampler3D rpGI3;
uniform vec3 rpGIMin, rpGIInvSize;
uniform float rpGIOn;
varying vec2 vUv;

// 0 in sealed interiors, 1 in the open (from the baked sky visibility)
float outdoors(vec3 wp) {
  if (rpGIOn < 0.5) return 1.0;
  float v = texture(rpGI3, (wp - rpGIMin) * rpGIInvSize).r;
  return smoothstep(0.02, 0.22, v);
}
bool bad(vec3 c) { return any(isnan(c)) || any(isinf(c)); }

float aoUpsample(vec2 uv, float z) {
  if (uAOHalf < 0.5) return texture(tAO, uv).r;
  // joint bilateral: 4 nearest low-res texels weighted by depth similarity
  vec2 p = uv / uAOTexel - 0.5;
  vec2 f = fract(p);
  vec2 b = (floor(p) + 0.5) * uAOTexel;
  float s = 0.0, ws = 0.0;
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
    vec2 q = b + vec2(i, j) * uAOTexel;
    float bw = (i == 0 ? 1.0 - f.x : f.x) * (j == 0 ? 1.0 - f.y : f.y);
    float zq = texture(tAOZ, q).r;
    float w = bw / (1e-3 + abs(zq - z) / z * 40.0) + 1e-5;
    s += texture(tAO, q).r * w; ws += w;
  }
  return s / ws;
}

float rpIGN2(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

// bilateral upsample of a low-res buffer whose alpha holds linear depth
vec3 volUpsample(vec2 uv, float z) {
  // 3x3 tent around the nearest low-res texel, depth-weighted: smooths the quarter-res
  // jitter pattern without bleeding across depth edges
  vec2 p = uv / uVolTexel - 0.5;
  vec2 c0 = (floor(p + 0.5) + 0.5) * uVolTexel;
  vec2 f = p - floor(p + 0.5);
  vec3 s = vec3(0.0); float ws = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 q = c0 + vec2(i, j) * uVolTexel;
    vec4 t = texture(tVol, q);
    vec2 dd = vec2(i, j) - f;
    float bw = max(0.0, 1.5 - abs(dd.x)) * max(0.0, 1.5 - abs(dd.y));
    float w = bw / (1e-3 + abs(t.a - z) / max(z, 1.0) * 20.0) + 1e-5;
    s += t.rgb * w; ws += w;
  }
  return s / ws;
}

// contact shadow: short screen-space ray toward the sun against the depth buffer
float contactShadow(vec3 vp, float z) {
  if (z > uCS.w) return 1.0;
  float len = uCS.y * (1.0 + z / 900.0);
  float j = rpIGN2(gl_FragCoord.xy + uFrame * 5.588);
  float occ = 0.0;
  for (int i = 0; i < 10; i++) {
    float t = (float(i) + j) / 10.0;
    vec3 p = vp + uSunView * (len * t + 0.6 + z * 0.0015);
    if (p.z >= -1.0) break;
    vec2 uv = p.xy / (-p.z) / uTanHalf * 0.5 + 0.5;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) break;
    float ds = texture(tDepth, uv).r;
    if (ds >= 1.0) continue;
    float dz = -p.z - rpLinearDepth(ds);
    float th = uCS.z * (1.0 + z / 600.0);
    if (dz > 0.02 * (1.0 + z * 0.01) && dz < th) { occ = 1.0 - t * 0.5; break; }
  }
  return 1.0 - occ * (1.0 - smoothstep(uCS.w * 0.6, uCS.w, z));
}

vec3 multiBounce(float v, vec3 alb) {
  vec3 a = 2.0404 * alb - 0.3324;
  vec3 b = -4.7951 * alb + 0.6417;
  vec3 c = 2.7552 * alb + 0.6903;
  return max(vec3(v), ((v * a + b) * v + c) * v);
}

void main() {
  vec4 c = texture(tColor, vUv);
  if (bad(c.rgb) || isnan(c.a)) {
    // NaN/Inf from a bad shading sample: patch from valid neighbours instead of a black hole
    vec2 tx = 1.0 / vec2(textureSize(tColor, 0));
    vec4 acc = vec4(0.0);
    for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
      vec4 q = texture(tColor, vUv + vec2(i, j) * tx);
      if (!bad(q.rgb) && !isnan(q.a)) acc += vec4(q.rgb, 1.0);
    }
    c = vec4(acc.w > 0.0 ? acc.rgb / acc.w : vec3(0.0), 1.0);
  }
  c.rgb = min(c.rgb, vec3(6.0e4));
  float d = texture(tDepth, vUv).r;
  if (d >= 1.0) {
    { float sl = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722)); c.rgb = max(vec3(0.0), sl + (c.rgb - sl) * uSkySat); }
    if (uSkyDust > 0.0) {
      // airborne dust veils the sky too: toward the haze colour, most near the horizon
      vec3 vd = vec3((vUv * 2.0 - 1.0) * uTanHalf, -1.0);
      vec3 rs = normalize((uCamWorld * vec4(normalize(vd), 0.0)).xyz);
      vec3 hs = normalize(vec3(rs.x, clamp(rs.y, 0.0, 0.25) * 0.35 + 0.01, rs.z));
      vec3 dc = rpSkyRadiance(hs, 0.0) * uFogTint + rpSunGlow * 0.35 * rpPhaseHG(dot(rs, rpSunDir), 0.7) * uFogTint;
      dc = mix(dc, dot(dc, vec3(0.2126, 0.7152, 0.0722)) * vec3(1.42, 0.97, 0.55), uOchre);
      c.rgb = mix(c.rgb, dc, uSkyDust * (1.0 - 0.45 * smoothstep(0.0, 0.8, rs.y)));
    }
    if (uVolOn.x > 0.5) { vec3 vl = volUpsample(vUv, 1e5); if (!bad(vl)) c.rgb += vl * uVolOn.w * uFogTint; }
    gl_FragColor = vec4(c.rgb, 1.0); return;
  }
  float z = rpLinearDepth(d);
  vec3 vp = vec3((vUv * 2.0 - 1.0) * uTanHalf * z, -z);
  float ind = clamp(c.a, 0.0, 1.0);
  // albedo chroma estimate from the lit colour; bright sandy albedos bounce more
  float l = max(dot(c.rgb, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
  vec3 alb = clamp(c.rgb / l * 0.42, 0.0, 0.85);
  vec3 base = c.rgb;
  vec3 aoc = vec3(1.0);
  if (uAOOn > 0.5) {
    float ao = aoUpsample(vUv, z);
    aoc = max(multiBounce(ao, alb), vec3(0.25));
    if (uDebug > 0.5 && uDebug < 1.5) { gl_FragColor = vec4(aoc, 1.0); return; }
  }
  vec3 rdw = normalize((uCamWorld * vec4(vp / length(vp), 0.0)).xyz);
  if (uSSR.x > 0.5) {
    vec4 g = texture(tGB, vUv);
    if (rpGBufValid(g)) {
      vec4 s = texture(tSSR, vUv);
      if (s.a > 0.002 && !bad(s.rgb)) {
        float rough = rpGBRough(g), metal = rpGBMetal(g);
        vec3 N = rpOctDecode(g.rg);
        float NoV = clamp(dot(N, -rdw), 0.0, 1.0);
        vec3 F0 = mix(vec3(0.04), clamp(alb * 1.9, 0.0, 1.0), metal);
        // environment BRDF (Karis' analytic fit)
        vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
        float a004 = min(r.x * r.x, exp2(-9.28 * NoV)) * r.x + r.y;
        vec2 AB = vec2(-1.04, 1.04) * a004 + r.zw;
        vec3 spec = F0 * AB.x + AB.y;
        // replace what the material already reflected from the sky probe (its luminance is in
        // the G-buffer; the hue comes from the sky in the reflected direction)
        vec3 refl = reflect(rdw, N);
        refl.y = max(refl.y, 0.02);
        vec3 sky = rpSkyRadiance(normalize(refl), 0.0);
        vec3 envMat = sky / max(dot(sky, vec3(0.2126, 0.7152, 0.0722)), 1e-4) * (g.a - 1.0);
        vec3 add = s.a * (spec * s.rgb - envMat);
        if (uDebug > 4.5) { gl_FragColor = vec4(s.rgb * s.a * spec * 3.0, 1.0); return; }
        base = max(base + add, base * 0.25);
      }
    }
  }
  // AO scales the ambient fraction, contact shadows the direct (sun) fraction
  float cs = uCS.x > 0.5 && ind < 0.98 ? contactShadow(vp, z) : 1.0;
  // a little of the AO also reaches direct light: wall/floor and crate/floor joins read as
  // contact even in sun (artistic, like the baked contact AO of offline lightmaps)
  c.rgb = base * (ind * aoc + (1.0 - ind) * cs * mix(vec3(1.0), aoc, uAODirect));
  if (uDebug > 1.5 && uDebug < 2.5) { gl_FragColor = vec4(vec3(cs), 1.0); return; }
  if (uVolOn.y > 0.5) {
    // fine-scale bounce light, received by the ambient-lit part of the surface
    vec3 bl = texture(tSSIL, vUv).rgb;
    if (!bad(bl)) {
      vec3 add = bl * alb * uVolOn.z * ind * aoc;
      // bleed stays a tint: at most 10% of the receiver's own luminance
      float lr = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722)), la = dot(add, vec3(0.2126, 0.7152, 0.0722));
      c.rgb += add * min(1.0, 0.1 * lr / max(la, 1e-6));
    }
    if (uDebug > 2.5 && uDebug < 3.5) { gl_FragColor = vec4(bl * alb * uVolOn.z, 1.0); return; }
  }
  // world-space view ray
  float dist = length(vp);
  vec3 rd = normalize((uCamWorld * vec4(vp / dist, 0.0)).xyz);
  // exponential height fog, analytic integral along the ray
  float k = uFog.y;
  float h0 = uCamPos.y - uFog.z;
  float dy = rd.y * dist;
  float fy = abs(dy * k) > 1e-4 ? (1.0 - exp(-dy * k)) / (dy * k) : 1.0;
  float tau = uFog.x * exp(-h0 * k) * max(dist - uFogStart, 0.0) * fy;
  // no haze inside tunnels/under roofs: weight by how open both ends of the ray are
  tau *= 0.5 * (outdoors(uCamPos) + outdoors(uCamPos + rd * dist));
  float fog = min(1.0 - exp(-tau), uFog.w);
  // inscatter: sky radiance just above the horizon in this azimuth (so distant walls melt into
  // the horizon haze) tinted by the map's haze colour
  vec3 hd = normalize(vec3(rd.x, clamp(rd.y, 0.0, 0.25) * 0.35 + 0.01, rd.z));
  vec3 fogCol = rpSkyRadiance(hd, 0.0) * uFogTint;
  // Mie forward scatter of the dust (g ~0.7): views toward the sun glow through the haze
  fogCol += rpSunGlow * 0.35 * rpPhaseHG(dot(rd, rpSunDir), 0.7) * uFogTint;
  // airborne ochre dust (look cvar fog_ochre): same luminance, dust hue
  fogCol = mix(fogCol, dot(fogCol, vec3(0.2126, 0.7152, 0.0722)) * vec3(1.42, 0.97, 0.55), uOchre);
  c.rgb = mix(c.rgb, fogCol, fog);
  if (uVolOn.x > 0.5) {
    vec3 vl = volUpsample(vUv, z);
    if (!bad(vl)) c.rgb += vl * uVolOn.w * uFogTint;
    if (uDebug > 3.5 && uDebug < 4.5) { gl_FragColor = vec4(vl * uVolOn.w * 4.0, 1.0); return; }
  }
  gl_FragColor = vec4(c.rgb, 1.0);
}`;

export class AtmospherePass {
  constructor() {
    this.material = fsMaterial({
      name: 'rp.atmosphere', fragmentShader: FS,
      uniforms: {
        ...skyUniforms,
        tColor: { value: null }, tDepth: { value: null }, tAO: { value: null }, tAOZ: { value: null },
        uAOTexel: { value: new THREE.Vector2(1, 1) }, uAOOn: { value: 1 }, uAOHalf: { value: 0 },
        uNearFar: { value: new THREE.Vector2(1, 12000) },
        uTanHalf: { value: new THREE.Vector2(1, 1) },
        uCamWorld: { value: new THREE.Matrix4() },
        uCamPos: { value: new THREE.Vector3() },
        uFog: { value: new THREE.Vector4(1.2e-4, 1 / 700, 0, 0.82) },
        uAODirect: { value: 0.25 }, uSkySat: { value: 1.15 }, uFogStart: { value: 0 }, uSkyDust: { value: 0 }, uOchre: { value: 0 },
        uFogTint: { value: new THREE.Color(1, 1, 1) },
        uDebug: { value: 0 },
        tVol: { value: null }, tSSIL: { value: null }, tGB: { value: null }, tSSR: { value: null },
        uSSR: { value: new THREE.Vector2(0, 0.6) },
        uVolOn: { value: new THREE.Vector4(0, 0, 0.5, 1) }, uVolTexel: { value: new THREE.Vector2(1, 1) },
        uCS: { value: new THREE.Vector4(0, 10, 14, 2200) }, uSunView: { value: new THREE.Vector3(0, 1, 0) }, uFrame: { value: 0 },
        rpGI3: lightUniforms.rpGI3, rpGIMin: lightUniforms.rpGIMin,
        rpGIInvSize: lightUniforms.rpGIInvSize, rpGIOn: lightUniforms.rpGIOn,
      },
    });
  }
  update(camera) {
    const u = this.material.uniforms;
    u.uNearFar.value.set(camera.near, camera.far);
    const ty = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / (camera.zoom || 1);
    u.uTanHalf.value.set(ty * camera.aspect, ty);
    u.uCamWorld.value.copy(camera.matrixWorld);
    u.uCamPos.value.setFromMatrixPosition(camera.matrixWorld);
    u.uFrame.value = (u.uFrame.value + 1) % 256;
  }
  setSunView(sunDir, camera) {
    this.material.uniforms.uSunView.value.copy(sunDir).transformDirection(camera.matrixWorldInverse);
  }
}
