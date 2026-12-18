// Temporal anti-aliasing + camera motion blur.
//
//   * Halton(2,3) sub-pixel projection jitter (applied by the pipeline to the world camera only;
//     the viewmodel is drawn after the resolve with its own unjittered camera, so it never smears).
//   * Velocity: camera reprojection of the (3x3-closest) depth, i.e. static geometry is exact and
//     skinned / moving objects fall back to the camera vector; neighbourhood clipping keeps them
//     from ghosting.
//   * History: Catmull-Rom (5-tap) fetch, variance clip in YCoCg, Karis luma weights so a hot
//     specular texel can't flicker, feedback opened up with velocity + disocclusion.
//   * Output pass (does not feed back into history): CAS-style clamped sharpen, or, when the
//     camera turns, a reprojection-based motion blur along the per-pixel camera velocity.
// Works in linear HDR (before bloom / tonemap).
import * as THREE from 'three';
import { fsMaterial, makeRT, Blitter, DEPTH_GLSL, NOISE_GLSL } from './common.js';

// Shared reprojection: linear depth -> world -> previous frame clip.
export const REPROJ_GLSL = DEPTH_GLSL + /* glsl */`
uniform mat4 uCamWorld, uPrevVP;
uniform vec2 uTanHalf;
vec2 rpReproject(vec2 uv, float d) {
  vec4 wp;
  if (d >= 1.0) {
    // sky: direction only (rotation-only reprojection)
    vec3 vd = vec3((uv * 2.0 - 1.0) * uTanHalf, -1.0);
    wp = vec4((uCamWorld * vec4(vd, 0.0)).xyz, 0.0);
  } else {
    float z = rpLinearDepth(d);
    vec3 vp = vec3((uv * 2.0 - 1.0) * uTanHalf * z, -z);
    wp = vec4((uCamWorld * vec4(vp, 1.0)).xyz, 1.0);
  }
  vec4 pc = uPrevVP * wp;
  if (pc.w <= 1e-5) return vec2(-1.0);
  return pc.xy / pc.w * 0.5 + 0.5;
}
// same, plus the point's view depth in the previous frame (z)
vec3 rpReprojectZ(vec2 uv, float d) {
  float z = rpLinearDepth(d);
  vec3 vp = vec3((uv * 2.0 - 1.0) * uTanHalf * z, -z);
  vec4 pc = uPrevVP * vec4((uCamWorld * vec4(vp, 1.0)).xyz, 1.0);
  if (pc.w <= 1e-5) return vec3(-1.0, -1.0, 0.0);
  return vec3(pc.xy / pc.w * 0.5 + 0.5, pc.w);
}
`;

