// SIROCCO identity checks + demo WAVs for tools/audiotest.mjs (we can't listen, so we measure).
//   music     durations, Hijaz modality (chroma), menu loop seam, oud tuning
//   charge    cadence shape (not a linear beep train), pulse is not a pure tone, plant has no keypad tones
//   makers    each maker's family transform moves its guns the intended way (A/B with/without it)
//   guns      every gun is distinct from every other (feature distance)
//   surfaces  each new footstep set differs from the set it would otherwise fall back to
//   ambience  loops seamless, market babble has no speech-rate modulation or consonant band, IRs differ
// Writes: sirocco_demo.wav (stingers + MVP + a full 40 s charge), sirocco_menu_theme.wav (loop + seam),
//         qasr_ambience.wav (a 30 s walk through the soundscape).
import path from 'node:path';
import { S, hashStr } from '../src/audio/synth/dsp.js';
import { renderSound, soundDef } from '../src/audio/synth/catalog.js';
import { gunshot, gunParams, GUN_DEFS, MAKER_OF } from '../src/audio/synth/guns.js';
import { oud, HIJAZ_PCS } from '../src/audio/synth/sirocco.js';
import { Bus, hz } from '../src/audio/synth/music.js';
import { chargeSchedule, chargeCadence, FINAL_LEAD } from '../src/audio/charge.js';
import { fft, stats, writeWav, truePeak, loudness, mono } from './audio_analyze.mjs';

const db = (v) => 20 * Math.log10(Math.max(1e-12, v));
const cache = new Map();
const R = (n) => { if (!cache.has(n)) cache.set(n, renderSound(n)); return cache.get(n); };

/** Power spectrum of x[t0..t1] (Hann), N = 2^k >= window. */
function spec(x, sr, t0 = 0, t1 = x.length / sr, N = 8192) {
  const a = Math.round(t0 * sr), L = Math.min(N, Math.round((t1 - t0) * sr));
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < L; i++) re[i] = (x[a + i] || 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / L));
  fft(re, im);
  const p = new Float64Array(N / 2);
  for (let k = 0; k < N / 2; k++) p[k] = re[k] * re[k] + im[k] * im[k];
  return { p, df: sr / N };
}
/** Long-term averaged spectrum (Welch). */
function ltas(x, sr, N = 16384) {
  const p = new Float64Array(N / 2);
  for (let off = 0; off + N <= x.length; off += N / 2) { const s = spec(x, sr, off / sr, (off + N) / sr, N); for (let k = 0; k < p.length; k++) p[k] += s.p[k]; }
  return { p, df: sr / N };
}
const frac = (s, f0, f1) => { let a = 0, t = 0; for (let k = 1; k < s.p.length; k++) { const f = k * s.df; t += s.p[k]; if (f >= f0 && f < f1) a += s.p[k]; } return a / Math.max(1e-30, t); };
const peaky = (s, f0, f1) => { let mx = 0, m = 0, n = 0; for (let k = 1; k < s.p.length; k++) { const f = k * s.df; if (f >= f0 && f < f1) { mx = Math.max(mx, s.p[k]); m += s.p[k]; n++; } } return mx / Math.max(1e-30, m / n); };
/** Fraction of 140-1500 Hz energy that falls on D Hijaz pitch classes (+-35 cents). */
function hijazFraction(x, sr) {
  const s = ltas(x, sr);
  let inS = 0, tot = 0;
  for (let k = 1; k < s.p.length; k++) {
    const f = k * s.df;
    if (f < 140 || f > 1500) continue;
    const midi = 69 + 12 * Math.log2(f / 440), pc = ((Math.round(midi) % 12) + 12) % 12, off = Math.abs(midi - Math.round(midi));
    tot += s.p[k];
    if (off < 0.35 && HIJAZ_PCS.includes(pc)) inS += s.p[k];
  }
  return inS / Math.max(1e-30, tot);
}
/**
 * Note salience by iterative harmonic peeling (Klapuri-style): semitone power map from the LTAS,
 * repeatedly take the note whose harmonics (1..6) carry the most power, record it, remove its
 * harmonics, so overtones (A's 3rd harmonic is an E) are not mistaken for notes. -> pc weights.
 */
