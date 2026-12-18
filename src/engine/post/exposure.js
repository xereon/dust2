// Eye adaptation (auto-exposure), fully on the GPU (no readback):
//   HDR frame -> 64x32 centre-weighted log2 luminance -> 16x8 -> 4x2 -> 1x1 weighted mean
//   -> adapt (1x1 ping-pong): exponential approach, faster opening up than closing down.
// The result texture holds R = adapted log2 luminance, G = exposure multiplier (already
// clamped, partial adaptation). Consumers multiply their exposure by G; the exposure cvar
// stays the artist bias on top.
import * as THREE from 'three';
import { fsMaterial, makeRT, Blitter } from './common.js';

const LOG_FS = /* glsl */`
uniform sampler2D tSrc;
uniform vec2 uSrcTexel;
varying vec2 vUv;
void main() {
  float s = 0.0;
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
    vec3 c = texture(tSrc, vUv + (vec2(i, j) - 0.5) * uSrcTexel * 4.0).rgb;
    if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0);
    s += log2(max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-4));
  }
  s *= 0.25;
  // centre-weighted metering: the middle of the screen counts ~4x the corners
  // strongly centre-weighted: what you look at (a bright doorway, a dark interior) drives it
  vec2 d = (vUv - 0.5) * vec2(1.4, 1.9);
  float w = mix(0.06, 1.0, exp(-dot(d, d) * 6.0));
  gl_FragColor = vec4(s * w, w, 0.0, 1.0);
}`;

const REDUCE_FS = /* glsl */`
uniform sampler2D tSrc;
uniform vec2 uSrcTexel;
uniform vec2 uN; // taps per axis
varying vec2 vUv;
void main() {
  vec2 acc = vec2(0.0);
  vec2 o = vUv - (uN - 1.0) * 0.5 * uSrcTexel;
  for (int j = 0; j < 8; j++) {
    if (float(j) >= uN.y) break;
    for (int i = 0; i < 16; i++) {
      if (float(i) >= uN.x) break;
      acc += texture(tSrc, o + vec2(i, j) * uSrcTexel).rg;
    }
  }
  gl_FragColor = vec4(acc, 0.0, 1.0);
}`;

const ADAPT_FS = /* glsl */`
uniform sampler2D tMean, tPrev;
uniform float uDt, uSnap, uUp, uDown, uRef, uStrength, uMin, uMax, uDamp;
varying vec2 vUv;
void main() {
  vec2 m = texture(tMean, vec2(0.5)).rg;
  float target = m.y > 0.0 ? m.x / m.y : uRef;
  target = clamp(target, -10.0, 14.0);
  vec4 pv = texture(tPrev, vec2(0.5));
  float prev = pv.r, vel = pv.b;
  if (isnan(prev) || isinf(prev)) prev = target;
  if (isnan(vel) || isinf(vel)) vel = 0.0;
  // darker target -> pupil opens (slower, like the eye); brighter -> closes (faster).
  // Damped spring (damping ratio uDamp < 1): the eye briefly overshoots, then settles.
  float w = (target < prev ? uUp : uDown) * 1.6;
  float a;
  if (uSnap > 0.5) { a = target; vel = 0.0; }
  else {
    float h = uDt;
    vel += (w * w * (target - prev) - 2.0 * uDamp * w * vel) * h;
    a = prev + vel * h;
  }
  // dead zone of +-0.75 EV around the reference: ordinary sun/shade mixes outdoors keep the
  // graded exposure; real interiors and dark alleys open up
  float dEV = uRef - a;
  dEV = sign(dEV) * max(abs(dEV) - 0.75, 0.0);
  float mul = exp2(clamp(dEV * uStrength, log2(uMin), log2(uMax)));
  gl_FragColor = vec4(a, mul, vel, 1.0);
}`;

export class EyeAdaptation {
  constructor() {
    this.blit = new Blitter();
    const o = { type: THREE.FloatType, filter: THREE.NearestFilter };
    this.logRT = makeRT(64, 32, { ...o, name: 'rp.ae.log' });
    this.r1 = makeRT(16, 8, { ...o, name: 'rp.ae.r1' });
    this.r2 = makeRT(4, 2, { ...o, name: 'rp.ae.r2' });
    this.r3 = makeRT(1, 1, { ...o, name: 'rp.ae.r3' });
    this.adapt = [makeRT(1, 1, { ...o, name: 'rp.ae.a0' }), makeRT(1, 1, { ...o, name: 'rp.ae.a1' })];
    this.cur = 0;
    this.snap = true;
    this.logMat = fsMaterial({ name: 'rp.ae.log', fragmentShader: LOG_FS, uniforms: {
      tSrc: { value: null }, uSrcTexel: { value: new THREE.Vector2() },
    } });
    this.redMat = fsMaterial({ name: 'rp.ae.reduce', fragmentShader: REDUCE_FS, uniforms: {
      tSrc: { value: null }, uSrcTexel: { value: new THREE.Vector2() }, uN: { value: new THREE.Vector2() },
    } });
    this.adaptMat = fsMaterial({ name: 'rp.ae.adapt', fragmentShader: ADAPT_FS, uniforms: {
      tMean: { value: this.r3.texture }, tPrev: { value: null },
      uDt: { value: 0 }, uSnap: { value: 1 }, uUp: { value: 1.2 }, uDown: { value: 3 },
      uRef: { value: 0 }, uStrength: { value: 0.65 }, uMin: { value: 0.5 }, uMax: { value: 2.5 }, uDamp: { value: 0.55 },
    } });
    // consumers bind this uniform object; its value flips between the two adapt targets
    this.uniform = { value: this.adapt[0].texture };
  }

  get params() { return this.adaptMat.uniforms; }

  render(renderer, src, srcW, srcH, dt) {
    const L = this.logMat.uniforms;
    L.tSrc.value = src; L.uSrcTexel.value.set(1 / srcW, 1 / srcH);
    this.blit.draw(renderer, this.logMat, this.logRT);
    const R = this.redMat.uniforms;
    const red = (from, to, nx, ny) => {
      R.tSrc.value = from.texture; R.uSrcTexel.value.set(1 / from.width, 1 / from.height); R.uN.value.set(nx, ny);
      this.blit.draw(renderer, this.redMat, to);
    };
    red(this.logRT, this.r1, 4, 4);
    red(this.r1, this.r2, 4, 4);
    red(this.r2, this.r3, 4, 2);
    const A = this.adaptMat.uniforms;
    A.tPrev.value = this.adapt[this.cur].texture;
    A.uDt.value = Math.min(dt, 0.1);
    A.uSnap.value = this.snap ? 1 : 0;
    this.cur ^= 1;
    this.blit.draw(renderer, this.adaptMat, this.adapt[this.cur]);
    this.uniform.value = this.adapt[this.cur].texture;
    this.snap = false;
  }

  dispose() { for (const rt of [this.logRT, this.r1, this.r2, this.r3, ...this.adapt]) rt.dispose(); this.blit.dispose(); }
}
