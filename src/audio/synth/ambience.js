// Ambience: wind beds, the Qasr soundscape (street gusts, market murmur, souk room tone, drip,
// awnings, generator, pigeons, swifts) and the procedural IRs for the runtime convolution reverb.
import { white, pink, brown, svf, mix, modal, dcblock, fadeOut, fadeIn, envAD, TAU, osc, wander, scale, peak, copy, impulse, tick, scatter, fdn, sweepSine } from './dsp.js';
import { loopify } from './explosives.js';
import { clack, rattle, cloth, burst } from './mech.js';

const unit = (x) => { const p = peak(x); return p > 1e-9 ? scale(x, 1 / p) : x; };

/** Stereo wind loop (~24 s) with gusts. */
export function windBed(s) {
  const sr = s.sr, L = 18, X = 2.5, n = s.n(L + X);
  // shared gust envelope with a little L/R skew so gusts move across the stereo field
  const gust = wander(n, sr, 0.18, s.r), gust2 = wander(n, sr, 0.5, s.r);
  const outs = [];
  for (let ch = 0; ch < 2; ch++) {
    const sk = s.n(ch ? 0.35 : 0);
    const g = (i) => { const k = Math.max(0, i - sk); return Math.max(0, 0.55 + 0.35 * gust[k] + 0.15 * gust2[k]); };
    // low body
    const lo = brown(n, s.r); svf(lo, sr, 'lp', 220, 0.7); svf(lo, sr, 'hp', 30, 0.7);
    // mid whoosh with moving band
    const md = pink(n, s.r);
    const band = new Float32Array(n);
    for (let i = 0; i < n; i++) band[i] = 380 + 520 * g(i);
    svf(md, sr, 'bp', band, 0.9);
    // sand hiss riding the gusts
    const hs = white(n, s.r); svf(hs, sr, 'bp', 5200, 0.6);
    // narrow whistles through gaps (very quiet, only in strong gusts)
    const wh = white(n, s.r);
    const wf = new Float32Array(n);
    const wv = wander(n, sr, 0.3, s.r);
    for (let i = 0; i < n; i++) wf[i] = 900 + 260 * wv[i] + 200 * g(i);
    svf(wh, sr, 'bp', wf, 18);
    const o = new Float32Array(n);
    const lop = peak(lo) || 1, mdp = peak(md) || 1, hsp = peak(hs) || 1, whp = peak(wh) || 1;
    for (let i = 0; i < n; i++) {
      const G = g(i);
      o[i] = lo[i] / lop * (0.5 + 0.5 * G) * 0.9 + md[i] / mdp * G * 0.55 + hs[i] / hsp * Math.pow(G, 2.5) * 0.12 + wh[i] / whp * Math.max(0, G - 0.75) * 0.5;
    }
    dcblock(o, sr, 25);
    outs.push(loopify(o, sr, X));
  }
  const p = Math.max(peak(outs[0]), peak(outs[1])) || 1;
  for (const o of outs) scale(o, 0.89 / p);
  return outs;
}

/** Distant bird: a short phrase of FM chirps. */
export function bird(s) {
  const sr = s.sr, o = new Float32Array(s.n(1.4));
  const kind = Math.floor(s.r() * 3);
  let t = 0.02;
  const notes = kind === 0 ? 3 + Math.floor(s.r() * 3) : kind === 1 ? 2 : 6;
  for (let k = 0; k < notes; k++) {
    const dur = kind === 2 ? s.rand(0.03, 0.05) : s.rand(0.07, 0.16);
    const n = s.n(dur), f0 = s.rand(2200, 3800), f1 = f0 * (kind === 1 ? s.rand(0.6, 0.75) : s.rand(1.1, 1.5));
    const fr = new Float32Array(n);
    for (let i = 0; i < n; i++) { const u = i / n; fr[i] = f0 + (f1 - f0) * Math.sin(u * Math.PI * 0.5) + 180 * Math.sin(TAU * s.rand(28, 40) * i / sr); }
    const v = osc(n, sr, fr, 'sine');
    for (let i = 0; i < n; i++) { const u = i / n; v[i] *= Math.sin(Math.PI * u) ** 1.5; }
    mix(o, v, s.rand(0.5, 1), s.n(t));
    t += dur + (kind === 2 ? s.rand(0.02, 0.04) : s.rand(0.05, 0.14));
  }
  svf(o, sr, 'lp', 5000, 0.7); // distance
  fadeOut(o, sr, 0.02);
  return [unit(o)];
}

