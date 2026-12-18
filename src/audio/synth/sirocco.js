// SIROCCO's own music: round-start / round-win stingers, the MVP theme, the 10-second
// charge-tension cue and the main-menu ambient theme.
//
// Style: North-African-inflected modern orchestral. Everything sits in D Hijaz (the Phrygian
// dominant mode: D Eb F# G A Bb C) and is built from:
//   oud     Karplus-Strong plucked string (fractional, glide-able delay line, two-tap loop
//           filter, pluck-position comb, body-resonance bank, re-pluckable for risha tremolo)
//   reed    double-reed drone/melody voice (saw+square source, three nasal formants, breath
//           noise coupled to the waveform, delayed vibrato, portamento between notes)
//   frame   bendir-style frame drum: membrane modes (Bessel ratios) + snare-string buzz
//   darbuka goblet drum: pitched "dum", aluminium-shell "tek" and the softer "ka"
//   strings low string section from music.js (detuned saw ensemble), spiccato ostinati
//   boom    sub impact for the modern-orchestral weight
// The recurring SIROCCO motif (MOTIF below) is a 5-beat cell: leap to the fifth, a Bb-A sigh,
// then a descent through the Hijaz augmented second (F#-Eb) that slides home to D.
import { white, pink, svf, mix, modal, softclip, dcblock, envAD, TAU, osc, sweepSine, scale, peak, copy, fdn, compress, wander, resonate, biquad } from './dsp.js';
import { Bus, hz, strings, spiccato, boom, riser, master } from './music.js';

const unit = (x) => { const p = peak(x); return p > 1e-9 ? scale(x, 1 / p) : x; };
const smooth = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));

/** Scale degrees of D Hijaz, for the tests (pitch classes, C = 0). */
export const HIJAZ_PCS = [2, 3, 6, 7, 9, 10, 0];

// ---- instruments -----------------------------------------------------------------------------

/**
 * Oud: Karplus-Strong string. `plucks` = [[tRel, vel], ...] re-excite the same string (tremolo).
 * `slide` = [fromHz, seconds]: the pitch glides from fromHz into f (a fretless slide / ornament).
 */
export function oud(bus, s, t, f, { vel = 0.7, pan = 0, dur = 1.8, slide = null, plucks = null, t60 = null, bright = 1, body = 0.45 } = {}) {
  const sr = s.sr, n = s.n(dur + 0.3);
  const y = new Float32Array(n);
  const T60 = t60 ?? 2.6 * Math.pow(147 / f, 0.45);
  const ex = new Float32Array(n);
  const P = plucks || [[0, 1]];
  for (const [tr, pv] of P) {
    // excitation: one period of plectrum noise, darker when soft, with a pluck-position comb
    const per = Math.round(sr / f), at = s.n(tr);
    const e = white(per + 4, s.r);
    svf(e, sr, 'lp', (1800 + 5200 * pv * bright) * s.jit(1, 0.1), 0.6);
    const pp = Math.max(1, Math.round(per * s.rand(0.12, 0.2)));
    for (let i = e.length - 1; i >= pp; i--) e[i] -= e[i - pp];
    for (let i = 0; i < e.length && at + i < n; i++) ex[at + i] += e[i] * pv * (1 - i / e.length * 0.3);
    // the risha (plectrum) tick itself
    const k = white(s.n(0.0015), s.r); envAD(k, sr, 0.00005, 0.0004); svf(k, sr, 'hp', 2500, 0.7);
    mix(ex, k, 0.25 * pv, at);
  }
  // string loop: y[i] = x[i] + g * ((1-S) y[i-D] + S y[i-D-1]), D fractional (linear interp)
  const S = 0.5;
  let fr = f;
  const s0 = slide ? slide[0] : f, sT = slide ? Math.max(0.005, slide[1]) : 0;
  const nEnd = s.n(dur);
  for (let i = 0; i < n; i++) {
    if (slide) { const u = smooth(i / sr / sT); fr = s0 * Math.pow(f / s0, u); }
    const D = sr / fr - S;
    let g = Math.pow(10, -3 / (T60 * fr));
    if (i > nEnd) g *= 0.985; // finger damps the string after `dur`
    const p = i - D, k = Math.floor(p), a = p - k;
    const r0 = k >= 0 ? y[k] : 0, r1 = k + 1 >= 0 && k + 1 < i ? y[k + 1] : 0, rm = k - 1 >= 0 ? y[k - 1] : 0;
    const d0 = r0 * (1 - a) + r1 * a, d1 = rm * (1 - a) + r0 * a;
    y[i] = ex[i] + g * ((1 - S) * d0 + S * d1);
  }
  // hollow pear-shaped body: air mode + top-plate modes, plus a nasal 1.1 kHz bump
  const b = new Float32Array(n);
  resonate(y, sr, [[105, 0.5, 0.05], [205, 0.7, 0.04], [385, 0.5, 0.025], [610, 0.35, 0.018], [1080, 0.3, 0.012], [2500, 0.12, 0.006]], b);
  const o = unit(y);
  mix(o, unit(b), body);
  dcblock(o, sr, 60);
  svf(o, sr, 'lp', 6500, 0.7);
  bus.add(unit(o), t, vel * 0.55, pan);
}

