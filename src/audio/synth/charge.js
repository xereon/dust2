// The breach charge (internal key c4): SIROCCO's own sound set. No keypad, no beeps.
//   charge_plant     strap-on sequence: magnetic clamp, two ratchet-strap pulls, an arming
//                    collar twisted through four detents, the primer plunger latching
//   charge_arm       capacitor charge-up whine -> relay clack -> felt sub "thoom"
//   charge_pulse     the fuse's heartbeat: escapement tick + low thrum + faint glass-like
//                    partials; variant 0 = "lub" (accent), 1 = "dub" (softer, lower)
//   charge_pulse_hot last-10-seconds pulse: sharper tick + a short rising "zing"
//   charge_final     the last second: an inhaling noise swell with a rising whine and a sub
//                    drop that stops dead (the blast follows)
//   charge_disarm    disarm loop: probe scanner warble, screw-thread rasps, connector pops
//   charge_disarmed  capacitor bleeding off (falling whine + crackle), clamp released
import { white, pink, svf, mix, modal, softclip, dcblock, fadeOut, envAD, TAU, sweepSine, wander, scale, peak, copy } from './dsp.js';
import { clack, scrape, cloth, rattle, burst, thud, tock, spring } from './mech.js';
import { loopify } from './explosives.js';

const unit = (x) => { const p = peak(x); return p > 1e-9 ? scale(x, 1 / p) : x; };
const fin = (o, s, hp = 30, fo = 0.02) => { dcblock(o, s.sr, hp); fadeOut(o, s.sr, fo); return [o]; };

/** Ratchet-strap pull: clicks accelerating then slowing, pitch rising with tension. */
function ratchet(o, s, t, n = 8, f0 = 2100) {
  let tt = t;
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    clack(o, s, tt, { amp: 0.32 + 0.12 * Math.sin(Math.PI * u), f: f0 * (1 + 0.25 * u) * s.jit(1, 0.03), ring: 0.006, body: 0.25, bodyF: 700 });
    tt += 0.05 + 0.03 * Math.abs(u - 0.4) + s.rand(-0.006, 0.006);
  }
  scrape(o, s, t, tt - t, { amp: 0.12, f0: 900, f1: 1500, rough: 0.9, hp: 400 }); // strap webbing through the buckle
  return tt;
}

export function plant(s) {
  const sr = s.sr, o = new Float32Array(s.n(3.3));
  cloth(o, s, 0, 0.35, { amp: 0.2, f: 1800, rate: 30 });
  // magnetic clamp onto the door / wall: a heavy, damped chunk
  thud(o, s, 0.28, { amp: 0.9, f0: 190, f1: 85, dec: 0.03, noise: 0.5, lp: 900 });
  clack(o, s, 0.28, { amp: 0.55, f: 620, ring: 0.035, body: 0.8, bodyF: 340, modes: [1, 1.38, 2.21, 2.93, 3.8] });
  // two strap pulls
  ratchet(o, s, 0.62, 7, 2000);
  ratchet(o, s, 1.18, 6, 2300);
  // arming collar: four detents with a grinding twist under them
  scrape(o, s, 1.72, 0.42, { amp: 0.1, f0: 1800, f1: 2600, rough: 0.8, hp: 900 });
  for (let i = 0; i < 4; i++) clack(o, s, 1.76 + i * 0.1 + s.rand(-0.008, 0.008), { amp: 0.42, f: 2600 + i * 90, ring: 0.01, body: 0.35, bodyF: 900 });
  // primer plunger: spring compress then latch
  spring(o, s, 2.38, { amp: 0.18, f: 1400, dur: 0.12 });
  clack(o, s, 2.5, { amp: 0.7, f: 1900, ring: 0.02, body: 0.7, bodyF: 520 });
  cloth(o, s, 2.75, 0.3, { amp: 0.14, f: 1600, rate: 25 });
  return fin(o, s, 40);
}