/** Far-away tin / chain rattle carried on the wind. */
export function farRattle(s) {
  const o = new Float32Array(s.n(1.5));
  const n = 3 + Math.floor(s.r() * 5);
  for (let k = 0; k < n; k++) {
    const t = s.rand(0, 0.9);
    clack(o, s, t, { amp: s.rand(0.2, 0.6), f: s.rand(700, 1400), ring: s.rand(0.05, 0.15), body: 0.4, bodyF: 300, modes: [1, 1.52, 2.3, 3.1, 4.3] });
  }
  svf(o, s.sr, 'lp', 2500, 0.7); svf(o, s.sr, 'hp', 150, 0.7);
  fadeOut(o, s.sr, 0.05);
  return [unit(o)];
}

/** Electrical hum loop (power box / transformer): 50 Hz family + buzz. Seamless at 4 s. */
export function powerHum(s) {
  const sr = s.sr, L = 4, n = s.n(L);
  const o = new Float32Array(n);
  const H = [[100, 1], [200, 0.45], [300, 0.28], [400, 0.12], [500, 0.08], [700, 0.05], [900, 0.03], [1100, 0.025]];
  for (const [f, a] of H) { const ph = s.rand(0, TAU); for (let i = 0; i < n; i++) o[i] += a * Math.sin(TAU * f * i / sr + ph); }
  // mains buzz: rectified pulses rich in harmonics
  for (let i = 0; i < n; i++) { const v = Math.sin(TAU * 100 * i / sr); o[i] += 0.12 * Math.sign(v) * Math.pow(Math.abs(v), 12); }
  const hs = white(s.n(L + 1), s.r); svf(hs, sr, 'bp', 3000, 0.7);
  const lp = loopify(hs, sr, 1);
  mix(o, lp, 0.02);
  return [unit(o)];
}

/** Flapping tarp loop (8 s): cloth flutter bursts driven by gusts. */
export function tarpFlap(s) {
  const sr = s.sr, L = 8, X = 1, n = s.n(L + X);
  const o = new Float32Array(n);
  let t = 0.1;
  while (t < L + X - 0.5) {
    const burstLen = s.rand(0.3, 1.1);
    const rate = s.rand(7, 13);
    for (let tt = 0; tt < burstLen; tt += 1 / rate * s.rand(0.8, 1.2)) {
      const a = Math.sin(Math.PI * tt / burstLen) * s.rand(0.4, 1);
      cloth(o, s, t + tt, 0.05, { amp: a * 0.6, f: s.rand(700, 1300), q: 0.8, rate: 80, lo: 0.8 });
      burst(o, s, t + tt, { dur: 0.01, amp: a * 0.35, bp: 600, q: 0.8, decay: 0.004 });
    }
    t += burstLen + s.rand(0.3, 1.6);
  }
  const bed = pink(n, s.r); svf(bed, sr, 'bp', 900, 0.6); mix(o, unit(bed), 0.02);
  dcblock(o, sr, 40);
  return [unit(loopify(o, sr, X))];
}