/** Oud tremolo (risha strokes at `rate` Hz) on one string. */
export function oudTrem(bus, s, t, f, dur, { vel = 0.6, pan = 0, rate = 12, swell = 0 } = {}) {
  const P = [];
  for (let tt = 0, k = 0; tt < dur; tt += (1 / rate) * s.rand(0.9, 1.1), k++) {
    const u = tt / dur;
    P.push([tt, (k & 1 ? 0.7 : 1) * (swell ? 0.5 + 0.5 * u : 1) * s.rand(0.85, 1)]);
  }
  oud(bus, s, t, f, { vel, pan, dur, plucks: P, t60: 1.2 });
}

/**
 * Reed voice. `track` = [[tRel, hz], ...] (portamento of `glide` seconds between entries).
 */
export function reed(bus, s, t, dur, track, { vel = 0.5, pan = 0, attack = 0.25, release = 0.45, vib = 0.0045, glide = 0.07, breath = 1, nasal = 1, swell = 0 } = {}) {
  const sr = s.sr, n = s.n(dur + release + 0.1);
  const T = typeof track === 'number' ? [[0, track]] : track;
  const fr = new Float32Array(n);
  const ph = s.rand(0, TAU), vr = s.rand(4.8, 5.6);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const tt = i / sr;
    while (j < T.length - 1 && tt >= T[j + 1][0]) j++;
    let f = T[j][1];
    if (j > 0) { const u = smooth((tt - T[j][0]) / glide); f = T[j - 1][1] * Math.pow(f / T[j - 1][1], u); }
    const since = tt - T[j][0];
    const d = vib * Math.min(1, Math.max(0, (since - 0.25) / 0.4));
    fr[i] = f * (1 + d * Math.sin(TAU * vr * tt + ph));
  }
  const v = osc(n, sr, fr, 'saw', s.rand(0, TAU));
  mix(v, osc(n, sr, fr, 'square', s.rand(0, TAU)), 0.45);
  // breath: noise coupled to the reed's own opening (rectified waveform)
  const br = white(n, s.r);
  for (let i = 0; i < n; i++) br[i] *= 0.6 + 0.4 * Math.max(0, v[i]);
  svf(br, sr, 'bp', 1900, 0.9);
  const o = new Float32Array(n);
  for (const [F, g, q] of [[640, 1, 3], [1280, 0.75 * nasal, 4], [2650, 0.35 * nasal, 5], [3700, 0.12, 6]]) mix(o, svf(copy(v), sr, 'bp', F, q), g);
  mix(o, unit(br), 0.07 * breath);
  svf(o, sr, 'lp', 5200, 0.7); svf(o, sr, 'hp', Math.min(fr[0] * 0.7, 300), 0.7);
  const wob = wander(n, sr, 2.5, s.r);
  const nd = s.n(dur);
  for (let i = 0; i < n; i++) {
    const tt = i / sr;
    let e = tt < attack ? Math.pow(tt / attack, 1.5) : 1;
    if (swell) e *= 0.55 + 0.45 * Math.min(1, tt / Math.max(0.01, dur));
    if (i > nd) e *= Math.exp(-(i - nd) / (release * sr) * 3);
    o[i] *= e * (1 + 0.06 * wob[i]);
  }
  bus.add(unit(o), t, vel * 0.4, pan);
}