function noteSalience(x, sr, picks = 24) {
  const s = ltas(x, sr), P = new Float64Array(128);
  for (let k = 1; k < s.p.length; k++) { const f = k * s.df; if (f < 60 || f > 5000) continue; const m = Math.round(69 + 12 * Math.log2(f / 440)); if (m >= 0 && m < 128) P[m] += s.p[k]; }
  const H = [0, 12, 19, 24, 28, 31], W = [1, 0.8, 0.65, 0.55, 0.45, 0.4];
  const pc = new Float64Array(12);
  for (let it = 0; it < picks; it++) {
    let best = -1, bs = 0;
    for (let m = 38; m <= 86; m++) { let v = 0; for (let h = 0; h < H.length; h++) v += W[h] * (P[m + H[h]] || 0); if (v > bs) { bs = v; best = m; } }
    if (best < 0 || bs <= 0) break;
    pc[best % 12] += bs;
    for (let h = 0; h < H.length; h++) P[best + H[h]] *= h === 0 ? 0 : 0.35;
  }
  const tot = pc.reduce((a, b) => a + b, 0) || 1;
  return Array.from(pc, (v) => v / tot);
}
/** Energy on pitch classes `pcs` (+-35 cents), as a fraction of 140-1500 Hz energy. */
function scaleFraction(x, sr, pcs) {
  const s = ltas(x, sr);
  let inS = 0, tot = 0;
  for (let k = 1; k < s.p.length; k++) {
    const f = k * s.df;
    if (f < 140 || f > 1500) continue;
    const midi = 69 + 12 * Math.log2(f / 440), pc = ((Math.round(midi) % 12) + 12) % 12, off = Math.abs(midi - Math.round(midi));
    tot += s.p[k];
    if (off < 0.35 && pcs.includes(pc)) inS += s.p[k];
  }
  return inS / Math.max(1e-30, tot);
}
/** Autocorrelation pitch: first lag whose normalised correlation is within 10% of the best. */
function pitchOf(x, sr, a, b, fmin = 70, fmax = 1200) {
  const r = [];
  for (let L = Math.floor(sr / fmax); L < sr / fmin; L++) { let s = 0, e1 = 0, e2 = 0; for (let i = a; i < b; i++) { s += x[i] * x[i + L]; e1 += x[i] * x[i]; e2 += x[i + L] * x[i + L]; } r.push([L, s / Math.sqrt(e1 * e2 + 1e-12)]); }
  const best = Math.max(...r.map((v) => v[1]));
  for (let i = 1; i < r.length - 1; i++) if (r[i][1] > 0.9 * best && r[i][1] >= r[i - 1][1] && r[i][1] >= r[i + 1][1]) {
    const [y0, y1, y2] = [r[i - 1][1], r[i][1], r[i + 1][1]], d = 0.5 * (y0 - y2) / (y0 - 2 * y1 + y2 || 1);
    return sr / (r[i][0] + d);
  }
  return 0;
}
/** Loop seam: the jump across the wrap vs the typical sample-to-sample step, and level continuity. */
function seam(ch, sr) {
  const n = ch.length;
  let st = 0; for (let i = 1; i < n; i++) st += Math.abs(ch[i] - ch[i - 1]); st /= n - 1;
  const jump = Math.abs(ch[0] - ch[n - 1]);
  // level continuity: median of 50 ms frames over 2 s either side (robust to a downbeat on bar one)
  const f = Math.round(0.05 * sr), w = Math.round(2 * sr);
  const med = (a, b) => { const v = []; for (let i = a; i + f <= b; i += f) { let s = 0; for (let j = i; j < i + f; j++) s += ch[j] * ch[j]; v.push(Math.sqrt(s / f)); } v.sort((p, q) => p - q); return v[v.length >> 1]; };
  return { jumpRatio: jump / Math.max(1e-9, st), levelDb: db(med(n - w, n)) - db(med(0, w)) };
}
/** Envelope modulation depth at speech syllable rates (2-8 Hz) relative to the mean envelope. */
function syllabicModulation(x, sr) {
  const hop = Math.round(sr / 200), env = [];
  for (let i = 0; i + hop <= x.length; i += hop) { let s = 0; for (let j = i; j < i + hop; j++) s += x[j] * x[j]; env.push(Math.sqrt(s / hop)); }
  const m = env.reduce((a, b) => a + b, 0) / env.length;
  const N = 1 << Math.floor(Math.log2(env.length)), re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < N; i++) re[i] = (env[i] - m) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
  fft(re, im);
  let band = 0;
  for (let k = 1; k < N / 2; k++) { const f = k * 200 / N; if (f >= 2 && f <= 8) band += (re[k] * re[k] + im[k] * im[k]); }
  return Math.sqrt(2 * band) / (N * 0.5) / m;
}
/** Schroeder T30-style decay time from an IR (mono sum). */
function t60Of(chs, sr) {
  const x = mono(chs), n = x.length, e = new Float64Array(n);
  let acc = 0; for (let i = n - 1; i >= 0; i--) { acc += x[i] * x[i]; e[i] = acc; }
  const d = (i) => 10 * Math.log10(e[i] / e[0] + 1e-30);
  let i5 = 0, i35 = n - 1;
  for (let i = 0; i < n; i++) { if (d(i) <= -5 && !i5) i5 = i; if (d(i) <= -35) { i35 = i; break; } }
  return (i35 - i5) / sr * 2;
}