// ---- impulse responses for the runtime convolution reverb -----------------------------------
export function irOpen(s) {
  // open desert: short dry slap off nearby walls, little diffuse energy
  return impulse(s.sr, 101, { len: 1.0, t60Lo: 0.55, t60Hi: 0.25, xover: 1200, predelay: 0.012, diffuse: 0.2, hiGain: 0.45,
    early: [[0.021, 0.9, 3500], [0.047, 0.7, 3000], [0.083, 0.55, 2500], [0.131, 0.4, 2000], [0.19, 0.25, 1800]], lp: 5000, hp: 90 });
}
export function irRoom(s) {
  // stone room / hallway: dense early reflections, medium decay
  return impulse(s.sr, 202, { len: 1.5, t60Lo: 1.1, t60Hi: 0.6, xover: 1800, predelay: 0.006, diffuse: 1, hiGain: 0.7,
    early: [[0.007, 0.8, 6000], [0.013, 0.6, 5000], [0.019, 0.55, 5000], [0.026, 0.45, 4000], [0.034, 0.4, 4000], [0.045, 0.3, 3500]], lp: 7000, hp: 80 });
}
export function irTunnel(s) {
  // tight tunnel: flutter between close walls -> ringing, low-mid build-up
  return impulse(s.sr, 303, { len: 1.8, t60Lo: 1.5, t60Hi: 0.7, xover: 1300, predelay: 0.004, diffuse: 0.8, hiGain: 0.6,
    comb: { delay: 0.0105, fb: 0.55 },
    early: [[0.0045, 0.9, 5000], [0.0105, 0.8, 4500], [0.021, 0.6, 4000], [0.0315, 0.45, 3500], [0.042, 0.35, 3000]], lp: 5500, hp: 70 });
}

// ---- Qasr: the hill town ----------------------------------------------------------------------
// Spatial loops are mono (the panner places them); 2D beds are stereo.

/** Wind moaning through a narrow street: a resonant channel moan + gap whistles on strong gusts. */
export function streetGust(s) {
  const sr = s.sr, L = 14, X = 2, n = s.n(L + X);
  const gust = wander(n, sr, 0.16, s.r), g2 = wander(n, sr, 0.6, s.r);
  const G = new Float32Array(n);
  for (let i = 0; i < n; i++) G[i] = Math.max(0, 0.5 + 0.45 * gust[i] + 0.12 * g2[i]);
  const moanF = s.rand(230, 330), whF = s.rand(950, 1400);
  const md = pink(n, s.r), fc = new Float32Array(n);
  for (let i = 0; i < n; i++) fc[i] = moanF * (0.9 + 0.25 * G[i]);
  svf(md, sr, 'bp', fc, 5);
  const body = brown(n, s.r); svf(body, sr, 'lp', 260, 0.7);
  const wh = white(n, s.r), wf = new Float32Array(n), wv = wander(n, sr, 0.4, s.r);
  for (let i = 0; i < n; i++) wf[i] = whF * (1 + 0.12 * wv[i] + 0.15 * G[i]);
  svf(wh, sr, 'bp', wf, 22);
  const hs = white(n, s.r); svf(hs, sr, 'bp', 4200, 0.7);
  const o = new Float32Array(n);
  const pm = peak(md) || 1, pb = peak(body) || 1, pw = peak(wh) || 1, ph = peak(hs) || 1;
  for (let i = 0; i < n; i++) {
    const g = G[i];
    o[i] = md[i] / pm * g * 0.6 + body[i] / pb * (0.3 + 0.5 * g) * 0.6 + wh[i] / pw * Math.max(0, g - 0.7) * 0.9 + hs[i] / ph * g * g * 0.3;
  }
  dcblock(o, sr, 30);
  return [unit(loopify(o, sr, X))];
}

const VOWELS = [[730, 1090, 2440], [270, 2290, 3010], [300, 870, 2240], [530, 1840, 2480], [570, 840, 2410], [440, 1020, 2240], [660, 1700, 2400]];
/**
 * Crowd murmur: `voices` synthetic talkers. Each has a glottal source with phrase-level
 * intonation, syllables at ~5 Hz with random vowel formant targets (never a language: the
 * formant sequence is random), onset noise for consonants, talk spurts and pauses.
 */