const MEMBRANE = [1, 1.594, 2.136, 2.296, 2.653, 2.918, 3.156, 3.501];
/** Frame drum (bendir-like). kind: 'dum' (centre, deep) | 'tak' (rim). */
export function frame(bus, s, t, kind = 'dum', vel = 0.8, pan = 0) {
  const sr = s.sr, n = s.n(kind === 'dum' ? 1.4 : 0.45);
  const o = new Float32Array(n);
  if (kind === 'dum') {
    const f0 = hz('D2') * s.jit(1, 0.006); // tuned to the tonic: its Bessel partials land near Bb, Eb, G, Bb
    modal(o, sr, 0, MEMBRANE.map((r, i) => [f0 * r * s.jit(1, 0.01), [1, 0.55, 0.4, 0.3, 0.22, 0.16, 0.12, 0.08][i], [0.42, 0.2, 0.13, 0.11, 0.08, 0.065, 0.055, 0.045][i], s.rand(0, TAU)]), 1, 0.003);
    const palm = pink(s.n(0.05), s.r); envAD(palm, sr, 0.001, 0.012); svf(palm, sr, 'lp', 500, 0.7); mix(o, unit(palm), 0.45);
  } else {
    const f0 = hz('G4') * s.jit(1, 0.006); // rim partials near G, Eb, Eb
    modal(o, sr, 0, [[f0, 0.6, 0.05], [f0 * 1.59, 0.5, 0.035], [f0 * 2.3, 0.35, 0.025], [f0 * 3.15, 0.2, 0.015]], 1, 0.0008);
    const k = white(s.n(0.006), s.r); envAD(k, sr, 0.0001, 0.0012); svf(k, sr, 'hp', 1600, 0.7); mix(o, unit(k), 0.6);
  }
  // snare strings under the skin: noise gated by the membrane's motion
  const bz = white(n, s.r);
  for (let i = 0; i < n; i++) bz[i] *= Math.abs(o[i]);
  svf(bz, sr, 'bp', 2600, 0.6);
  mix(o, unit(bz), kind === 'dum' ? 0.18 : 0.3);
  dcblock(o, sr, 30);
  bus.add(unit(o), t, vel * (kind === 'dum' ? 0.85 : 0.45), pan);
}

/** Darbuka (goblet drum). kind: 'D' dum | 'T' tek | 'K' ka. */
export function darbuka(bus, s, t, kind = 'T', vel = 0.7, pan = 0) {
  const sr = s.sr;
  if (kind === 'D') {
    const n = s.n(0.9);
    const o = sweepSine(n, sr, hz('D3') * s.jit(1, 0.01), hz('A2') * s.jit(1, 0.005), 0.035, 0); // the dum settles on the fifth
    envAD(o, sr, 0.0015, 0.24);
    modal(o, sr, 0, [[hz('Bb3'), 0.25, 0.05], [hz('F#4'), 0.18, 0.035], [hz('C5'), 0.12, 0.025]], 1, 0.001);
    const sl = white(s.n(0.02), s.r); envAD(sl, sr, 0.0002, 0.004); svf(sl, sr, 'bp', 900, 0.8); mix(o, unit(sl), 0.25);
    bus.add(unit(o), t, vel * 0.8, pan);
    return;
  }
  const n = s.n(0.25), o = new Float32Array(n);
  const p = kind === 'K' ? 0.86 : 1;
  const k = white(s.n(0.006), s.r); envAD(k, sr, 0.00005, 0.0011); svf(k, sr, 'hp', 2400 * p, 0.7); mix(o, unit(k), 1);
  modal(o, sr, 0, [[hz('G6') * p * s.jit(1, 0.01), 0.35, 0.022], [hz('F#7') * p * s.jit(1, 0.01), 0.28, 0.013], [hz('D8') * p, 0.16, 0.008], [hz('D5') * p, 0.25, 0.012]], 1, 0.0002);
  dcblock(o, sr, 200);
  bus.add(unit(o), t, vel * (kind === 'K' ? 0.32 : 0.45), pan);
}