const RESOLVE_FS = REPROJ_GLSL + /* glsl */`
uniform sampler2D tCur, tHist, tDepth, tVel;
uniform vec2 uTexel;
uniform float uFeedback, uReset, uVelOn;
varying vec2 vUv;

vec3 toY(vec3 c) { return vec3(0.25 * c.r + 0.5 * c.g + 0.25 * c.b, 0.5 * c.r - 0.5 * c.b, -0.25 * c.r + 0.5 * c.g - 0.25 * c.b); }
vec3 fromY(vec3 c) { return vec3(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// reversible tonemap so HDR outliers don't dominate the blend or the clip box
vec3 tm(vec3 c) { return c / (1.0 + lum(c)); }
vec3 itm(vec3 c) { return c / max(1.0 - lum(c), 1e-3); }
vec3 safe(vec3 c) { return (any(isnan(c)) || any(isinf(c))) ? vec3(0.0) : max(c, vec3(0.0)); }

vec3 histCR(vec2 uv) {
  // 5-tap Catmull-Rom (Jimenez): sharp history without the bilinear blur that builds up
  vec2 res = 1.0 / uTexel;
  vec2 sp = uv * res, tp = floor(sp - 0.5) + 0.5;
  vec2 f = sp - tp, f2 = f * f, f3 = f2 * f;
  vec2 w0 = f2 - 0.5 * (f3 + f), w1 = 1.5 * f3 - 2.5 * f2 + 1.0;
  vec2 w3 = 0.5 * (f3 - f2), w2 = 1.0 - w0 - w1 - w3;
  vec2 w12 = w1 + w2;
  vec2 tc0 = (tp - 1.0) * uTexel, tc3 = (tp + 2.0) * uTexel, tc12 = (tp + w2 / w12) * uTexel;
  vec3 r = texture(tHist, vec2(tc12.x, tc0.y)).rgb * (w12.x * w0.y)
         + texture(tHist, vec2(tc0.x, tc12.y)).rgb * (w0.x * w12.y)
         + texture(tHist, vec2(tc12.x, tc12.y)).rgb * (w12.x * w12.y)
         + texture(tHist, vec2(tc3.x, tc12.y)).rgb * (w3.x * w12.y)
         + texture(tHist, vec2(tc12.x, tc3.y)).rgb * (w12.x * w3.y);
  float ws = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  return max(r / ws, vec3(0.0));
}

void main() {
  // closest depth in the 3x3 neighbourhood so silhouettes carry the foreground velocity
  float dc = texture(tDepth, vUv).r;
  vec2 best = vUv; float bd = dc;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    if (i == 0 && j == 0) continue;
    vec2 q = vUv + vec2(i, j) * uTexel;
    float dq = texture(tDepth, q).r;
    if (dq < bd) { bd = dq; best = q; }
  }
  vec2 prev;
  float zExp = -1.0;   // expected view depth of this surface in the previous frame (<0: unknown)
  if (bd >= 1.0) prev = vUv + (rpReproject(best, bd) - best);
  else { vec3 r = rpReprojectZ(best, bd); prev = vUv + (r.xy - best); zExp = r.z; }
  // per-object motion (characters incl. skinning, grenades): overrides the camera reprojection
  if (uVelOn > 0.5) { vec4 ov = texture(tVel, best); if (ov.a > 0.5) { prev = vUv + ov.xy; zExp = ov.z; } }

  // neighbourhood moments (tonemapped YCoCg)
  vec3 cur = vec3(0.0), m1 = vec3(0.0), m2 = vec3(0.0), mn = vec3(1e9), mx = vec3(-1e9);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec3 s = toY(tm(safe(texture(tCur, vUv + vec2(i, j) * uTexel).rgb)));
    if (i == 0 && j == 0) cur = s;
    m1 += s; m2 += s * s; mn = min(mn, s); mx = max(mx, s);
  }
  m1 /= 9.0;
  vec3 sig = sqrt(max(m2 / 9.0 - m1 * m1, 0.0));

  bool off = prev.x < 0.0 || prev.y < 0.0 || prev.x > 1.0 || prev.y > 1.0;
  float zOut = dc >= 1.0 ? 6.0e4 : min(rpLinearDepth(dc), 6.0e4);   // history alpha: view depth
  if (uReset > 0.5 || off) { gl_FragColor = vec4(itm(fromY(cur)), zOut); return; }

  // disocclusion: the history texel must have seen this same surface (view depth within ~1.5%);
  // otherwise it is whatever used to stand here (a bot that walked away) -> drop it
  // (tested against both this pixel's own surface and the closest-depth one, so static
  //  silhouettes, where the two differ, keep their anti-aliasing)
  float zExpC = -1.0;
  if (dc < 1.0) zExpC = best == vUv ? zExp : rpReprojectZ(vUv, dc).z;
  if (uVelOn > 0.5) { vec4 ovc = texture(tVel, vUv); if (ovc.a > 0.5) zExpC = ovc.z; }
  float zHist = texelFetch(tHist, ivec2(prev / uTexel), 0).a;
  bool farB = zExp <= 0.0 || abs(zHist - zExp) > zExp * 0.015 + 1.5;
  bool farC = zExpC <= 0.0 || abs(zHist - zExpC) > zExpC * 0.015 + 1.5;
  bool disocc = (zExp > 0.0 || zExpC > 0.0) && zHist < 5.9e4 && farB && farC;
  if (disocc) { gl_FragColor = vec4(itm(fromY(cur)), zOut); return; }

  vec3 h = toY(tm(safe(histCR(prev))));
  // clip box: tight under motion; wide when (nearly) static so sub-pixel features that only
  // some jitter positions hit (wires, fences, foliage) can accumulate instead of being clipped
  float velPx = length((prev - vUv) / uTexel);
  float still = 1.0 - smoothstep(0.05, 0.6, velPx);
  float gamma = mix(1.0, 4.0, still);
  vec3 lo = m1 - sig * gamma, hi = m1 + sig * gamma;
  lo = mix(max(mn, lo), lo - 0.02, still); hi = mix(min(mx, hi), hi + 0.02, still);
  // clip toward the box centre (not a per-channel clamp: avoids hue shifts)
  vec3 c = 0.5 * (hi + lo), e = 0.5 * (hi - lo) + 1e-5;
  vec3 v = h - c, a = abs(v / e);
  float ma = max(a.x, max(a.y, a.z));
  vec3 hc = ma > 1.0 ? c + v / ma : h;

  // feedback: more current frame under motion (less blur) and where history got clipped hard
  float fb = mix(uFeedback, 0.6, smoothstep(0.5, 24.0, velPx));
  float clipAmt = clamp(length(h - hc) * 6.0, 0.0, 1.0);
  fb -= clipAmt * 0.1;
  // Karis luminance weights
  float wc = (1.0 - fb) / (1.0 + cur.x), wh = fb / (1.0 + hc.x);
  vec3 o = (cur * wc + hc * wh) / (wc + wh);
  gl_FragColor = vec4(itm(fromY(o)), zOut);
}`;