function babble(s, sec, voices, { lp = 2400, dist = 1 } = {}) {
  const sr = s.sr, n = s.n(sec);
  const out = new Float32Array(n);
  for (let v = 0; v < voices; v++) {
    const base = s.r() < 0.5 ? s.rand(95, 140) : s.rand(175, 240);
    const f0 = new Float32Array(n), amp = new Float32Array(n);
    const F = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
    const cons = new Float32Array(n);
    let t = s.rand(0, 1.5);
    let cur = s.pick(VOWELS);
    // fill silence before the first spurt
    for (let i = 0; i < n; i++) { f0[i] = base; F[0][i] = cur[0]; F[1][i] = cur[1]; F[2][i] = cur[2]; }
    while (t < sec) {
      const spurt = s.rand(0.8, 3.5), t1 = Math.min(sec, t + spurt);
      const lvl = s.rand(0.4, 1) * dist;
      let ts = t;
      while (ts < t1) {
        const sy = s.rand(0.12, 0.27), a = s.n(ts), b = Math.min(n, s.n(ts + sy));
        const nxt = s.pick(VOWELS), acc = s.rand(0.88, 1.15);
        const decl = 1 - 0.15 * (ts - t) / spurt;
        for (let i = a; i < b; i++) {
          const u = (i - a) / Math.max(1, b - a);
          const m = u < 0.3 ? u / 0.3 : 1;
          for (let k = 0; k < 3; k++) F[k][i] = cur[k] + (nxt[k] - cur[k]) * m;
          f0[i] = base * acc * decl * (1 + 0.04 * Math.sin(Math.PI * u));
          amp[i] = lvl * Math.pow(Math.sin(Math.PI * u), 0.7);
        }
        if (s.r() < 0.55) { const cn = Math.min(n - a, s.n(s.rand(0.02, 0.05))); for (let i = 0; i < cn; i++) cons[a + i] += lvl * 0.5 * (1 - i / cn); }
        cur = nxt; ts += sy;
      }
      for (let i = s.n(t1); i < n && i < s.n(t1 + 0.4); i++) { f0[i] = f0[Math.max(0, s.n(t1) - 1)]; }
      t = t1 + s.rand(0.3, 1.6);
    }
    const src = osc(n, sr, f0, 'saw', s.rand(0, TAU));
    svf(src, sr, 'lp', 900, 0.7);
    const vo = new Float32Array(n);
    for (let k = 0; k < 3; k++) mix(vo, svf(copy(src), sr, 'bp', F[k], 5 + k * 2), [1, 0.6, 0.25][k]);
    const nz = white(n, s.r); svf(nz, sr, 'bp', 3200, 0.8);
    for (let i = 0; i < n; i++) vo[i] = vo[i] * amp[i] + nz[i] * cons[i] * 0.08;
    mix(out, vo, s.rand(0.5, 1));
  }
  svf(out, sr, 'lp', lp, 0.7); svf(out, sr, 'lp', lp * 1.3, 0.7); svf(out, sr, 'hp', 160, 0.7);
  return out;
}

/** Coppersmith hammering far down the lanes: short bright metal taps in small groups. */
function coppersmith(o, s, t0, count) {
  let t = t0;
  for (let k = 0; k < count; k++) {
    const f = s.rand(2100, 2600);
    modal(o, s.sr, s.n(t), [[f, 0.4, 0.06], [f * 1.53, 0.3, 0.045], [f * 2.31, 0.18, 0.03], [f * 0.52, 0.2, 0.05]].map((m) => [m[0] * s.jit(1, 0.01), m[1] * s.rand(0.6, 1), m[2]]), 0.5);
    t += k % 3 === 2 ? s.rand(0.35, 0.5) : s.rand(0.2, 0.26);
  }
}

/** Distant market (spatial, mono, ~20 s loop): babble + coppersmith taps + a cart rumbling past. */
export function marketBabble(s) {
  const sr = s.sr, L = 20, X = 2, sec = L + X;
  const o = babble(s, sec, 14, { lp: 2300 });
  unit(o); scale(o, 0.8);
  const fx = new Float32Array(o.length);
  for (const t of [2.5, 9.8, 15.2]) coppersmith(fx, s, t, 5 + Math.floor(s.r() * 5));
  // handcart: wooden wheel over setts, a slow rattle with thumps
  for (let tt = 6; tt < 8.4; tt += s.rand(0.06, 0.11)) burst(fx, s, tt, { dur: 0.01, amp: s.rand(0.1, 0.3) * Math.sin(Math.PI * (tt - 6) / 2.4), bp: s.rand(400, 900), q: 1.2, decay: 0.004 });
  svf(fx, sr, 'lp', 3500, 0.7);
  mix(o, fx, 0.35);
  // soften with a short outdoor smear (walls of the lanes)
  const [rl] = fdn(o, sr, { t60: 0.9, damp: 2500, size: 0.8, predelay: 0.01, len: o.length / sr });
  mix(o, unit(rl), 0.25);
  dcblock(o, sr, 60);
  return [unit(loopify(o, sr, X))];
}