// ---- rhythm + melody helpers -------------------------------------------------------------------
// Traditional 4/4 patterns in eighths: [position, stroke, velocity]
const RHY = {
  maqsum: [[0, 'D', 1], [1, 'T', 0.8], [3, 'T', 0.75], [4, 'D', 0.9], [6, 'T', 0.8]],
  saidi: [[0, 'D', 1], [1, 'T', 0.8], [3, 'D', 0.85], [4, 'D', 0.95], [6, 'T', 0.8]],
  malfuf: [[0, 'D', 1], [3, 'T', 0.8], [6, 'T', 0.75]],
};
/** Play `bars` bars of pattern `name` from t0 with the eighth length `e8`; ka ghost notes fill the gaps. */
function groove(bus, s, name, t0, bars, e8, vel = 0.8, ghosts = 0.5) {
  for (let b = 0; b < bars; b++) {
    const used = new Set();
    for (const [pos, k, v] of RHY[name]) { darbuka(bus, s, t0 + (b * 8 + pos) * e8, k, vel * v, k === 'D' ? 0 : 0.25); used.add(pos); }
    if (ghosts > 0) for (let pos = 0; pos < 8; pos++) if (!used.has(pos)) darbuka(bus, s, t0 + (b * 8 + pos) * e8 + s.rand(-0.004, 0.006), 'K', vel * ghosts * s.rand(0.6, 1), -0.25);
  }
}

// The SIROCCO motif in beats: [start, length, note, slideFromNote?]
export const MOTIF = [[0, 0.5, 'D4'], [0.5, 1, 'A4'], [1.5, 0.25, 'Bb4'], [1.75, 0.25, 'A4'], [2, 0.5, 'G4'], [2.5, 0.5, 'F#4'], [3, 0.75, 'Eb4'], [3.75, 1.25, 'D4', 'Eb4']];
/** Play a phrase on the oud: each note rings until the next starts (+ overlap); slides honoured. */
function oudLine(bus, s, t0, beat, phrase, { vel = 0.7, pan = 0.15, oct = 0, tail = 0.6, last = 1.6 } = {}) {
  const sh = Math.pow(2, oct);
  phrase.forEach(([b, len, nn, from], i) => {
    const nxt = phrase[i + 1];
    const dur = nxt ? (nxt[0] - b) * beat + 0.05 : Math.max(len * beat, last);
    const f = hz(nn) * sh;
    oud(bus, s, t0 + b * beat, f, { vel: vel * (i === 0 ? 1 : s.rand(0.82, 1)), pan, dur: dur + (nxt ? 0 : tail), slide: from ? [hz(from) * sh, 0.09] : null });
  });
}
/** Chord on the low strings: notes array, optional root an octave down. */
function chord(bus, s, t, dur, notes, { vel = 0.5, attack = 0.3, fade = 0.4, voices = 6 } = {}) {
  notes.forEach((nn, i) => strings(bus, s, t, dur, hz(nn), vel, (i / Math.max(1, notes.length - 1) - 0.5) * 0.8, attack, fade, voices));
}

/** Stinger master: shorter hall than the menu, glued and peak-safe. */
const finish = (b, s, o = {}) => master(b, s, { wet: 0.26, t60: 2.2, ...o });

// ---- stingers ----------------------------------------------------------------------------------

/** Round start (~4.4 s): a gust, the motif in quick time on the oud, one deep hit, the drone holds. */
export function roundStart(s) {
  const b = new Bus(s, 4.6);
  riser(b, s, 0, 2.0, 0.5);
  reed(b, s, 0, 3.6, hz('D3'), { vel: 0.4, attack: 1.4, release: 0.8, vib: 0.002 });
  reed(b, s, 0.4, 3.2, hz('A3'), { vel: 0.22, attack: 1.2, release: 0.8, vib: 0.002, pan: 0.3 });
  frame(b, s, 0, 'dum', 0.45, -0.1);
  [1.0, 1.28, 1.52, 1.66, 1.78, 1.88].forEach((t, i) => frame(b, s, t, 'tak', 0.35 + i * 0.1, i & 1 ? 0.3 : -0.3));
  oudLine(b, s, 0.32, 0.3, MOTIF, { vel: 0.75, last: 1.4 });
  const T = 2.0;
  frame(b, s, T, 'dum', 1, 0); darbuka(b, s, T, 'D', 0.8); boom(b, s, T, 0.6);
  chord(b, s, T, 1.6, ['D2', 'A2', 'D3'], { vel: 0.55, attack: 0.03, fade: 0.6 });
  oudTrem(b, s, T, hz('A3'), 1.3, { vel: 0.35, pan: -0.25, rate: 13 });
  return finish(b, s);
}