export function arm(s) {
  const sr = s.sr, n = s.n(1.5), o = new Float32Array(n);
  // capacitor charge whine: exponential approach to ~2.6 kHz, gritty 47 Hz ripple on it
  const L = s.n(0.78), w = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < L; i++) {
    const t = i / sr, u = i / L;
    const f = 260 + 2350 * (1 - Math.exp(-t / 0.22));
    ph += TAU * f / sr;
    const rip = 1 + 0.35 * Math.sin(TAU * 47 * t);
    w[i] = (Math.sin(ph) + 0.28 * Math.sin(3 * ph) + 0.1 * Math.sin(5 * ph)) * Math.pow(u, 0.6) * rip * (u > 0.96 ? (1 - u) / 0.04 : 1);
  }
  svf(w, sr, 'hp', 200, 0.7);
  mix(o, w, 0.32);
  const hs = white(L, s.r); svf(hs, sr, 'bp', 5200, 1.2); envAD(hs, sr, 0.4, 0.3); mix(o, unit(hs), 0.04);
  // relay clack + sub thoom
  const T = 0.8;
  clack(o, s, T, { amp: 0.85, f: 2300, ring: 0.012, body: 0.9, bodyF: 600 });
  const sub = sweepSine(s.n(0.6), sr, 95, 52, 0.06); envAD(sub, sr, 0.003, 0.16); mix(o, sub, 0.75, s.n(T));
  // settle: a short metallic ring of the casing
  modal(o, sr, s.n(T + 0.005), [[870, 0.12, 0.12], [1460, 0.08, 0.09], [2290, 0.05, 0.06]], 1);
  return fin(o, s, 25);
}

/** v = 0 lub (accent) | 1 dub (softer, lower). */
export function pulse(s, v = 0) {
  const sr = s.sr, o = new Float32Array(s.n(0.32));
  const dub = v === 1;
  // escapement tick: dry, bright, very short
  clack(o, s, 0, { amp: dub ? 0.5 : 0.75, f: dub ? 2900 : 3400, ring: 0.004, body: 0.25, bodyF: 1100, modes: [1, 1.62, 2.4] });
  // low thrum: the "heart" (felt more than heard on small speakers)
  const th = sweepSine(s.n(0.25), sr, dub ? 74 : 84, dub ? 62 : 70, 0.04);
  mix(th, sweepSine(th.length, sr, dub ? 148 : 168, dub ? 124 : 140, 0.04), 0.3);
  envAD(th, sr, 0.004, dub ? 0.035 : 0.045);
  mix(o, th, dub ? 0.09 : 0.11, s.n(0.002));
  // faint glassy partials (inharmonic, not a beep): what carries the position at range
  modal(o, sr, s.n(0.001), [[dub ? 1210 : 1380, 0.12, 0.016], [dub ? 1790 : 2030, 0.12, 0.014], [dub ? 3070 : 3510, 0.14, 0.012], [dub ? 4960 : 5630, 0.09, 0.008]], 1, 0.001);
  burst(o, s, 0.0005, { dur: 0.016, amp: dub ? 0.55 : 0.7, bp: dub ? 1600 : 1900, q: 0.7, decay: 0.005 }); // escapement body
  return fin(o, s, 30, 0.01);
}

export function pulseHot(s) {
  const sr = s.sr, o = new Float32Array(s.n(0.22));
  clack(o, s, 0, { amp: 0.85, f: 3700, ring: 0.004, body: 0.2, bodyF: 1300, modes: [1, 1.62, 2.4] });
  // zing: short saw sweep up through a resonant bandpass
  const n = s.n(0.07), z = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) { const u = i / n; ph += (900 + 500 * u) / sr; ph -= Math.floor(ph); z[i] = (2 * ph - 1) * Math.sin(Math.PI * Math.min(1, u * 6)) * (1 - u); }
  svf(z, sr, 'bp', { f0: 1500, f1: 2600, tau: 0.03 }, 3);
  mix(o, unit(z), 0.6, s.n(0.003));
  const th = sweepSine(s.n(0.18), sr, 96, 78, 0.03); envAD(th, sr, 0.003, 0.04); mix(o, th, 0.12, s.n(0.002));
  modal(o, sr, s.n(0.001), [[1560, 0.2, 0.014], [2310, 0.14, 0.011], [3960, 0.12, 0.009]], 1, 0.001);
  burst(o, s, 0.0005, { dur: 0.012, amp: 0.45, bp: 1250, q: 0.9, decay: 0.004 });
  return fin(o, s, 30, 0.01);
}