/** Covered souk room tone (2D stereo bed, ~16 s loop): still air, low room modes, muffled crowd. */
export function soukTone(s) {
  const sr = s.sr, L = 16, X = 2, sec = L + X, n = s.n(sec);
  const crowd = babble(s, sec, 10, { lp: 1100, dist: 0.8 });
  unit(crowd);
  const outs = [];
  for (let ch = 0; ch < 2; ch++) {
    const o = brown(n, s.r); svf(o, sr, 'lp', 220, 0.7); svf(o, sr, 'hp', 35, 0.7); unit(o); scale(o, 0.35);
    const hum = pink(n, s.r);
    const m = new Float32Array(n);
    for (const [f, q] of [[71, 12], [117, 10], [163, 9]]) mix(m, svf(copy(hum), sr, 'bp', f * (ch ? 1.02 : 1), q), 1);
    mix(o, unit(m), 0.25);
    const d = s.n(ch ? 0.013 : 0);
    for (let i = 0; i < n - d; i++) o[i + d] += crowd[i] * 0.55;
    // occasional cloth / goods rustle close by
    for (let k = 0; k < 3; k++) cloth(o, s, s.rand(0.5, L), s.rand(0.3, 0.7), { amp: 0.06, f: 1500, rate: 22 });
    dcblock(o, sr, 25);
    outs.push(loopify(o, sr, X));
  }
  const p = Math.max(peak(outs[0]), peak(outs[1])) || 1;
  for (const o of outs) scale(o, 0.89 / p);
  return outs;
}

/** Minnaert bubble "plink": rising sine. */
function plink(o, s, t, amp, f0) {
  const sr = s.sr, n = s.n(0.06), b = new Float32Array(n);
  const tau = s.rand(0.006, 0.014);
  let ph = 0;
  for (let i = 0; i < n; i++) { const tt = i / sr; ph += TAU * f0 * (1 + s.rand(8, 14) * tt) / sr; b[i] = Math.sin(ph) * Math.exp(-tt / tau) * Math.min(1, i / 8); }
  mix(o, b, amp, s.n(t));
  burst(o, s, t, { dur: 0.002, amp: amp * 0.3, hp: 2500, decay: 0.0006 });
}

/** Broken pipe near Objective B (spatial, mono, ~11 s loop): a steady drip into a puddle + trickle. */
export function drip(s) {
  const sr = s.sr, L = 11, X = 1, n = s.n(L + X), o = new Float32Array(n);
  let t = 0.1;
  while (t < L + X - 0.1) {
    plink(o, s, t, s.rand(0.6, 1), s.rand(1200, 1900));
    if (s.r() < 0.18) plink(o, s, t + s.rand(0.05, 0.09), s.rand(0.25, 0.45), s.rand(1600, 2400)); // splash-back droplet
    t += s.rand(0.48, 0.72);
  }
  // trickle from the cracked joint: dense tiny bubbles over a thin water hiss
  for (let k = 0; k < (L + X) * 38; k++) plink(o, s, s.rand(0, L + X - 0.06), s.rand(0.02, 0.09), s.rand(2200, 4800));
  const hs = white(n, s.r); svf(hs, sr, 'bp', 2600, 0.9);
  const w = wander(n, sr, 3, s.r);
  for (let i = 0; i < n; i++) hs[i] *= 0.5 + 0.5 * w[i];
  mix(o, unit(hs), 0.05);
  // the odd low gurgle in the pipe
  for (let k = 0; k < 4; k++) { const tt = s.rand(0.5, L); for (let j = 0; j < 5; j++) plink(o, s, tt + j * s.rand(0.03, 0.06), 0.18, s.rand(280, 520)); }
  dcblock(o, sr, 80);
  return [unit(loopify(o, sr, X))];
}