// ---- gun features ---------------------------------------------------------------------------------
function makerFeatures(k, maker, V = 3) {
  const P = gunParams(k, { maker });
  const o = { rattle: 0, dec: 0, ring: 0, tube: 0, snap: 0, cen: 0 };
  for (let v = 0; v < V; v++) {
    const x = gunshot(new S(48000, hashStr(k) + v * 7919), P, 'close')[0];
    const st = stats([x], 48000);
    o.cen += st.centroid150Hz / V; o.dec += st.decay40Ms / V;
    o.rattle += frac(spec(x, 48000, 0.02, 0.12), 2000, 5000) / V;
    o.ring += peaky(spec(x, 48000, 0.01, 0.16), 800, 5000) / V;
    o.tube += frac(spec(x, 48000, 0, 0.08), 900, 1350) / V;
    o.snap += frac(spec(x, 48000, 0, 0.012, 1024), 4500, 9500) / V;
  }
  return o;
}

export function siroccoChecks({ table: T, check, OUT }) {
  console.log('\n== SIROCCO: music ==');
  const DUR = { music_round_start: [3, 5], music_win_raiders: [4.5, 7], music_win_wardens: [4.5, 7], music_mvp: [8, 11], music_charge10: [9.8, 10.6], music_menu: [60, 90] };
  for (const [n, [a, b]] of Object.entries(DUR)) {
    const r = R(n), d = r.vars[0][0].length / r.sr;
    check(d >= a && d <= b, `${n} lasts ${d.toFixed(1)} s (${a}-${b})`);
  }
  for (const n of ['music_round_start', 'music_win_raiders', 'music_win_wardens', 'music_mvp', 'music_menu']) {
    const r = R(n), x = mono(r.vars[0]);
    // notes found by harmonic peeling; D Hijaz and D major share D F# G A, so also compare the
    // degrees that tell them apart: Eb Bb C (Hijaz) vs E B C# (major)
    const sal = noteSalience(x, r.sr), sum = (pcs) => pcs.reduce((a, p) => a + sal[p], 0);
    const hj = sum(HIJAZ_PCS), own = sum([3, 10, 0]), maj = sum([4, 11, 1]);
    check(hj > 0.8 && own > 1.5 * maj, `${n}: ${(hj * 100).toFixed(0)}% of note salience on D Hijaz degrees; Hijaz-only Eb/Bb/C ${(own * 100).toFixed(1)}% vs major-only E/B/C# ${(maj * 100).toFixed(1)}%`);
    const tp = db(truePeak(r.vars[0]));
    check(tp < 0, `${n}: true peak ${tp.toFixed(2)} dBFS`);
  }
  {
    const r = R('music_menu'), sm = r.vars[0].map((c) => seam(c, r.sr));
    const worst = sm.reduce((a, s) => (s.jumpRatio > a.jumpRatio ? s : a));
    check(worst.jumpRatio < 6 && Math.abs(worst.levelDb) < 3, `menu theme loops seamlessly (wrap jump ${worst.jumpRatio.toFixed(1)}x a typical step, level ${worst.levelDb.toFixed(1)} dB across the seam)`);
    check(soundDef('music_menu').loop, 'menu theme is a loop in the catalog');
  }
  {
    const s = new S(48000, 5), cents = [];
    for (const nn of ['D3', 'A3', 'D4', 'Eb4', 'F#4', 'A4', 'Bb4', 'D5']) {
      const b = new Bus(s, 1.2); oud(b, s, 0, hz(nn), { vel: 0.8, dur: 1 });
      cents.push(Math.round(1200 * Math.log2(pitchOf(b.L, 48000, 4800, 9600) / hz(nn))));
    }
    check(cents.every((c) => Math.abs(c) <= 12), `Karplus-Strong oud in tune across two octaves (cents off: ${cents.join(', ')})`);
  }

  console.log('\n== SIROCCO: breach charge ==');
  const sch = chargeSchedule(40);
  const lubs = sch.filter((e) => e.kind === 'lub'), dubs = sch.filter((e) => e.kind === 'dub'), hots = sch.filter((e) => e.kind === 'hot');
  const hotGaps = hots.slice(1).map((e, i) => e.t - hots[i].t);
  check(lubs.length === dubs.length && lubs.length > 10, `heartbeat phase: ${lubs.length} lub-dub pairs before the last 10 s`);
  check(hotGaps.every((g, i) => i === 0 || g <= hotGaps[i - 1] + 1e-9) && hotGaps[0] > 0.35 && hotGaps[hotGaps.length - 1] < 0.13, `last 10 s: ${hots.length} pulses, gaps shrink ${hotGaps[0].toFixed(2)} -> ${hotGaps[hotGaps.length - 1].toFixed(2)} s, pitch x${hots[hots.length - 1].pitch.toFixed(2)}`);
  check(Math.abs(sch[sch.length - 1].t - (40 - FINAL_LEAD)) < 1e-6, `charge_final starts ${FINAL_LEAD} s before the blast`);
  // a CS-style fuse is one beep per interval shrinking linearly 1 s -> 0.15 s; ours differs in kind at every stage
  const at30 = chargeCadence(30), at15 = chargeCadence(15);
  check(at30.double && at15.double && Math.abs(at30.interval - (0.1 + 0.9 * 30 / 40)) > 0.5, `cadence is our own: double pulse every ${at30.interval} s at 30 s left (a linear beep train would be one beep per ${(0.1 + 0.9 * 30 / 40).toFixed(2)} s)`);
  for (const n of ['charge_pulse', 'charge_pulse_hot']) {
    const r = R(n), s = spec(mono(r.vars[0]), r.sr, 0, Math.min(0.2, r.vars[0][0].length / r.sr), 16384);
    // in the band a beep would live in (300 Hz - 8 kHz) no single partial dominates
    let mx = 0, tot = 0;
    for (let k = 3; k < s.p.length - 1; k++) { const f = k * s.df; if (f < 300 || f > 8000) continue; tot += s.p[k]; mx = Math.max(mx, s.p[k] + s.p[k - 1] + s.p[k + 1]); }
    check(mx / tot < 0.3, `${n} is not a pure-tone beep (largest partial above 300 Hz holds ${(100 * mx / tot).toFixed(0)}% of that band)`);
  }
  {
    const r = R('charge_plant'), s = spec(mono(r.vars[0]), r.sr, 0, 3.2, 262144);
    let kp = 0; for (const f of [1209, 1336, 1477, 1633, 697, 770, 852, 941]) kp += frac(s, f - 12, f + 12);
    check(kp < 0.04, `plant sequence has no keypad tones (${(kp * 100).toFixed(1)}% of energy near DTMF frequencies)`);
    const f = R('charge_final'), x = mono(f.vars[0]), sr = f.sr;
    const rmsW = (a, b) => { let q = 0; for (let i = Math.round(a * sr); i < Math.round(b * sr); i++) q += x[i] * x[i]; return Math.sqrt(q / ((b - a) * sr)); };
    check(rmsW(0.85, 0.98) > 4 * rmsW(0.1, 0.25), `charge_final inhales: ${db(rmsW(0.85, 0.98) / rmsW(0.1, 0.25)).toFixed(1)} dB swell into the blast`);
  }

  console.log('\n== SIROCCO: weapon makers (A/B: each gun with vs without its maker family) ==');
  const agg = {};
  for (const k of Object.keys(GUN_DEFS)) {
    const m = MAKER_OF[k];
    if (!m) { check(false, `${k} has no maker`); continue; }
    const a = makerFeatures(k, false), b = makerFeatures(k, true);
    (agg[m] ||= []).push(Object.fromEntries(Object.keys(a).map((f) => [f, b[f] / a[f]])));
  }
  const avg = {};
  for (const [m, rs] of Object.entries(agg)) {
    avg[m] = Object.fromEntries(Object.keys(rs[0]).map((f) => [f, rs.reduce((s, r) => s + r[f], 0) / rs.length]));
    console.log(`   ${m.padEnd(8)} (${rs.length} guns) ` + Object.entries(avg[m]).map(([f, v]) => `${f} x${v.toFixed(2)}`).join('  '));
  }
  const top = (f) => Object.entries(avg).sort((x, y) => y[1][f] - x[1][f])[0][0];
  check(avg.atlas.rattle > 1.2 && top('rattle') === 'atlas', `Atlas is the rough one: rattle/crackle band x${avg.atlas.rattle.toFixed(2)} (most of any maker)`);
  check(avg.kestrel.dec < 0.95 && avg.kestrel.snap > 1.1 && avg.kestrel.ring < 1, `Kestrel is tight and sharp: decay x${avg.kestrel.dec.toFixed(2)}, polymer snap x${avg.kestrel.snap.toFixed(2)}, ring x${avg.kestrel.ring.toFixed(2)}`);
  check(avg.ferro.ring > 1.6 && top('ring') === 'ferro', `Ferro rings: receiver ring peakiness x${avg.ferro.ring.toFixed(2)}`);
  check(avg.ondra.tube > 1.4 && top('tube') === 'ondra', `Ondra is sculpted: 0.9-1.35 kHz 'tube' band x${avg.ondra.tube.toFixed(2)}`);

  console.log('\n== SIROCCO: every gun distinct ==');
  {
    const guns = Object.keys(T).filter((n) => /^weapon_.*_fire$/.test(n) && T[n].bands);
    const vec = (s) => [Math.log(s.centroid150Hz), Math.log(s.centroidHz), Math.log(Math.max(20, s.decay40Ms)), ...Object.values(s.bands).map((v) => v / 25)];
    let best = Infinity, pair = '';
    for (let i = 0; i < guns.length; i++) for (let j = i + 1; j < guns.length; j++) {
      const a = vec(T[guns[i]]), b = vec(T[guns[j]]);
      const d = Math.sqrt(a.reduce((s, v, k) => s + (v - b[k]) ** 2, 0));
      if (d < best) { best = d; pair = `${guns[i]} / ${guns[j]}`; }
    }
    check(best > 0.05, `closest pair of guns still differs (feature distance ${best.toFixed(3)}: ${pair})`);
  }

  console.log('\n== SIROCCO: new surfaces ==');
  for (const [nw, old] of [['stone', 'concrete'], ['stone_polished', 'tile'], ['zellige', 'tile'], ['stone_wet', 'concrete'], ['puddle', 'stone_wet'], ['rug', 'dirt'], ['cedar', 'wood']]) {
    const a = T[`footstep_${nw}`], b = T[`footstep_${old}`];
    if (!a || !b) { check(false, `footstep_${nw} rendered`); continue; }
    const d = Object.keys(a.bands).reduce((s, k) => s + Math.abs(a.bands[k] - b.bands[k]), 0);
    check(d > 15 || Math.abs(Math.log(a.centroidHz / b.centroidHz)) > 0.2, `footstep_${nw} differs from ${old} (band shift ${d} pts, centroid ${b.centroidHz} -> ${a.centroidHz} Hz)`);
  }

  console.log('\n== SIROCCO: Qasr ambience ==');
  // stationary beds must also hold their level across the wrap; intermittent ones (drip, awning) only must not click
  for (const [n, steady] of [['amb_gust', 1], ['amb_market', 1], ['amb_room_souk', 1], ['amb_generator', 1], ['amb_drip', 0], ['amb_awning', 0], ['charge_disarm', 0]]) {
    const r = R(n), sm = seam(r.vars[0][0], r.sr);
    check(sm.jumpRatio < 6 && (!steady || Math.abs(sm.levelDb) < 3), `${n} loop seam (jump ${sm.jumpRatio.toFixed(1)}x a typical step${steady ? `, level ${sm.levelDb.toFixed(1)} dB` : ''})`);
  }
  {
    const r = R('amb_market'), x = r.vars[0][0];
    const mod = syllabicModulation(x, r.sr), cons = frac(ltas(x, r.sr), 3000, 8000);
    check(mod < 0.35 && cons < 0.03, `market murmur is unintelligible: syllable-rate modulation ${mod.toFixed(2)} (a single talker is ~0.6+), ${(cons * 100).toFixed(1)}% energy in the 3-8 kHz consonant band`);
    const ts = t60Of(R('ir_souk').vars[0], 48000), tc = t60Of(R('ir_court').vars[0], 48000);
    const sk = ltas(mono(R('ir_souk').vars[0]), 48000), ck = ltas(mono(R('ir_court').vars[0]), 48000);
    check(ts > 1.4 * tc && frac(ck, 3000, 12000) > 2 * frac(sk, 3000, 12000), `covered souk (T60 ${ts.toFixed(2)} s, dark) vs open courtyard (T60 ${tc.toFixed(2)} s, bright flutter)`);
  }

  writeDemos(OUT);
}

