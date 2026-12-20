// Screen-space indirect light (one diffuse bounce at fine scale), at AO resolution.
// The baked irradiance volume carries bounce light at ~1 m scale; this adds the fine-scale part:
// sunlit plaster warming the shaded wall right next to it, a bright floor lifting a door frame.
// Per pixel: reconstruct position + normal from the linear depth the GTAO pass already wrote,
// gather N spiral samples of the lit HDR frame inside a world-space radius, weight by the
// receiver cosine, distance falloff and a crude sender-facing test. Noise is interleaved
// gradient (changes per frame) and is resolved by TAA; the atmosphere pass composites it onto
// the ambient fraction only.
import * as THREE from 'three';
import { fsMaterial, makeRT, Blitter, NOISE_GLSL } from './common.js';

const FS = NOISE_GLSL + /* glsl */`
#define N 8
uniform sampler2D tZ, tColor;
uniform vec2 uTexel, uTanHalf;
uniform float uRadius, uProjScale, uMaxPx, uFrame, uDepthRej;
varying vec2 vUv;
vec3 vpos(vec2 uv, float z) { return vec3((uv * 2.0 - 1.0) * uTanHalf * z, -z); }
float Z(vec2 uv) { return texture(tZ, uv).r; }
void main() {
  float z = Z(vUv);
  if (z > 1e5) { gl_FragColor = vec4(0.0); return; }
  vec3 P = vpos(vUv, z);
  vec3 pl = vpos(vUv - vec2(uTexel.x, 0.0), Z(vUv - vec2(uTexel.x, 0.0)));
  vec3 pr = vpos(vUv + vec2(uTexel.x, 0.0), Z(vUv + vec2(uTexel.x, 0.0)));
  vec3 pd = vpos(vUv - vec2(0.0, uTexel.y), Z(vUv - vec2(0.0, uTexel.y)));
  vec3 pu = vpos(vUv + vec2(0.0, uTexel.y), Z(vUv + vec2(0.0, uTexel.y)));
  vec3 dx = abs(pr.z - P.z) < abs(P.z - pl.z) ? pr - P : P - pl;
  vec3 dy = abs(pu.z - P.z) < abs(P.z - pd.z) ? pu - P : P - pd;
  vec3 cn = cross(dx, dy);
  if (dot(cn, cn) < 1e-12) { gl_FragColor = vec4(0.0); return; }
  vec3 Nn = normalize(cn);
  float rpx = min(uRadius * uProjScale / z, uMaxPx);
  if (rpx < 2.0) { gl_FragColor = vec4(0.0); return; }
  float a0 = rpIGN(gl_FragCoord.xy + uFrame * 5.588) * 6.2831853;
  float r0 = rpIGN(gl_FragCoord.xy * 1.37 + 11.0 + uFrame * 3.17);
  vec3 acc = vec3(0.0);
  for (int i = 0; i < N; i++) {
    float fi = float(i);
    float ang = a0 + fi * 2.3999632;
    float r = sqrt((fi + r0) / float(N)) * rpx + 1.0;
    vec2 uv = vUv + vec2(cos(ang), sin(ang)) * r * uTexel;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) continue;
    float zs = Z(uv);
    if (zs > 1e5) continue;
    // depth-reject senders more than ~0.3 m in front of / behind the receiver: a banner or a
    // pillar standing off a wall must not halo onto it
    if (uDepthRej > 0.0 && abs(zs - z) > uDepthRej) continue;
    vec3 D = vpos(uv, zs) - P;
    float l = length(D);
    if (l < 1e-2) continue;
    vec3 dn = D / l;
    float cr = dot(Nn, dn);
    if (cr <= 0.05) continue;
    // near-coplanar senders (cloth flat on a wall) carry no bounce onto the wall around them
    if (uDepthRej > 0.0) cr *= smoothstep(0.08, 0.3, cr);
    float fall = 1.0 - smoothstep(uRadius * 0.4, uRadius, l);
    vec3 c = texture(tColor, uv).rgb;
    if (any(isnan(c)) || any(isinf(c))) continue;
    c = min(c, vec3(64.0));
    // halve the sender's chroma: a red banner or a dyed awning must tint, not paint, the stone
    c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 0.5);
    acc += c * cr * fall;
  }
  gl_FragColor = vec4(acc * (2.0 / float(N)), 1.0);
}`;

export class SSIL {
  constructor() {
    this.blit = new Blitter();
    this.rt = makeRT(1, 1, { name: 'rp.ssil' });
    this.radius = 40;
    this.material = fsMaterial({ name: 'rp.ssil', fragmentShader: FS, uniforms: {
      tZ: { value: null }, tColor: { value: null },
      uTexel: { value: new THREE.Vector2() }, uTanHalf: { value: new THREE.Vector2() },
      uRadius: { value: 40 }, uDepthRej: { value: 12 }, uProjScale: { value: 1 }, uMaxPx: { value: 60 }, uFrame: { value: 0 },
    } });
  }
  get texture() { return this.rt.texture; }
  setSize(w, h) { this.rt.setSize(w, h); this.material.uniforms.uTexel.value.set(1 / w, 1 / h); this.h = h; }
  render(renderer, zTex, color, camera) {
    const U = this.material.uniforms;
    U.uDepthRej.value = this.depthReject ?? 12;
    U.tZ.value = zTex; U.tColor.value = color;
    const ty = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / (camera.zoom || 1);
    U.uTanHalf.value.set(ty * camera.aspect, ty);
    U.uProjScale.value = 0.5 * this.h / ty;
    U.uRadius.value = this.radius;
    U.uFrame.value = (U.uFrame.value + 1) % 256;
    this.blit.draw(renderer, this.material, this.rt);
  }
  dispose() { this.rt.dispose(); this.blit.dispose(); }
}
