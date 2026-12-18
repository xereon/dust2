// Screen-space reflections at half resolution.
//   * G-buffer (lighting.js MRT attachment): world normal (after normal maps), roughness, metalness;
//   * reflection vector jittered inside a roughness cone (GGX-ish, new sample every frame; the
//     noise is resolved by TAA, which runs after the composite);
//   * perspective-correct screen-space linear march + binary refinement, thickness test;
//   * hit colour from last frame's TAA history (lit, AO'd, fogged), reprojected; current lit
//     frame when TAA is off;
//   * confidence fades at screen edges, toward-camera rays, distance and roughness. The
//     atmosphere pass composites it with an environment-BRDF weight, replacing the estimated
//     sky-probe reflection the material already has (the env probe is the fallback).
import * as THREE from 'three';
import { fsMaterial, makeRT, Blitter, NOISE_GLSL } from './common.js';
import { REPROJ_GLSL } from './taa.js';

export const GBUF_GLSL = /* glsl */`
vec3 rpOctDecode(vec2 e) {
  e = e * 2.0 - 1.0;
  vec3 n = vec3(e.xy, 1.0 - abs(e.x) - abs(e.y));
  float t = max(-n.z, 0.0);
  n.x += n.x >= 0.0 ? -t : t;
  n.y += n.y >= 0.0 ? -t : t;
  return normalize(n);
}
bool rpGBufValid(vec4 g) { return g.a > 0.99; }
float rpGBMetal(vec4 g) { return g.b >= 0.5 ? 1.0 : 0.0; }
float rpGBRough(vec4 g) { return (g.b - 0.5 * rpGBMetal(g)) * 2.0; }
`;

const FS = REPROJ_GLSL + NOISE_GLSL + GBUF_GLSL + /* glsl */`
uniform sampler2D tDepth, tGB, tColor;
uniform mat4 uProj, uView;
uniform float uUseHist, uFrame, uSteps, uMaxRough, uMaxDist;
uniform vec2 uRes;
varying vec2 vUv;

vec3 vposAt(vec2 uv, float z) { return vec3((uv * 2.0 - 1.0) * uTanHalf * z, -z); }
float sceneZ(vec2 uv) { float d = texture(tDepth, uv).r; return d >= 1.0 ? 1e7 : rpLinearDepth(d); }

void main() {
  float d = texture(tDepth, vUv).r;
  vec4 g = texture(tGB, vUv);
  if (d >= 1.0 || !rpGBufValid(g) || rpGBRough(g) > uMaxRough) { gl_FragColor = vec4(0.0); return; }
  float z = rpLinearDepth(d);
  vec3 P = vposAt(vUv, z);
  vec3 N = normalize((uView * vec4(rpOctDecode(g.rg), 0.0)).xyz);
  vec3 V = normalize(P);
  // roughness cone: perturb the normal toward a random tangent direction
  float rough = rpGBRough(g);
  float a = rough * rough;
  float r1 = rpIGN(gl_FragCoord.xy + uFrame * 5.588), r2 = rpIGN(gl_FragCoord.xy * 1.31 + 19.0 + uFrame * 2.37);
  vec3 T = normalize(abs(N.y) < 0.99 ? cross(N, vec3(0.0, 1.0, 0.0)) : cross(N, vec3(1.0, 0.0, 0.0)));
  vec3 B = cross(N, T);
  float ph = r1 * 6.2831853, rr = a * sqrt(r2) * 0.9;
  vec3 H = normalize(N + (T * cos(ph) + B * sin(ph)) * rr);
  vec3 R = reflect(V, H);
  if (dot(R, N) <= 0.0) R = reflect(V, N);
  // rays heading back at the camera leave the screen immediately: fade them
  float facing = 1.0 - smoothstep(-0.1, 0.5, R.z);
  if (facing <= 0.0) { gl_FragColor = vec4(0.0); return; }

  // clip the ray to the near plane
  float L = uMaxDist * (0.5 + z / 1500.0);
  if (P.z + R.z * L > -2.0) L = (-2.0 - P.z) / R.z;
  vec3 E = P + R * L;
  vec4 c0 = uProj * vec4(P, 1.0), c1 = uProj * vec4(E, 1.0);
  float k0 = 1.0 / c0.w, k1 = 1.0 / c1.w;
  vec2 s0 = c0.xy * k0 * 0.5 + 0.5, s1 = c1.xy * k1 * 0.5 + 0.5;
  // limit to the screen
  vec2 dS = s1 - s0;
  float tmax = 1.0;
  if (s1.x < 0.0) tmax = min(tmax, -s0.x / dS.x);
  if (s1.x > 1.0) tmax = min(tmax, (1.0 - s0.x) / dS.x);
  if (s1.y < 0.0) tmax = min(tmax, -s0.y / dS.y);
  if (s1.y > 1.0) tmax = min(tmax, (1.0 - s0.y) / dS.y);
  float pixLen = length(dS * tmax * uRes);
  float n = clamp(pixLen / 3.0, 4.0, uSteps);
  float jit = rpIGN(gl_FragCoord.xy * 0.73 + uFrame * 7.13);
  float tPrev = 0.0, tHit = -1.0;
  for (int i = 1; i <= 48; i++) {
    if (float(i) > n) break;
    float t = (float(i) - 0.5 + jit) / n * tmax;
    vec2 uv = s0 + dS * t;
    float rz = 1.0 / mix(k0, k1, t);           // ray view depth (perspective-correct)
    float sz = sceneZ(uv);
    float th = 6.0 + rz * 0.03;
    if (rz > sz + 0.5 && rz < sz + th) { tHit = t; break; }
    tPrev = t;
  }
  if (tHit < 0.0) { gl_FragColor = vec4(0.0); return; }
  // binary refinement
  float lo = tPrev, hi = tHit;
  for (int i = 0; i < 5; i++) {
    float m = 0.5 * (lo + hi);
    vec2 uv = s0 + dS * m;
    float rz = 1.0 / mix(k0, k1, m);
    if (rz > sceneZ(uv)) hi = m; else lo = m;
  }
  vec2 huv = s0 + dS * hi;
  float hd = texture(tDepth, huv).r;
  // a hit on a surface facing away from the ray is a back face seen through a gap: reject
  vec4 hg = texture(tGB, huv);
  if (rpGBufValid(hg) && dot((uView * vec4(rpOctDecode(hg.rg), 0.0)).xyz, R) > 0.2) { gl_FragColor = vec4(0.0); return; }
  vec2 cuv = huv;
  if (uUseHist > 0.5) {
    cuv = rpReproject(huv, hd);
    if (cuv.x < 0.0 || cuv.y < 0.0 || cuv.x > 1.0 || cuv.y > 1.0) cuv = huv;
  }
  vec3 col = texture(tColor, cuv).rgb;
  if (any(isnan(col)) || any(isinf(col))) { gl_FragColor = vec4(0.0); return; }
  vec2 e = smoothstep(0.0, 0.08, huv) * smoothstep(0.0, 0.08, 1.0 - huv);
  float conf = e.x * e.y * facing * (1.0 - smoothstep(0.65, 0.95, hi)) * (1.0 - smoothstep(uMaxRough * 0.6, uMaxRough, rough));
  gl_FragColor = vec4(min(col, vec3(64.0)), conf);
}`;