/** Raiders win (~5.8 s): saidi groove, the motif at double time, a run, the Hijaz tonic triad. */
export function winRaiders(s) {
  const b = new Bus(s, 5.9);
  const e8 = 0.2585; // 116 bpm
  groove(b, s, 'saidi', 0, 1, e8, 0.95, 0.45);
  frame(b, s, 0, 'dum', 0.9); frame(b, s, 4 * e8, 'dum', 0.7);
  ['D2', 'D2', 'Eb2', 'D2', 'D2', 'D2', 'C2', 'D2'].forEach((nn, i) => spiccato(b, s, i * e8, hz(nn), 0.6, -0.2, 0.14));
  oudLine(b, s, 0, e8, MOTIF, { vel: 0.85, last: 0.3, tail: 0 });
  ['D4', 'Eb4', 'F#4', 'G4', 'A4', 'Bb4', 'C5'].forEach((nn, i) => oud(b, s, 5.0 * e8 + i * e8 * 0.42, hz(nn), { vel: 0.6 + i * 0.05, dur: 0.2, pan: 0.2 }));
  const T = 8 * e8;
  frame(b, s, T, 'dum', 1); darbuka(b, s, T, 'D', 1); boom(b, s, T, 0.9);
  chord(b, s, T, 2.4, ['D2', 'A2', 'D3', 'F#3', 'A3', 'D4'], { vel: 0.6, attack: 0.04, fade: 0.55 });
  reed(b, s, T, 2.6, [[0, hz('A4')], [0.35, hz('D5')]], { vel: 0.55, attack: 0.05, release: 0.9 });
  oudTrem(b, s, T, hz('D5'), 1.6, { vel: 0.45, pan: 0.3, rate: 14 });
  // tail fill: tek-tek-dum and a last open hit
  darbuka(b, s, T + 1.55, 'T', 0.7); darbuka(b, s, T + 1.68, 'T', 0.8); darbuka(b, s, T + 1.81, 'D', 0.9); frame(b, s, T + 1.81, 'dum', 0.7);
  return finish(b, s);
}

/** Wardens win (~6.2 s): stately cadence bVII - iv - I on the low strings, reed melody, slow drums. */
export function winWardens(s) {
  const b = new Bus(s, 6.4);
  const q = 0.714; // 84 bpm
  boom(b, s, 0, 0.6);
  frame(b, s, 0, 'dum', 0.85); frame(b, s, q, 'tak', 0.5, 0.3); frame(b, s, 2 * q, 'dum', 0.75); frame(b, s, 3 * q, 'tak', 0.5, -0.3);
  [3.4, 3.6, 3.75, 3.88].forEach((bt, i) => frame(b, s, bt * q, 'tak', 0.4 + i * 0.12, i & 1 ? 0.35 : -0.35));
  chord(b, s, 0, 2 * q, ['C2', 'C3', 'Eb3', 'G3'], { vel: 0.5, attack: 0.15, fade: 0 });
  chord(b, s, 2 * q, 2 * q, ['G1', 'G2', 'Bb2', 'D3'], { vel: 0.5, attack: 0.12, fade: 0 });
  reed(b, s, 0.05, 4 * q, [[0, hz('G4')], [q, hz('A4')], [2 * q, hz('Bb4')], [3.25 * q, hz('A4')], [3.6 * q, hz('G4')]], { vel: 0.55, attack: 0.18, glide: 0.09 });
  const T = 4 * q;
  frame(b, s, T, 'dum', 1); darbuka(b, s, T, 'D', 0.7); boom(b, s, T, 0.9);
  chord(b, s, T, 3.0, ['D2', 'A2', 'D3', 'F#3', 'A3'], { vel: 0.62, attack: 0.05, fade: 0.55 });
  reed(b, s, T, 3.0, [[0, hz('F#4')], [0.4, hz('A4')]], { vel: 0.6, attack: 0.05, release: 1.0 });
  ['D3', 'A3', 'D4', 'F#4', 'A4', 'D5'].forEach((nn, i) => oud(b, s, T + i * 0.075, hz(nn), { vel: 0.5 + i * 0.05, dur: 2.0 - i * 0.1, pan: -0.3 + i * 0.12 }));
  return finish(b, s, { t60: 2.6, wet: 0.3 });
}