export function final(s) {
  const sr = s.sr, n = s.n(1.12), o = new Float32Array(n);
  const L = s.n(1.0);
  // inhale: noise swell, bandpass rising 300 Hz -> 4.5 kHz
  const nz = pink(L, s.r);
  svf(nz, sr, 'bp', (t) => 300 * Math.pow(15, t / 1.0), 1.6);
  for (let i = 0; i < L; i++) nz[i] *= Math.pow(i / L, 2.2);
  mix(o, unit(nz), 0.6);
  // rising whine (two detuned partials beating faster as it climbs)
  let p1 = 0, p2 = 0;
  for (let i = 0; i < L; i++) {
    const u = i / L, f = 1800 + 4200 * u * u;
    p1 += TAU * f / sr; p2 += TAU * f * (1.006 + 0.03 * u) / sr;
    o[i] += 0.22 * (Math.sin(p1) + Math.sin(p2)) * Math.pow(u, 1.8);
  }
  // sub drop pulling the floor out
  const sub = sweepSine(L, sr, 90, 34, 0.5);
  for (let i = 0; i < L; i++) sub[i] *= Math.pow(i / L, 1.4);
  mix(o, sub, 0.7);
  // stop dead (4 ms), then silence before the blast
  const fl = s.n(0.004);
  for (let i = L - fl; i < n; i++) o[i] *= Math.max(0, (L - i) / fl);
  dcblock(o, sr, 20);
  return [o];
}

export function disarm(s) {
  const sr = s.sr, L = 2.6, X = 0.3, n = s.n(L + X), o = new Float32Array(n);
  // probe scanner: a quiet warbling tone that drifts (like a reader searching for the right cell)
  const w = wander(n, sr, 0.8, s.r);
  let ph = 0;
  const sc = new Float32Array(n);
  for (let i = 0; i < n; i++) { const t = i / sr; ph += TAU * (2150 + 380 * w[i]) / sr; sc[i] = Math.sin(ph) * (0.5 + 0.5 * Math.sin(TAU * 7.3 * t)) * 0.5; }
  svf(sc, sr, 'bp', 2300, 1.5);
  mix(o, sc, 0.12);
  // screw-thread rasps (hex driver), connector pops, handling
  for (const t0 of [0.2, 1.4]) {
    const d = s.rand(0.3, 0.45);
    for (let tt = 0; tt < d; tt += 1 / s.rand(26, 34)) burst(o, s, t0 + tt, { dur: 0.002, amp: 0.25 * s.rand(0.6, 1), bp: s.rand(3000, 4200), q: 1.4, decay: 0.0006 });
    scrape(o, s, t0, d, { amp: 0.07, f0: 3200, f1: 3800, rough: 0.95, hp: 1500 });
  }
  clack(o, s, 0.95, { amp: 0.35, f: 1500, ring: 0.008, body: 0.6, bodyF: 800 });
  clack(o, s, 2.1, { amp: 0.4, f: 1700, ring: 0.008, body: 0.6, bodyF: 750 });
  tock(o, s, 2.12, { amp: 0.3, f: 640, dec: 0.01 });
  rattle(o, s, 1.0, 0.1, { amp: 0.12, count: 4, f: 3000 });
  cloth(o, s, 0.0, 0.5, { amp: 0.1 });
  cloth(o, s, 1.9, 0.4, { amp: 0.08 });
  dcblock(o, sr, 60);
  return [unit(loopify(o, sr, X))];
}

export function disarmed(s) {
  const sr = s.sr, o = new Float32Array(s.n(1.5));
  clack(o, s, 0, { amp: 0.7, f: 2100, ring: 0.01, body: 0.6, bodyF: 650 }); // relay opens
  const n = s.n(0.62), w = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) { const u = i / n; ph += TAU * (2600 * Math.pow(0.05, u)) / sr; w[i] = (Math.sin(ph) + 0.3 * Math.sin(3 * ph)) * Math.min(1, u * 50) * Math.pow(1 - u, 1.3); }
  mix(o, w, 0.3, s.n(0.03));
  for (let k = 0; k < 14; k++) burst(o, s, 0.03 + Math.pow(s.r(), 1.5) * 0.4, { dur: 0.0015, amp: s.rand(0.05, 0.2), hp: 2500, decay: 0.0005 }); // bleed crackle
  // clamp released: a dull clunk
  thud(o, s, 0.85, { amp: 0.6, f0: 170, f1: 80, dec: 0.03, noise: 0.5, lp: 800 });
  clack(o, s, 0.85, { amp: 0.3, f: 600, ring: 0.03, body: 0.6, bodyF: 330, modes: [1, 1.38, 2.21] });
  return fin(o, s, 40);
}
