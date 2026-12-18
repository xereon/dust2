// UI sounds, radio, and the shared orchestral instrument helpers (detuned saw ensembles with
// filter/amp envelopes, vibrato, breath noise, synthetic orchestral percussion, FDN hall glue).
// SIROCCO's own music (stingers, MVP theme, menu theme) is composed in sirocco.js.
import { white, pink, svf, biquad, mix, modal, softclip, dcblock, fadeOut, envAD, TAU, osc, sweepSine, scale, peak, copy, fdn, compress, wander } from './dsp.js';
import { clack, burst, tock, rattle, beep } from './mech.js';

const unit = (x) => { const p = peak(x); return p > 1e-9 ? scale(x, 1 / p) : x; };
const NOTES = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
export const hz = (name) => { const m = /^([A-G][#b]?)(-?\d)$/.exec(name); return 440 * Math.pow(2, (NOTES[m[1]] + (+m[2] + 1) * 12 - 69) / 12); };

/** Stereo mix bus with constant-power pan. */
export class Bus {
  constructor(s, dur) { this.s = s; this.L = new Float32Array(s.n(dur)); this.R = new Float32Array(s.n(dur)); }
  add(x, t, gain = 1, pan = 0) {
    const a = (pan + 1) * Math.PI / 4;
    mix(this.L, x, gain * Math.cos(a), this.s.n(t)); mix(this.R, x, gain * Math.sin(a), this.s.n(t));
  }
}

export function adsr(n, sr, a, d, sus, r, dur, fade = 0) {
  const e = new Float32Array(n);
  const nd = Math.round(dur * sr);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let v = t < a ? Math.pow(t / a, 1.6) : t < a + d ? 1 - (1 - sus) * ((t - a) / d) : sus;
    if (fade > 0 && t > a) v *= 1 - fade * Math.min(1, (t - a) / Math.max(0.01, dur - a));
    if (i > nd) v *= Math.exp(-(i - nd) / (r * sr) * 3);
    e[i] = v;
  }
  return e;
}
export function vibFreq(n, sr, f, cents, depth, rate, delay, s) {
  const fr = new Float32Array(n), ratio = Math.pow(2, cents / 1200), ph = s.rand(0, TAU);
  for (let i = 0; i < n; i++) { const t = i / sr; const d = depth * Math.min(1, Math.max(0, (t - delay) / 0.3)); fr[i] = f * ratio * (1 + d * Math.sin(TAU * rate * t + ph)); }
  return fr;
}

export function brass(bus, s, t, dur, f, vel = 0.8, pan = 0, bright = 1, fade = 0) {
  const sr = s.sr, n = s.n(dur + 0.45);
  const v = new Float32Array(n);
  for (const c of [-7, 0, 6.5]) mix(v, osc(n, sr, vibFreq(n, sr, f, c + s.rand(-1.5, 1.5), 0.0035, 5.2, 0.35, s), 'saw', s.rand(0, TAU)), 0.33);
  const br = white(n, s.r); svf(br, sr, 'bp', 1600, 1.4); mix(v, br, 0.008);
  const cut = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const tt = i / sr;
    const open = tt < 0.09 ? tt / 0.09 : Math.max(0.55, 1 - (tt - 0.09) * 1.5);
    cut[i] = (250 + (500 + 2600 * vel) * bright * open) * (i > s.n(dur) ? Math.exp(-(i - s.n(dur)) / (0.2 * sr)) : 1) + 150;
  }
  svf(v, sr, 'lp', cut, 1.1);
  svf(v, sr, 'lp', cut, 0.6);
  svf(v, sr, 'hp', f * 0.7, 0.6);
  const e = adsr(n, sr, 0.07 + 0.04 * (1 - vel), 0.25, 0.8, 0.35, dur, fade);
  for (let i = 0; i < n; i++) v[i] *= e[i];
  softclip(v, 1.4);
  bus.add(v, t, vel * 0.5, pan);
}

export function strings(bus, s, t, dur, f, vel = 0.6, pan = 0, attack = 0.35, fade = 0, voices = 6) {
  const sr = s.sr, n = s.n(dur + 0.8);
  const v = new Float32Array(n);
  for (let k = 0; k < voices; k++) mix(v, osc(n, sr, vibFreq(n, sr, f, s.rand(-14, 14), 0.003, s.rand(4.8, 6), 0.2, s), 'saw', s.rand(0, TAU)), 1 / voices);
  svf(v, sr, 'lp', 2600, 0.7); svf(v, sr, 'lp', 3000, 0.6); svf(v, sr, 'hp', 180, 0.7);
  svf(v, sr, 'peak', 1200, 1.2);
  const e = adsr(n, sr, attack, 0.3, 0.85, 0.8, dur, fade);
  for (let i = 0; i < n; i++) v[i] *= e[i];
  bus.add(v, t, vel * 0.45, pan);
}

export function choir(bus, s, t, dur, f, vel = 0.5, pan = 0, fade = 0) {
  const sr = s.sr, n = s.n(dur + 1.0);
  const src = new Float32Array(n);
  for (let k = 0; k < 4; k++) mix(src, osc(n, sr, vibFreq(n, sr, f, s.rand(-10, 10), 0.004, s.rand(4.5, 5.5), 0.3, s), 'saw', s.rand(0, TAU)), 0.25);
  const v = new Float32Array(n);
  for (const [F, g, q] of [[750, 1, 5], [1150, 0.55, 7], [2600, 0.22, 9], [3300, 0.1, 9]]) mix(v, svf(copy(src), sr, 'bp', F, q), g);
  const e = adsr(n, sr, 0.5, 0.4, 0.9, 0.9, dur, fade);
  for (let i = 0; i < n; i++) v[i] *= e[i];
  bus.add(unit(v), t, vel * 0.35, pan);
}

export function taiko(bus, s, t, vel = 1, pan = 0, pitch = 1) {
  const sr = s.sr, n = s.n(0.9);
  const v = sweepSine(n, sr, 135 * pitch, 56 * pitch, 0.035);
  envAD(v, sr, 0.001, 0.22);
  const nz = pink(n, s.r); envAD(nz, sr, 0.0005, 0.06); svf(nz, sr, 'lp', 700, 0.7); mix(v, unit(nz), 0.5);
  const sl = white(s.n(0.03), s.r); envAD(sl, sr, 0.0002, 0.006); svf(sl, sr, 'bp', 1100, 0.8); mix(v, unit(sl), 0.25);
  softclip(unit(v), 1.6);
  bus.add(v, t, vel * 0.9, pan);
}
export function timpani(bus, s, t, f, vel = 0.8, pan = 0) {
  const sr = s.sr, n = s.n(2.2);
  const v = new Float32Array(n);
  modal(v, sr, 0, [[f, 1, 0.7], [f * 1.505, 0.55, 0.5], [f * 1.985, 0.35, 0.4], [f * 2.44, 0.2, 0.3], [f * 2.9, 0.1, 0.2]], 1, 0.002);
  const m = pink(s.n(0.1), s.r); envAD(m, sr, 0.0005, 0.015); svf(m, sr, 'lp', 1500, 0.7); mix(v, unit(m), 0.4);
  bus.add(unit(v), t, vel * 0.7, pan);
}
export function crash(bus, s, t, vel = 0.7, swell = 0) {
  const sr = s.sr, n = s.n(4.2 + swell);
  for (const pan of [-0.5, 0.5]) {
    const v = white(n, s.r);
    const ns = s.n(swell);
    for (let i = 0; i < n; i++) {
      const tt = (i - ns) / sr;
      v[i] *= tt < 0 ? Math.pow(1 + tt / Math.max(0.01, swell), 3) * 0.6 : Math.exp(-tt / 0.9) * Math.min(1, tt / 0.002 + 0.2) * Math.min(1, (n - i) / (0.5 * sr));
    }
    svf(v, sr, 'hp', 3200, 0.7);
    const r = copy(v); svf(r, sr, 'bp', 5200, 4); mix(v, r, 0.6);
    svf(v, sr, 'lp', 12000, 0.7);
    bus.add(v, t - swell, vel * 0.18, pan);
  }
}
export function boom(bus, s, t, vel = 1, f0 = 73.42) {
  const sr = s.sr, n = s.n(1.4);
  const v = sweepSine(n, sr, f0, f0 * 0.4, 0.15); // default starts on D2: the sub sits in the key
  envAD(v, sr, 0.003, 0.35);
  const nz = brown(n, s); envAD(nz, sr, 0.002, 0.1); svf(nz, sr, 'lp', 250, 0.7); mix(v, unit(nz), 0.4);
  bus.add(unit(v), t, vel * 0.8, 0);
}
function brown(n, s) { const o = pink(n, s.r); svf(o, s.sr, 'lp', 300, 0.7); return o; }
export function spiccato(bus, s, t, f, vel = 0.5, pan = 0, len = 0.12) {
  const sr = s.sr, n = s.n(len + 0.2);
  const v = new Float32Array(n);
  for (let k = 0; k < 3; k++) mix(v, osc(n, sr, f * Math.pow(2, s.rand(-10, 10) / 1200), 'saw', s.rand(0, TAU)), 0.33);
  svf(v, sr, 'lp', { f0: 2400, f1: 700, tau: 0.05 }, 0.9);
  const e = adsr(n, sr, 0.008, 0.06, 0.4, 0.08, len);
  for (let i = 0; i < n; i++) v[i] *= e[i];
  bus.add(v, t, vel * 0.5, pan);
}
export function riser(bus, s, t, dur, vel = 0.4) {
  const sr = s.sr, n = s.n(dur);
  for (const pan of [-0.6, 0.6]) {
    const v = pink(n, s.r);
    for (let i = 0; i < n; i++) v[i] *= Math.pow(i / n, 2.2);
    svf(v, sr, 'bp', (tt) => 300 * Math.pow(25, tt / dur), 1.4);
    bus.add(unit(v), t, vel * 0.25, pan);
  }
}

/** Glue: hall reverb, gentle bus compression, peak normalise. */
export function master(bus, s, { wet = 0.32, t60 = 2.6 } = {}) {
  const sr = s.sr;
  const mono = new Float32Array(bus.L.length);
  for (let i = 0; i < mono.length; i++) mono[i] = (bus.L[i] + bus.R[i]) * 0.5;
  const [rl, rr] = fdn(mono, sr, { t60, damp: 4500, size: 1.4, predelay: 0.025, len: mono.length / sr });
  const g = wet / Math.max(1e-9, peak(rl) + peak(rr)) * 2 * 0.5;
  for (let i = 0; i < mono.length; i++) { bus.L[i] += rl[i] * g; bus.R[i] += rr[i] * g; }
  for (const c of [bus.L, bus.R]) { dcblock(c, sr, 25); biquad(c, sr, 'highshelf', 6000, 0.7, -5); }
  // linked stereo compression
  const lk = new Float32Array(mono.length);
  for (let i = 0; i < lk.length; i++) lk[i] = Math.max(Math.abs(bus.L[i]), Math.abs(bus.R[i]));
  const p = peak(lk) || 1;
  for (const c of [bus.L, bus.R]) { scale(c, 1 / p); compress(c, sr, -10, 2, 0.015, 0.3, 0.003); }
  for (const c of [bus.L, bus.R]) fadeOut(c, sr, 1.0);
  return [bus.L, bus.R];
}

// ---- radio / UI ------------------------------------------------------------------------------
function radioEQ(x, sr) { svf(x, sr, 'hp', 350, 0.7); svf(x, sr, 'lp', 3400, 0.7); svf(x, sr, 'peak', 1800, 1); softclip(x, 2.5); return x; }
export function radioGo(s) {
  const sr = s.sr, n = s.n(1.0);
  const o = new Float32Array(n);
  tock(o, s, 0, { amp: 0.5, f: 1200, dec: 0.006 }); // PTT click
  // static burst with crackle gating
  const st = white(n, s.r), g = wander(n, sr, 60, s.r);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const env = t < 0.28 ? Math.min(1, t / 0.01) : t < 0.62 ? 0.18 : t < 0.8 ? 0.9 * Math.exp(-(t - 0.62) / 0.06) : 0;
    st[i] *= env * (0.6 + 0.4 * Math.abs(g[i]));
  }
  mix(o, st, 0.5);
  // three rising radio blips over a quiet carrier
  for (const [t, f] of [[0.3, 1047], [0.42, 1319], [0.54, 1568]]) {
    const b = new Float32Array(s.n(0.1));
    beep(b, s, 0, 0.075, { amp: 1, f, harm: 0.6, buzz: 0.2 });
    mix(o, b, 0.55, s.n(t));
  }
  radioEQ(o, sr);
  tock(o, s, 0.8, { amp: 0.4, f: 1000, dec: 0.006 });
  dcblock(o, sr, 60); fadeOut(o, sr, 0.02);
  return [unit(o)];
}
export function uiClick(s, soft = false) {
  const o = new Float32Array(s.n(0.06));
  burst(o, s, 0, { dur: 0.0015, amp: 1, bp: soft ? 5200 : 3200, q: 1.2, decay: 0.0005 });
  if (!soft) tock(o, s, 0, { amp: 0.4, f: 900, dec: 0.004 });
  dcblock(o, s.sr, 100); fadeOut(o, s.sr, 0.01);
  return [unit(o)];
}
export function uiBuy(s) {
  const o = new Float32Array(s.n(0.55));
  clack(o, s, 0, { amp: 0.6, f: 2400, ring: 0.015, body: 0.6 });
  rattle(o, s, 0.02, 0.15, { amp: 0.2, count: 6, f: 3200 });
  clack(o, s, 0.12, { amp: 0.45, f: 2800, ring: 0.012, body: 0.4 });
  for (const [t, f] of [[0.03, 1760], [0.11, 2637]]) modal(o, s.sr, s.n(t), [[f, 0.12, 0.12], [f * 2.01, 0.04, 0.06]], 1);
  dcblock(o, s.sr, 60); fadeOut(o, s.sr, 0.02);
  return [unit(o)];
}
export function uiDeny(s) {
  const sr = s.sr, o = new Float32Array(s.n(0.35));
  for (const t of [0, 0.13]) {
    const n = s.n(0.1), v = osc(n, sr, 185, 'square'); mix(v, osc(n, sr, 188, 'saw'), 0.5);
    svf(v, sr, 'lp', 1400, 0.8); envAD(v, sr, 0.003, 0.06);
    mix(o, v, 0.5, s.n(t));
  }
  dcblock(o, sr, 60); fadeOut(o, sr, 0.02);
  return [unit(o)];
}

/** Teammate radio message: PTT click, a breath of static, short chirp, release click. */
export function radioChirp(s) {
  const sr = s.sr, n = s.n(0.42);
  const o = new Float32Array(n);
  tock(o, s, 0, { amp: 0.5, f: 1200, dec: 0.006 });
  const st = white(n, s.r);
  for (let i = 0; i < n; i++) { const t = i / sr; st[i] *= t < 0.3 ? 0.25 * Math.min(1, t / 0.01) : 0; }
  mix(o, st, 1);
  const b = new Float32Array(s.n(0.08));
  beep(b, s, 0, 0.05, { amp: 1, f: s.pick([1319, 1480, 1175]), harm: 0.5, buzz: 0.2 });
  mix(o, b, 0.5, s.n(0.03));
  tock(o, s, 0.31, { amp: 0.45, f: 1000, dec: 0.005 });
  radioEQ(o, sr);
  dcblock(o, sr, 60); fadeOut(o, sr, 0.02);
  return [unit(o)];
}