/** MVP theme (~9.6 s at 100 bpm): maqsum groove, the motif, its answer, cadence and a flourish. */
export function mvp(s) {
  const b = new Bus(s, 9.8);
  const q = 0.6, e8 = q / 2, t0 = 0.6;
  riser(b, s, 0, t0, 0.45);
  [0.3, 0.42, 0.5, 0.56].forEach((t, i) => darbuka(b, s, t, 'T', 0.45 + 0.12 * i, i & 1 ? 0.3 : -0.3));
  groove(b, s, 'maqsum', t0, 3, e8, 0.8, 0.45);
  for (let k = 0; k < 3; k++) frame(b, s, t0 + k * 8 * e8, 'dum', 0.6);
  // harmony: D | Gm | Eb -> D
  chord(b, s, t0, 4 * q, ['D2', 'A2', 'D3', 'F#3'], { vel: 0.42, attack: 0.25, fade: 0 });
  chord(b, s, t0 + 4 * q, 4 * q, ['G2', 'D3', 'G3', 'Bb3'], { vel: 0.45, attack: 0.2, fade: 0 });
  chord(b, s, t0 + 8 * q, 2 * q, ['Eb2', 'Bb2', 'Eb3', 'G3'], { vel: 0.48, attack: 0.15, fade: 0 });
  chord(b, s, t0 + 10 * q, 2 * q, ['C2', 'G2', 'C3', 'Eb3'], { vel: 0.5, attack: 0.12, fade: 0 });
  oudLine(b, s, t0, q, MOTIF, { vel: 0.8, last: 0.5, tail: 0 });
  const ANSWER = [[0, 0.5, 'Bb4'], [0.5, 0.5, 'A4'], [1, 0.5, 'G4'], [1.5, 0.5, 'A4'], [2, 0.5, 'Bb4'], [2.5, 0.5, 'C5'], [3, 1, 'Bb4'], [4, 0.5, 'A4'], [4.5, 0.5, 'G4'], [5, 1, 'F#4', 'G4'], [6, 1.5, 'G4']];
  oudLine(b, s, t0 + 5 * q, q, ANSWER, { vel: 0.72, last: 0.8, tail: 0 });
  reed(b, s, t0 + 8 * q, 4 * q, [[0, hz('Bb4')], [q, hz('A4')], [2 * q, hz('G4')], [3 * q, hz('F#4')], [3.5 * q, hz('Eb4')]], { vel: 0.4, attack: 0.3, pan: -0.25 });
  const T = t0 + 12 * q;
  frame(b, s, T, 'dum', 1); darbuka(b, s, T, 'D', 1); boom(b, s, T, 0.9);
  chord(b, s, T, 2.0, ['D2', 'A2', 'D3', 'F#3', 'A3', 'D4'], { vel: 0.62, attack: 0.04, fade: 0.55 });
  reed(b, s, T, 2.0, hz('A4'), { vel: 0.5, attack: 0.04, release: 0.9 });
  // flourish: the full Hijaz scale up to D5, then a tremolo on it
  ['D4', 'Eb4', 'F#4', 'G4', 'A4', 'Bb4', 'C5'].forEach((nn, i) => oud(b, s, T - 0.42 + i * 0.06, hz(nn), { vel: 0.5 + i * 0.04, dur: 0.12, pan: 0.2 }));
  oudTrem(b, s, T, hz('D5'), 1.4, { vel: 0.5, pan: 0.2, rate: 14 });
  return finish(b, s);
}

/** Last ten seconds of the charge: quickening drums, a minor-second string cluster, a bending reed. */
export function charge10(s) {
  const b = new Bus(s, 10.3);
  let t = 0, k = 0;
  while (t < 9.85) {
    const u = t / 10;
    darbuka(b, s, t, k % 4 === 0 ? 'T' : 'K', 0.35 + 0.5 * u, k & 1 ? 0.35 : -0.35);
    if (k % 2 === 0) frame(b, s, t, k % 4 === 0 ? 'dum' : 'tak', 0.35 + 0.45 * u);
    t += 0.5 - 0.36 * Math.pow(u, 0.8); k++;
  }
  for (const [nn, pan] of [['D2', -0.4], ['Eb2', 0.4], ['A2', 0], ['Eb3', -0.2]]) strings(b, s, 0.5, 9.5, hz(nn), 0.45, pan, 6.5, 0, 4);
  // tremolo low strings on D
  for (let i = 0; i < 70; i++) spiccato(b, s, 3 + i * 0.1, hz(i & 1 ? 'D3' : 'Eb3'), 0.1 + 0.25 * (i / 70), 0.25, 0.08);
  reed(b, s, 1.0, 8.9, [[0, hz('D4')], [6.5, hz('Eb4')]], { vel: 0.3, attack: 3.5, release: 0.05, glide: 2.2, swell: 1 });
  riser(b, s, 4, 6.0, 0.7);
  const out = finish(b, s, { wet: 0.2, t60: 1.6 });
  // end on a cut, not a fade (the blast takes over)
  const cut = s.n(10.0), fl = s.n(0.04);
  for (const c of out) for (let i = cut; i < c.length; i++) c[i] *= Math.max(0, 1 - (i - cut) / fl);
  return out;
}