// ---- demo WAVs -------------------------------------------------------------------------------------
const SR = 48000;
const up = (c, sr, rate = 1) => {
  const k0 = sr / SR * rate;
  const o = new Float32Array(Math.floor(c.length / k0));
  for (let i = 0; i < o.length; i++) { const x = i * k0, k = Math.floor(x), f = x - k; o[i] = (c[k] || 0) * (1 - f) + (c[k + 1] || 0) * f; }
  return o;
};
function place(L, Rr, name, t, { gain = 1, pan = 0, variant = 0, rate = 1, dur = null } = {}) {
  const r = R(name), chs = r.vars[variant % r.vars.length].map((c) => up(c, r.sr, rate));
  const a = Math.round(t * SR), gl = gain * Math.cos((pan + 1) * Math.PI / 4), gr = gain * Math.sin((pan + 1) * Math.PI / 4);
  const n = dur ? Math.min(chs[0].length, Math.round(dur * SR)) : chs[0].length;
  for (let i = 0; i < n && a + i < L.length; i++) { L[a + i] += chs[0][i] * gl; Rr[a + i] += (chs[1] || chs[0])[i] * gr; }
}
function loopInto(L, Rr, name, t0, t1, { gain = 1, pan = 0 } = {}) {
  const r = R(name), chs = r.vars[0].map((c) => up(c, r.sr)), n = chs[0].length;
  const gl = gain * Math.cos((pan + 1) * Math.PI / 4), gr = gain * Math.sin((pan + 1) * Math.PI / 4);
  const a = Math.round(t0 * SR), b = Math.round(t1 * SR), fade = Math.round(1.5 * SR);
  for (let i = a; i < b && i < L.length; i++) {
    const e = Math.min(1, (i - a) / fade, (b - i) / fade);
    L[i] += chs[0][(i - a) % n] * gl * e; Rr[i] += (chs[1] || chs[0])[(i - a) % n] * gr * e;
  }
}
const dBg = (d) => Math.pow(10, d / 20);
function finish(L, Rr, file) {
  const tp = truePeak([L, Rr]), g = dBg(-1.5) / Math.max(1e-9, tp);
  for (const c of [L, Rr]) for (let i = 0; i < c.length; i++) c[i] *= g;
  writeWav(file, [L, Rr], SR);
  const lu = loudness([L, Rr], SR);
  console.log(`   wrote ${file} (${(L.length / SR).toFixed(1)} s, ${lu.integrated} LUFS, true peak ${db(truePeak([L, Rr])).toFixed(2)} dBFS)`);
}