export class SSR {
  constructor(reproj) {
    this.blit = new Blitter();
    this.rt = makeRT(1, 1, { name: 'rp.ssr' });
    this.scale = 0.5;
    this.material = fsMaterial({ name: 'rp.ssr', fragmentShader: FS, uniforms: {
      ...reproj,
      tDepth: { value: null }, tGB: { value: null }, tColor: { value: null },
      uProj: { value: new THREE.Matrix4() }, uView: { value: new THREE.Matrix4() },
      uUseHist: { value: 0 }, uFrame: { value: 0 }, uSteps: { value: 24 }, uMaxRough: { value: 0.55 }, uMaxDist: { value: 900 },
      uRes: { value: new THREE.Vector2(1, 1) },
    } });
    this.w = this.h = 1;
  }
  get texture() { return this.rt.texture; }
  setSize(W, H, scale = this.scale) {
    this.scale = scale;
    const w = Math.max(1, Math.round(W * scale)), h = Math.max(1, Math.round(H * scale));
    this.w = w; this.h = h;
    this.rt.setSize(w, h);
    this.material.uniforms.uRes.value.set(W, H);
  }
  /** projUnjittered: the camera projection without TAA jitter. */
  render(renderer, depth, gbuf, color, useHist, camera, projUnjittered) {
    const U = this.material.uniforms;
    U.tDepth.value = depth; U.tGB.value = gbuf; U.tColor.value = color; U.uUseHist.value = useHist ? 1 : 0;
    U.uProj.value.copy(projUnjittered);
    U.uView.value.copy(camera.matrixWorldInverse);
    U.uFrame.value = (U.uFrame.value + 1) % 256;
    this.blit.draw(renderer, this.material, this.rt);
  }
  dispose() { this.rt.dispose(); this.blit.dispose(); }
}