// ---- main-menu theme ------------------------------------------------------------------------------

/**
 * Seamless master for a loop: render `L` seconds of music plus its reverb tail, wrap the tail
 * back onto the head, gently compress. No fades: the last bar leads straight back into bar one.
 */
function masterLoop(bus, s, L, { wet = 0.34, t60 = 3.2 } = {}) {
  const sr = s.sr, n = bus.L.length, nL = s.n(L);
  const mono = new Float32Array(n);
  for (let i = 0; i < n; i++) mono[i] = (bus.L[i] + bus.R[i]) * 0.5;
  const [rl, rr] = fdn(mono, sr, { t60, damp: 4200, size: 1.5, predelay: 0.03, len: n / sr });
  const g = wet / Math.max(1e-9, peak(rl) + peak(rr));
  const out = [new Float32Array(nL), new Float32Array(nL)];
  [[bus.L, rl], [bus.R, rr]].forEach(([d, r], ch) => {
    const o = out[ch];
    for (let i = 0; i < n; i++) o[i % nL] += d[i] + r[i] * g; // wrap the tail over the start
    dcblock(o, sr, 25); biquad(o, sr, 'highshelf', 6000, 0.7, -4);
  });
  const lk = new Float32Array(nL);
  for (let i = 0; i < nL; i++) lk[i] = Math.max(Math.abs(out[0][i]), Math.abs(out[1][i]));
  const p = peak(lk) || 1;
  for (const c of out) { scale(c, 1 / p); compress(c, sr, -12, 1.8, 0.03, 0.6, 0.01); }
  return out;
}

/** Air bed: slow filtered-noise swells, like warm wind over the town. */
function airPad(bus, s, t, dur, vel = 0.3) {
  const sr = s.sr, n = s.n(dur);
  for (const pan of [-0.7, 0.7]) {
    const v = pink(n, s.r);
    const w = wander(n, sr, 0.12, s.r), w2 = wander(n, sr, 0.07, s.r);
    const fc = new Float32Array(n);
    for (let i = 0; i < n; i++) fc[i] = 500 + 380 * w2[i];
    svf(v, sr, 'bp', fc, 1.1);
    for (let i = 0; i < n; i++) { const u = i / n; v[i] *= (0.55 + 0.45 * w[i]) * Math.min(1, u * 8, (1 - u) * 8); }
    bus.add(unit(v), t, vel * 0.2, pan);
  }
}