/** Canvas awning in the wind (spatial, mono, ~10 s loop): fills with a whump, flutters, snaps. */
export function awning(s) {
  const sr = s.sr, L = 10, X = 1, n = s.n(L + X), o = new Float32Array(n);
  let t = 0.2;
  while (t < L + X - 0.6) {
    // the canvas fills: a soft low whump
    const wl = s.n(0.25), wh = pink(wl, s.r);
    envAD(wh, sr, 0.03, 0.08); svf(wh, sr, 'lp', 260, 0.8);
    mix(o, unit(wh), s.rand(0.18, 0.32), s.n(t));
    const len = s.rand(0.4, 1.3), rate = s.rand(5, 9);
    for (let tt = 0.1; tt < len; tt += 1 / rate * s.rand(0.85, 1.15)) {
      const a = Math.sin(Math.PI * tt / len) * s.rand(0.4, 1);
      cloth(o, s, t + tt, 0.06, { amp: a * 0.55, f: s.rand(450, 900), q: 0.8, rate: 70, lo: 0.9 });
      burst(o, s, t + tt, { dur: 0.012, amp: a * 0.3, bp: 420, q: 0.8, decay: 0.005 });
    }
    // edge snap as the gust releases
    if (s.r() < 0.6) burst(o, s, t + len, { dur: 0.008, amp: s.rand(0.35, 0.6), bp: 1600, q: 0.7, decay: 0.002 });
    // fringe beads knocking on the pole
    if (s.r() < 0.5) rattle(o, s, t + s.rand(0, len), 0.15, { amp: 0.08, count: 4, f: 1700, ring: 0.01 });
    t += len + s.rand(0.4, 1.8);
  }
  dcblock(o, sr, 40);
  return [unit(loopify(o, sr, X))];
}

/** A small generator somewhere below the citadel (spatial, mono, 6 s loop, heard from a distance). */
export function generator(s) {
  const sr = s.sr, L = 6, X = 0.6, n = s.n(L + X), o = new Float32Array(n);
  const sp = wander(n, sr, 0.4, s.r);
  let ph = 0, last = 0, k = 0;
  for (let i = 0; i < n; i++) {
    ph += 15.2 * (1 + 0.025 * sp[i]) / sr;
    if (ph >= 1) {
      ph -= 1; k++;
      const a = 0.7 + 0.3 * s.r();
      const th = sweepSine(s.n(0.05), sr, 140, 85, 0.01); envAD(th, sr, 0.0015, 0.012); mix(o, th, a * 0.6, i);
      const ex = white(s.n(0.035), s.r); envAD(ex, sr, 0.001, 0.008); svf(ex, sr, 'bp', 560, 0.9); mix(o, unit(ex), a * 0.9, i);
      if (k % 2 === 0) burst(o, s, (i + s.n(0.02)) / sr, { dur: 0.002, amp: 0.08, hp: 2000, decay: 0.0006 }); // valve tick
      last = i;
    }
  }
  for (let i = 0; i < n; i++) o[i] += 0.04 * Math.sin(TAU * 400 * (1 + 0.025 * sp[i]) * i / sr); // alternator whine
  svf(o, sr, 'lp', 1300, 0.7); svf(o, sr, 'lp', 1600, 0.7);
  dcblock(o, sr, 30);
  return [unit(loopify(o, sr, X))];
}