const OUT_FS = REPROJ_GLSL + NOISE_GLSL + /* glsl */`
uniform sampler2D tSrc, tDepth;
uniform vec2 uTexel;
uniform float uSharpen, uBlur, uMaxBlur, uFrame;
varying vec2 vUv;
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
void main() {
  vec3 c = texture(tSrc, vUv).rgb;
  if (uBlur > 0.0) {
    float d = texture(tDepth, vUv).r;
    vec2 v = vUv - rpReproject(vUv, d);               // uv motion over one frame
    vec2 vp = v / uTexel * uBlur;
    float l = length(vp);
    if (l > 0.75 && l < 1e4) {
      vp *= min(l, uMaxBlur) / l;
      vec2 dv = vp * uTexel;
      float j = rpIGN(gl_FragCoord.xy + uFrame * 5.588) - 0.5;
      vec3 acc = c; float w = 1.0;
      for (int i = 0; i < 8; i++) {
        float t = (float(i) + 0.5 + j) / 8.0 - 0.5;
        vec2 uv = clamp(vUv + dv * t, uTexel * 0.5, 1.0 - uTexel * 0.5);
        vec3 s = texture(tSrc, uv).rgb;
        // keep sky/bright samples from bleeding as hot streaks
        float sw = 1.0 / (1.0 + lum(s) * 0.05);
        acc += s * sw; w += sw;
      }
      gl_FragColor = vec4(acc / w, 1.0);
      return;
    }
  }
  if (uSharpen > 0.0) {
    vec3 n = texture(tSrc, vUv + vec2(0.0, uTexel.y)).rgb, s = texture(tSrc, vUv - vec2(0.0, uTexel.y)).rgb;
    vec3 e = texture(tSrc, vUv + vec2(uTexel.x, 0.0)).rgb, w = texture(tSrc, vUv - vec2(uTexel.x, 0.0)).rgb;
    vec3 mn = min(c, min(min(n, s), min(e, w))), mx = max(c, max(max(n, s), max(e, w)));
    // contrast-adaptive: sharpen less where local contrast is already high
    vec3 amp = clamp(min(mn, 2.0 - mx) / max(mx, 1e-4), 0.0, 1.0);
    vec3 k = sqrt(amp) * uSharpen;
    vec3 sh = c + k * (4.0 * c - n - s - e - w) * 0.25;
    c = clamp(sh, mn, mx);
  }
  gl_FragColor = vec4(c, 1.0);
}`;

function reprojUniforms() {
  return {
    uNearFar: { value: new THREE.Vector2(1, 12000) },
    uCamWorld: { value: new THREE.Matrix4() },
    uPrevVP: { value: new THREE.Matrix4() },
    uTanHalf: { value: new THREE.Vector2(1, 1) },
  };
}

const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

export class TAA {
  constructor() {
    this.blit = new Blitter();
    this.hist = [makeRT(1, 1, { name: 'rp.taaA' }), makeRT(1, 1, { name: 'rp.taaB' })];
    this.cur = 0;
    this.valid = false;
    this.jitter = new THREE.Vector2();
    this.seq = [];
    for (let i = 1; i <= 16; i++) this.seq.push([halton(i, 2) - 0.5, halton(i, 3) - 0.5]);
    this.n = 0;
    // shared reprojection state (also read by volumetrics + motion blur)
    this.reproj = reprojUniforms();
    this.resolve = fsMaterial({ name: 'rp.taa.resolve', fragmentShader: RESOLVE_FS, uniforms: {
      ...this.reproj,
      tCur: { value: null }, tHist: { value: null }, tDepth: { value: null }, tVel: { value: null }, uVelOn: { value: 0 },
      uTexel: { value: new THREE.Vector2() }, uFeedback: { value: 0.9 }, uReset: { value: 1 },
    } });
    this.out = fsMaterial({ name: 'rp.taa.out', fragmentShader: OUT_FS, uniforms: {
      ...this.reproj,
      tSrc: { value: null }, tDepth: { value: null },
      uTexel: { value: new THREE.Vector2() }, uSharpen: { value: 0.25 }, uBlur: { value: 0 }, uMaxBlur: { value: 24 }, uFrame: { value: 0 },
    } });
    this.w = this.h = 1;
  }

  get texture() { return this.hist[this.cur].texture; }

  setSize(w, h) {
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    for (const rt of this.hist) rt.setSize(w, h);
    this.resolve.uniforms.uTexel.value.set(1 / w, 1 / h);
    this.out.uniforms.uTexel.value.set(1 / w, 1 / h);
    this.valid = false;
  }

  /** Next sub-pixel jitter in pixels ([-0.5, 0.5]). */
  nextJitter() {
    const s = this.seq[this.n++ % this.seq.length];
    return this.jitter.set(s[0], s[1]);
  }

  render(renderer, src, depth) {
    const R = this.resolve.uniforms;
    R.tCur.value = src;
    R.tDepth.value = depth;
    R.tHist.value = this.hist[this.cur].texture;
    R.uReset.value = this.valid ? 0 : 1;
    this.cur ^= 1;
    this.blit.draw(renderer, this.resolve, this.hist[this.cur]);
    this.valid = true;
  }

  output(renderer, src, depth, target) {
    const O = this.out.uniforms;
    O.tSrc.value = src;
    O.tDepth.value = depth;
    O.uFrame.value = (O.uFrame.value + 1) % 64;
    this.blit.draw(renderer, this.out, target);
  }

  dispose() { for (const rt of this.hist) rt.dispose(); this.blit.dispose(); }
}