/** Main-menu ambient theme: 72 s (24 bars of 4/4 at 80 bpm), seamless loop. */
export function menuTheme(s) {
  const L = 72, q = 0.75, bar = 4 * q, e8 = q / 2;
  const b = new Bus(s, L + 4.5);
  const at = (br, bt = 0) => br * bar + bt * q;
  // continuous drone (the loop seam is inside it): D2 + D3 on the reed, two overlapping halves
  for (const [t0, d] of [[0, 38], [36, 38]]) {
    reed(b, s, t0, d, hz('D3'), { vel: 0.2, attack: 3, release: 2.5, vib: 0.0015, nasal: 0.7, breath: 0.6 });
    reed(b, s, t0 + 0.5, d - 1, hz('A2'), { vel: 0.12, attack: 3, release: 2.5, vib: 0.001, nasal: 0.6, breath: 0.4, pan: 0.35 });
  }
  airPad(b, s, 0, L + 3, 0.6);
  // heartbeat frame drum: bars 1-4 and 21-24 sparse, denser in the middle
  for (let br = 0; br < 24; br++) {
    const mid = br >= 4 && br < 20;
    frame(b, s, at(br), 'dum', mid ? 0.45 : 0.32, -0.1);
    if (mid || br % 2 === 1) frame(b, s, at(br, 2.5), 'tak', 0.2, 0.3);
  }
  // A (bars 1-4): free oud taqsim
  const taqsim = [[1, 0, 'A3', null, 0.55], [1, 1.5, 'Bb3', 'A3', 0.45], [1, 2, 'A3', null, 0.5], [2, 0, 'D4', null, 0.6], [2, 1, 'Eb4', null, 0.45],
    [2, 1.5, 'F#4', 'Eb4', 0.5], [2, 2.5, 'G4', null, 0.45], [2, 3, 'F#4', null, 0.4], [3, 0, 'Eb4', 'F#4', 0.45], [3, 1.5, 'D4', 'Eb4', 0.5]];
  taqsim.forEach(([br, bt, nn, from, v], i) => {
    const nx = taqsim[i + 1];
    const dur = nx ? at(nx[0], nx[1]) - at(br, bt) + 0.1 : 3.5;
    oud(b, s, at(br, bt) + s.rand(-0.03, 0.03), hz(nn), { vel: v, dur, slide: from ? [hz(from), 0.12] : null, pan: 0.15 });
  });
  // B (bars 5-12): strings enter, darbuka malfuf, the motif and its answer
  const prog1 = [['D2', 'A2', 'D3', 'F#3'], ['Eb2', 'Bb2', 'Eb3', 'G3'], ['C2', 'G2', 'C3', 'Eb3'], ['D2', 'A2', 'D3', 'F#3']];
  prog1.forEach((c, i) => chord(b, s, at(4 + 2 * i), 2 * bar, c, { vel: 0.3 + 0.03 * i, attack: 1.2, fade: 0.2, voices: 3 }));
  groove(b, s, 'malfuf', at(6), 6, e8, 0.42, 0.25);
  oudLine(b, s, at(5), q, MOTIF, { vel: 0.62, last: 2.2 });
  const ANS = [[0, 1, 'F#4'], [1, 0.5, 'G4'], [1.5, 0.5, 'A4'], [2, 1, 'Bb4'], [3, 1, 'A4'], [4, 0.5, 'G4'], [4.5, 0.5, 'F#4'], [5, 1, 'G4'], [6, 2, 'A4']];
  oudLine(b, s, at(8), q, ANS, { vel: 0.55, last: 2.5 });
  // C (bars 13-20): peak — the reed takes the motif (broadened), oud tremolo counter-line, maqsum
  const prog2 = [['G1', 'G2', 'D3', 'Bb3'], ['D2', 'A2', 'D3', 'F#3'], ['C2', 'G2', 'Eb3', 'C4'], ['D2', 'A2', 'F#3', 'D4']];
  prog2.forEach((c, i) => chord(b, s, at(12 + 2 * i), 2 * bar, c, { vel: 0.38, attack: 0.9, fade: 0.15, voices: 3 }));
  groove(b, s, 'maqsum', at(12), 8, e8, 0.5, 0.3);
  const reedMotif = MOTIF.map(([bt, , nn]) => [bar + bt * q * 1.5, hz(nn)]);
  reed(b, s, at(12), 9.5, [[0, hz('A3')], ...reedMotif], { vel: 0.33, attack: 0.8, glide: 0.12, pan: -0.2 });
  [[14, 'A4', 3], [15, 'Bb4', 2], [15.67, 'A4', 1.5], [16, 'G4', 3], [17, 'F#4', 2], [17.67, 'G4', 1.6], [18, 'D4', 5]].forEach(([br, nn, d]) => oudTrem(b, s, at(br), hz(nn), d, { vel: 0.3, pan: 0.25, rate: 11, swell: 1 }));
  oudLine(b, s, at(19), q, [[0, 0.5, 'A3'], [0.5, 0.5, 'D4'], [1, 1, 'Eb4'], [2, 2, 'D4', 'Eb4']], { vel: 0.5, last: 3 });
  // D (bars 21-24): thin out back to the drone; one low string swell to hand over to bar 1
  chord(b, s, at(20), 3 * bar, ['D2', 'A2'], { vel: 0.25, attack: 2.5, fade: 0.8, voices: 3 });
  oud(b, s, at(22), hz('A3'), { vel: 0.4, dur: 3, pan: 0.15 });
  oud(b, s, at(23, 2), hz('D4'), { vel: 0.35, dur: 2.5, slide: [hz('Eb4'), 0.15], pan: 0.15 });
  return masterLoop(b, s, L);
}