function writeDemos(OUT) {
  console.log('\n== SIROCCO demo WAVs ==');
  // 1. stingers, MVP theme, then a whole 40 s breach charge with its tension cue and the blast
  {
    const plantAt = 27, timer = 40, armAt = plantAt + 3.3, blast = armAt + timer, total = blast + 5;
    const L = new Float32Array(Math.round(total * SR)), Rr = new Float32Array(L.length);
    let t = 0.3;
    for (const n of ['music_round_start', 'music_win_raiders', 'music_win_wardens', 'music_mvp']) { place(L, Rr, n, t, { gain: dBg(-10) }); t += R(n).vars[0][0].length / R(n).sr + 0.6; }
    loopInto(L, Rr, 'amb_wind', plantAt - 1, total, { gain: dBg(-21) });
    place(L, Rr, 'charge_plant', plantAt, { gain: dBg(-9), pan: 0.2 });
    place(L, Rr, 'charge_arm', armAt, { gain: dBg(-6), pan: 0.2 });
    for (const e of chargeSchedule(timer)) {
      const at = armAt + e.t;
      if (e.kind === 'final') place(L, Rr, 'charge_final', at, { gain: dBg(-2), pan: 0.2 });
      else if (e.kind === 'hot') place(L, Rr, 'charge_pulse_hot', at, { gain: dBg(-4) * (e.accent ? 1 : 0.72), pan: 0.2, rate: e.pitch });
      else place(L, Rr, 'charge_pulse', at, { gain: dBg(-4) * (e.kind === 'dub' ? 0.8 : 1), pan: 0.2, rate: e.pitch, variant: e.kind === 'dub' ? 1 : 0 });
    }
    place(L, Rr, 'music_charge10', blast - 10, { gain: dBg(-13) });
    place(L, Rr, 'bomb_explode', blast, { gain: dBg(3), pan: 0.2 });
    finish(L, Rr, path.join(OUT, 'sirocco_demo.wav'));
    console.log(`   timeline: 0.3 s round start | raiders win | wardens win | MVP | ${plantAt} s plant | ${armAt.toFixed(1)} s arm | lub-dub to ${(blast - 20).toFixed(1)} s | quicker to ${(blast - 10).toFixed(1)} s | hot pulses + tension cue | ${blast.toFixed(1)} s blast`);
  }
  // 2. the menu theme: the whole loop, then its first 12 s again so the seam can be heard
  {
    const r = R('music_menu'), chs = r.vars[0].map((c) => up(c, r.sr)), n = chs[0].length, extra = 12 * SR;
    const L = new Float32Array(n + extra), Rr = new Float32Array(n + extra);
    for (let i = 0; i < L.length; i++) { L[i] = chs[0][i % n]; Rr[i] = chs[1][i % n]; }
    finish(L, Rr, path.join(OUT, 'sirocco_menu_theme.wav'));
  }
  // 3. a 30 s pass through Qasr: open lane -> past the market and awnings -> into the covered souk -> the dripping pipe
  {
    const total = 30, L = new Float32Array(total * SR), Rr = new Float32Array(L.length);
    loopInto(L, Rr, 'amb_wind', 0, 18, { gain: dBg(-21) });
    loopInto(L, Rr, 'amb_wind', 16, total, { gain: dBg(-27) });
    loopInto(L, Rr, 'amb_gust', 0, 10, { gain: dBg(-24), pan: -0.4 });
    loopInto(L, Rr, 'amb_generator', 0, 14, { gain: dBg(-32), pan: 0.7 });
    loopInto(L, Rr, 'amb_awning', 5, 17, { gain: dBg(-22), pan: 0.5 });
    loopInto(L, Rr, 'amb_market', 6, total, { gain: dBg(-21), pan: -0.2 });
    loopInto(L, Rr, 'amb_room_souk', 15, total, { gain: dBg(-24) });
    loopInto(L, Rr, 'amb_drip', 21, total, { gain: dBg(-18), pan: 0.45 });
    place(L, Rr, 'amb_swifts', 2, { gain: dBg(-24), pan: 0.3 });
    place(L, Rr, 'amb_pigeon', 4.5, { gain: dBg(-22), pan: -0.6 });
    place(L, Rr, 'amb_wings', 8, { gain: dBg(-22), pan: -0.5 });
    place(L, Rr, 'amb_pigeon', 11, { gain: dBg(-24), pan: 0.6, variant: 1 });
    place(L, Rr, 'amb_swifts', 13, { gain: dBg(-27), pan: -0.3, variant: 1 });
    let t = 15.5; for (let k = 0; k < 10; k++, t += 0.52) place(L, Rr, k < 5 ? 'footstep_stone_polished' : 'footstep_puddle', t + (k > 4 ? 5 : 0), { gain: dBg(-14), variant: k % 6 });
    finish(L, Rr, path.join(OUT, 'qasr_ambience.wav'));
  }
}