/** Rock pigeon: v 0-2 a coo phrase, v 3 a wing-clap take-off. */
export function pigeon(s, v = 0) {
  const sr = s.sr;
  if (v === 3) {
    const o = new Float32Array(s.n(1.4));
    const beats = 9 + Math.floor(s.r() * 5);
    for (let k = 0; k < beats; k++) {
      const t = k * s.rand(0.085, 0.11), a = Math.exp(-k / 6);
      burst(o, s, t, { dur: 0.025, amp: a * (k < 3 ? 1 : 0.6), bp: s.rand(900, 1800), q: 0.7, decay: 0.008 }); // wing clap
      cloth(o, s, t + 0.02, 0.06, { amp: a * 0.35, f: 1400, rate: 60 });
    }
    svf(o, sr, 'lp', 6000, 0.7);
    return [unit(o)];
  }
  const o = new Float32Array(s.n(1.5));
  const f = s.rand(420, 520);
  // "hoo — rroo-oo — oo": short rising note, long rolling note (throat AM ~30 Hz), short tail
  const notes = [[0.02, 0.16, 0.9, 1.05, 0.6, 0], [0.24, s.rand(0.5, 0.7), 1.0, 0.92, 1, 1], [0.95, 0.2, 0.95, 0.88, 0.5, 0.5]];
  for (const [t, d, fa, fb, a, roll] of notes) {
    const nn = s.n(d), w = new Float32Array(nn);
    let ph = 0;
    for (let i = 0; i < nn; i++) {
      const u = i / nn, fr = f * (fa + (fb - fa) * u + 0.05 * Math.sin(Math.PI * u));
      ph += TAU * fr / sr;
      const am = roll ? 0.6 + 0.4 * Math.sin(TAU * s.rand(28, 34) * i / sr) : 1;
      w[i] = (Math.sin(ph) + 0.25 * Math.sin(2 * ph)) * Math.pow(Math.sin(Math.PI * u), 0.8) * am;
    }
    const br = white(nn, s.r); svf(br, sr, 'bp', f * 2, 2); for (let i = 0; i < nn; i++) br[i] *= Math.abs(w[i]) * 0.3;
    mix(w, br, 1);
    mix(o, w, a, s.n(t));
  }
  svf(o, sr, 'lp', 2200, 0.7);
  dcblock(o, sr, 80);
  return [unit(o)];
}

/** A screaming party of swifts passing overhead (doppler drop as they go by). */
export function swifts(s) {
  const sr = s.sr, D = 2.8, n = s.n(D), o = new Float32Array(n);
  const birds = 3 + Math.floor(s.r() * 4);
  for (let b = 0; b < birds; b++) {
    const t0 = s.rand(0, 1.2), d = s.rand(0.35, 0.8), nn = s.n(d), f0 = s.rand(4300, 6200);
    const w = new Float32Array(nn);
    let ph = 0;
    const mr = s.rand(55, 80);
    for (let i = 0; i < nn; i++) {
      const u = i / nn, tt = (t0 + i / sr) / D;
      const dop = 1.07 - 0.14 * smoothstep(tt);
      ph += TAU * f0 * dop * (1 + 0.06 * Math.sin(TAU * mr * i / sr)) / sr;
      w[i] = Math.sin(ph) * (0.55 + 0.45 * Math.sin(TAU * mr * i / sr)) * Math.pow(Math.sin(Math.PI * u), 0.6);
    }
    const hz = white(nn, s.r); svf(hz, sr, 'bp', f0, 3); for (let i = 0; i < nn; i++) hz[i] *= Math.abs(w[i]);
    mix(w, hz, 0.6);
    const pass = Math.sin(Math.PI * Math.min(1, (t0 + d / 2) / D));
    mix(o, w, s.rand(0.4, 1) * (0.4 + 0.6 * pass), s.n(t0));
  }
  svf(o, sr, 'lp', 9000, 0.7);
  fadeOut(o, sr, 0.1);
  return [unit(o)];
}
const smoothstep = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

export function irSouk(s) {
  // covered souk: vaulted masonry with racks of cloth and goods — long, dark, dense, few hard slaps
  return impulse(s.sr, 404, { len: 2.4, t60Lo: 1.75, t60Hi: 0.55, xover: 900, predelay: 0.014, diffuse: 1, hiGain: 0.5,
    early: [[0.011, 0.6, 4000], [0.019, 0.55, 3500], [0.028, 0.5, 3000], [0.041, 0.45, 2800], [0.058, 0.35, 2500], [0.079, 0.25, 2200]], lp: 4200, hp: 70 });
}
export function irCourt(s) {
  // open courtyard between whitewashed walls: bright flutter echo, short decay, open sky above
  return impulse(s.sr, 505, { len: 1.3, t60Lo: 0.75, t60Hi: 0.55, xover: 1500, predelay: 0.008, diffuse: 0.35, hiGain: 0.85,
    comb: { delay: 0.026, fb: 0.42 },
    early: [[0.013, 0.8, 7000], [0.026, 0.75, 6500], [0.039, 0.5, 6000], [0.052, 0.4, 5500], [0.078, 0.3, 5000]], lp: 8000, hp: 110 });
}
