// Gunshot synthesis. Each shot is built from physically-motivated layers:
//   crack  (supersonic N-wave / muzzle transient, 1-3 ms broadband)
//   blast  (Friedlander muzzle-blast pressure pulse)
//   body   (pitched-down noise with a collapsing lowpass) + bark formants (weapon character)
//   thump  (low sine with a fast pitch drop: the chest punch)
//   mech   (bolt carrier / slide clank)
//   early  (discrete slapbacks off nearby walls) + tail (rolling diffuse decay)
// Modes: 'close' (mono, 3D), 'stereo' (local player 2D), 'far' (mono, >~1000u).
import { S, white, pink, svf, biquad, modal, mix, copy, softclip, dcblock, fadeOut, envAD, wander, TAU, sweepSine, scale, peak, compress } from './dsp.js';

const unit = (x) => { const p = peak(x); return p > 1e-9 ? scale(x, 1 / p) : x; };
import { clack, burst, rattle } from './mech.js';

const BASE = {
  pitch: 1,
  crack: 0.8, crackHP: 2200, crackDec: 0.0011,
  nwave: 0.55,             // supersonic bullet N-wave, offset from the muzzle blast
  ground: 1,               // ground-reflection comb (shooter height -> 1-3 ms echo)
  ring: 0.18, ringF: 1900, // receiver / barrel ring (short inharmonic partials)
  rattle: 0, spring: 0, springF: 2900,
  sizzle: 0.65, sizzleHP: 2200, sizzleDec: 0.014,
  comp: 1, tailHP: 150, cluster: 0.5, clusterLen: 0.045,
  blast: 0.9, blastT: 0.0022, blastLP: 4000,
  body: 0.8, bodyDec: 0.042, bodyLP: [7500, 2000], bodyTau: 0.028,
  bark: 0.45, barkF: 600, barkQ: 2, barkDec: 0.035,
  bark2: 0.2, bark2F: 1800, bark2Q: 2.5,
  thump: 0.75, thumpF: [190, 62], thumpTau: 0.02, thumpDec: 0.034,
  mech: 0.2, mechF: 3200, mechRing: 0.02, mechDelay: 0.010, mechBody: 0.4,
  mech2: 0.12, mech2Delay: 0.055, mech2F: 2600,
  drive: 2.2,
  tail: 1.1, tailAmt: 0.28, tailLP: [5000, 900], tailT60: 0.9, roll: 0.35,
  echoes: [[0.018, 0.22], [0.047, 0.16], [0.093, 0.12], [0.16, 0.08]],
  farLP: 1700, farTail: 1.6, farAmt: 2.0,
  supp: 0,
  asym: 0.08,              // saturation asymmetry (rougher = more even harmonics)
  grit: 0,                 // raw crackle in the first ~90 ms (Atlas workshop guns)
  snap: 0, snapF: 5600,    // polymer frame snap: tight high-Q click (Kestrel)
  ringDec: 1,              // receiver ring decay scale (forged steel rings on: Ferro)
  tube: 0, tubeF: 1150,    // sculpted mid 'tube' resonance (Ondra)
};

const FAM = {
  pistol: { crack: 0.9, crackHP: 2500, crackDec: 0.0009, blast: 0.7, blastT: 0.0015, body: 0.6, bodyDec: 0.02, bodyLP: [6500, 2000],
    bark: 0.3, barkF: 900, thump: 0.45, thumpF: [230, 85], thumpDec: 0.024, mech: 0.3, mechF: 3800, mechDelay: 0.006,
    mech2: 0.25, mech2Delay: 0.03, mech2F: 3000, drive: 2, tail: 0.85, tailAmt: 0.22, tailT60: 0.7, farLP: 2000, farTail: 1.3 },
  smg: { crack: 0.8, body: 0.6, bodyDec: 0.022, thump: 0.55, thumpF: [210, 75], thumpDec: 0.028, mech: 0.28, mechF: 3400,
    mechDelay: 0.008, mech2: 0.18, mech2Delay: 0.035, tail: 0.9, tailAmt: 0.24, tailT60: 0.75, farLP: 1900, farTail: 1.4 },
  rifle: {},
  sniper: { crack: 1.3, crackHP: 1600, crackDec: 0.0015, blast: 1.2, blastT: 0.003, body: 0.9, bodyDec: 0.045, bodyLP: [9000, 1300],
    bark: 0.4, barkF: 380, thump: 1.1, thumpF: [150, 42], thumpTau: 0.03, thumpDec: 0.06, mech: 0.05, mech2: 0, drive: 3,
    tail: 2.4, tailAmt: 0.42, tailT60: 2.0, echoes: [[0.022, 0.28], [0.065, 0.22], [0.13, 0.17], [0.24, 0.12], [0.41, 0.08]],
    farLP: 1500, farTail: 1.5 },
  autosniper: { crack: 1.2, crackHP: 1800, crackDec: 0.0014, blast: 1.1, blastT: 0.0028, body: 0.85, bodyDec: 0.04, bodyLP: [8500, 1400],
    bark: 0.4, barkF: 420, thump: 1.0, thumpF: [152, 45], thumpTau: 0.028, thumpDec: 0.055, mech: 0.22, mechF: 2800, drive: 2.8,
    tail: 2.0, tailAmt: 0.38, tailT60: 1.7, echoes: [[0.022, 0.26], [0.06, 0.2], [0.12, 0.15], [0.22, 0.1], [0.38, 0.07]], farLP: 1500 },
  shotgun: { crack: 0.5, crackHP: 1500, blast: 1.3, blastT: 0.004, blastLP: 2500, body: 1.0, bodyDec: 0.05, bodyLP: [5000, 1100], bodyTau: 0.02,
    bark: 0.5, barkF: 320, barkQ: 1.4, bark2: 0.25, bark2F: 900, thump: 1.0, thumpF: [140, 45], thumpDec: 0.05, mech: 0.08, mech2: 0,
    drive: 2.8, tail: 1.6, tailAmt: 0.38, tailT60: 1.3, farLP: 1400 },
  lmg: { body: 0.8, bodyDec: 0.034, barkF: 480, bark: 0.5, thump: 0.95, thumpF: [165, 52], thumpDec: 0.04, mech: 0.32, mechF: 2800,
    mechRing: 0.03, mech2: 0.2, mech2Delay: 0.04, drive: 2.6, tail: 1.3, tailAmt: 0.32, tailT60: 1.05 },
  supp: { supp: 1, crack: 0, nwave: 0, ground: 0.6, ring: 0.1, sizzle: 0.25, sizzleHP: 3500, sizzleDec: 0.006, tailHP: 220, comp: 0.5, cluster: 0.25, clusterLen: 0.02, blast: 0.12, body: 0, bark: 0.15, barkF: 1500, barkQ: 1.2, bark2: 0, thump: 0.35, thumpF: [160, 70], thumpDec: 0.02,
    thwip: 1, thwipF: [2600, 900], thwipTau: 0.006, thwipDec: 0.012, pew: 0.3, pewF: [1900, 700],
    mech: 0.8, mechF: 3600, mechDelay: 0.004, mechRing: 0.02, mech2: 0.55, mech2Delay: 0.04, mech2F: 2600, mechBody: 0.6,
    drive: 1.4, tail: 0.4, tailAmt: 0.12, tailLP: [1800, 500], tailT60: 0.3, echoes: [[0.012, 0.1], [0.03, 0.06]],
    farLP: 1500, farTail: 0.7, farAmt: 1.2 },
};

/** Weapon key -> [family, overrides]. Families are layered: BASE <- FAM[f] <- (supp) <- overrides */
export const GUN_DEFS = {
  glock: ['pistol', { pitch: 1.06, crack: 0.85, crackHP: 2800, bark: 0.25, barkF: 1050, thump: 0.4, thumpF: [245, 90], tail: 0.75 }],
  usp: ['pistol+supp', { thwipF: [2300, 800], mechF: 3400, mech: 0.75, mech2: 0.5, mech2Delay: 0.028, tail: 0.35 }],
  usp_unsil: ['pistol', { thump: 0.55, thumpF: [210, 70], barkF: 750, bodyLP: [6000, 1700] }],
  p250: ['pistol', { thump: 0.5, thumpF: [220, 78], barkF: 850 }],
  deagle: ['pistol', { crack: 1.3, crackHP: 2000, sizzle: 0.95, sizzleDec: 0.016, blast: 1.1, blastT: 0.0028, body: 0.9, bodyDec: 0.035, bodyLP: [8000, 1500],
    bark: 0.5, barkF: 600, barkQ: 2, thump: 1.0, thumpF: [170, 50], thumpDec: 0.045, mech: 0.4, mechF: 2600, mechRing: 0.03,
    mech2: 0.35, mech2Delay: 0.045, drive: 2.8, tail: 1.4, tailAmt: 0.35, tailT60: 1.2, farLP: 1600 }],
  tec9: ['pistol', { barkF: 1200, barkQ: 3, bark: 0.35, mechF: 4200, tail: 0.8 }],
  fiveseven: ['pistol', { crack: 1.1, crackHP: 3200, barkF: 1400, thump: 0.35, thumpF: [240, 95] }],
  dualberettas: ['pistol', { thumpF: [230, 82], barkF: 950 }],
  cz75a: ['pistol', { thumpF: [228, 80], barkF: 980, mech: 0.35 }],
  mp9: ['smg', { crack: 0.85, crackHP: 2600, barkF: 1000 }],
  mac10: ['smg', { barkF: 700, barkQ: 1.5, bodyDec: 0.025, thumpF: [200, 70], mechF: 3000 }],
  mp5sd: ['smg+supp', { thwipF: [2000, 700], mechF: 3100, mech: 0.7 }],
  mp7: ['smg', { crackHP: 2800, barkF: 1100, thumpF: [220, 80] }],
  ump45: ['smg', { thump: 0.7, thumpF: [190, 62], thumpDec: 0.032, barkF: 620, bodyLP: [6000, 1500] }],
  p90: ['smg', { crack: 1, crackHP: 3000, barkF: 1250, thump: 0.45, thumpF: [230, 90], tail: 0.8 }],
  bizon: ['smg', { barkF: 900, thumpF: [215, 76] }],
  nova: ['shotgun', {}],
  xm1014: ['shotgun', { mech: 0.3, mechF: 3000, tail: 1.4 }],
  mag7: ['shotgun', { bodyLP: [4500, 1000], thumpF: [130, 42] }],
  sawedoff: ['shotgun', { bodyLP: [4200, 950], thumpF: [125, 40], tail: 1.7 }],
  negev: ['lmg', { crack: 0.85, bodyDec: 0.03, barkF: 520, thump: 0.9, thumpF: [175, 55], thumpDec: 0.038, mech: 0.35, tail: 1.2 }],
  m249: ['lmg', { barkF: 560, thumpF: [170, 52] }],
  galil: ['rifle', { bark: 0.45, barkF: 520, thumpF: [180, 58], crack: 0.9 }],
  famas: ['rifle', { crack: 1.0, crackHP: 2800, bark: 0.3, barkF: 850, thump: 0.65, thumpF: [205, 70], thumpDec: 0.03, mechF: 3800 }],
  ak47: ['rifle', { crack: 1.0, crackHP: 1900, crackDec: 0.0012, sizzle: 1.0, sizzleDec: 0.017, blast: 1.0, blastT: 0.0026, blastLP: 3500,
    body: 0.8, bodyDec: 0.04, bodyLP: [7500, 2100], bark: 0.5, barkF: 430, barkQ: 2.4, barkDec: 0.045,
    bark2: 0.5, bark2F: 1150, bark2Q: 2.6, thump: 0.95, thumpF: [165, 52], thumpTau: 0.022, thumpDec: 0.042,
    mech: 0.18, mechF: 2600, mechRing: 0.025, mechBody: 0.6, drive: 2.6, tail: 1.3, tailAmt: 0.32, tailT60: 1.0, farLP: 1600,
    rattle: 0.55, ring: 0.28, ringF: 1350 }],
  m4a4: ['rifle', { crack: 1.15, crackHP: 2800, crackDec: 0.0009, sizzle: 1.0, sizzleHP: 2800, sizzleDec: 0.015, blast: 0.75, blastT: 0.0019, blastLP: 4800,
    body: 0.75, bodyDec: 0.021, bodyLP: [9500, 2800], bodyTau: 0.014, bark: 0.35, barkF: 820, barkQ: 1.8, barkDec: 0.03,
    bark2: 0.42, bark2F: 2400, thump: 0.6, thumpF: [205, 68], thumpDec: 0.03, mech: 0.2, mechF: 3600, mechRing: 0.018, spring: 0.3, ring: 0.26, ringF: 2500,
    drive: 2.3, tail: 1.1, farLP: 1900 }],
  m4a1s: ['rifle+supp', { thwipF: [2800, 1000], thwipTau: 0.007, thwipDec: 0.014, pew: 0.35, pewF: [2100, 800], thump: 0.4,
    thumpF: [150, 65], thumpDec: 0.022, mech: 0.85, mechF: 3000, mechDelay: 0.005, mech2: 0.6, mech2Delay: 0.042, mech2F: 2400, spring: 0.3 }],
  m4a1s_unsil: ['rifle', { crack: 1.0, crackHP: 2600, barkF: 720, bark2F: 2200, bark: 0.35, thumpF: [200, 66] }],
  ssg08: ['sniper', { crack: 1.2, crackHP: 2200, blast: 1.0, thump: 0.85, thumpF: [175, 52], thumpDec: 0.055, tail: 1.9, tailAmt: 0.38 }],
  aug: ['rifle', { bark: 0.4, barkF: 700, barkQ: 2, bodyLP: [7000, 1700], crack: 0.9, crackHP: 2400, thumpF: [195, 64] }],
  sg553: ['rifle', { crack: 1.05, crackHP: 2600, barkF: 820, bark2F: 2600, bark2: 0.35, thumpF: [200, 66], thump: 0.72 }],
  awp: ['sniper', { crack: 1.4, crackHP: 1500, crackDec: 0.0016, blast: 1.3, blastT: 0.0035, blastLP: 3000, body: 1.0, bodyDec: 0.05,
    bodyLP: [9500, 1200], bodyTau: 0.015, bark: 0.5, barkF: 330, barkQ: 1.6, barkDec: 0.06, bark2: 0.3, bark2F: 950,
    thump: 1.3, thumpF: [135, 36], thumpTau: 0.03, thumpDec: 0.08, drive: 3.4, tail: 2.8, tailAmt: 0.48, tailT60: 2.4,
    echoes: [[0.025, 0.3], [0.07, 0.25], [0.14, 0.2], [0.26, 0.14], [0.45, 0.09]], farLP: 1400 }],
  g3sg1: ['autosniper', { crackHP: 1800, thump: 1.05, thumpF: [150, 44], barkF: 420 }],
  scar20: ['autosniper', { crack: 1.25, crackHP: 2000, thumpF: [155, 46], barkF: 460 }],
};


// ---- makers ------------------------------------------------------------------------------------
// SIROCCO's four fictional manufacturers (src/weapons/registry.js display names). Each maker is a
// relative transform applied on top of the gun's own parameters, so every gun keeps its own voice
// while the family stays recognisable:
//   Atlas   workshop-built, stamped steel and wood: rough and raw (grit, loose rattle, lower ring, more drive)
//   Kestrel polymer frames, tight tolerances: shorter, sharper, brighter (polymer snap, no rattle, short decays)
//   Ferro   forged steel classics: chesty, ringing receivers, longer bodies
//   Ondra   engineered and machined: smooth and sculpted (cleaner drive, airy blast, a focused mid 'tube')
export const MAKER_OF = {
  glock: 'atlas', tec9: 'atlas', mac10: 'atlas', negev: 'atlas', galil: 'atlas', ak47: 'atlas', sg553: 'atlas', g3sg1: 'atlas',
  usp: 'kestrel', usp_unsil: 'kestrel', fiveseven: 'kestrel', mp9: 'kestrel', mp7: 'kestrel', p90: 'kestrel', famas: 'kestrel', m4a4: 'kestrel',
  m4a1s: 'kestrel', m4a1s_unsil: 'kestrel', aug: 'kestrel', scar20: 'kestrel',
  deagle: 'ferro', dualberettas: 'ferro', nova: 'ferro', xm1014: 'ferro', mag7: 'ferro', ssg08: 'ferro', sawedoff: 'ferro',
  p250: 'ondra', cz75a: 'ondra', mp5sd: 'ondra', ump45: 'ondra', m249: 'ondra', awp: 'ondra', bizon: 'ondra',
};
const MAKERS = {
  atlas: (P) => {
    P.rattle = (P.rattle || 0) + 0.45; P.drive *= 1.3; P.asym = 0.25; P.ring += 0.1; P.ringF *= 0.8; P.bark2 *= 1.3; P.barkF *= 0.9;
    P.grit = 1; P.mechBody *= 1.4; P.mechF *= 0.86; P.crackHP *= 0.88; P.bodyLP = [P.bodyLP[0] * 0.85, P.bodyLP[1] * 0.9];
  },
  kestrel: (P) => {
    P.crack *= 1.2; P.crackHP *= 1.25; P.crackDec *= 0.8; P.bodyDec *= 0.75; P.barkDec *= 0.8; P.thumpDec *= 0.85; P.thump *= 0.88;
    P.barkF *= 1.15; P.ring *= 0.4; P.ringF *= 1.3; P.rattle = 0; P.snap = P.supp ? 0.3 : 0.85; P.tailT60 *= 0.8; P.drive *= 0.9; P.asym = 0.03;
    P.mechF *= 1.15; P.mechRing *= 0.65; P.bodyLP = [P.bodyLP[0] * 1.25, P.bodyLP[1] * 1.25];
  },
  ferro: (P) => {
    P.ring += 0.26; P.ringF *= 0.93; P.ringDec = 2.2; P.thump *= 1.1; P.thumpF = [P.thumpF[0] * 0.93, P.thumpF[1] * 0.93]; P.bodyDec *= 1.18;
    P.barkQ *= 0.85; P.mechRing *= 1.5; P.asym = 0.1;
  },
  ondra: (P) => {
    P.drive *= 0.8; P.sizzle *= 1.3; P.sizzleDec *= 1.15; P.bark2 *= 0.65; P.barkQ *= 1.25; P.ring *= 0.75; P.cluster *= 1.2;
    P.tailT60 *= 1.05; P.tube = P.supp ? 0.3 : 0.6; P.tubeF = 1050 + 120 * (P.pitch - 1) * 10; P.asym = 0.05;
  },
};

/** opts.maker = false: the gun without its maker family (for A/B tests). */
export function gunParams(key, opts = {}) {
  const d = GUN_DEFS[key];
  if (!d) return null;
  const P = { ...BASE };
  for (const f of d[0].split('+')) Object.assign(P, FAM[f]);
  Object.assign(P, d[1]);
  const mk = MAKERS[MAKER_OF[key]];
  if (mk && opts.maker !== false) mk(P);
  return P;
}

/** Friedlander blast pulse: (1 - t/T) e^{-b t/T}. */
function blastPulse(s, T, b = 1.8) {
  const n = s.n(T * 8);
  const o = new Float32Array(n);
  for (let i = 0; i < n; i++) { const u = i / s.sr / T; o[i] = (1 - u) * Math.exp(-b * u); }
  return o;
}

/**
 * Render one gunshot variation. Returns [mono] or [L, R].
 * mode: 'close' | 'stereo' | 'far'
 */
export function gunshot(s, P0, mode = 'close') {
  const sr = s.sr;
  const far = mode === 'far', stereo = mode === 'stereo';
  const j = (v, a) => s.jit(v, a);
  const pit = P0.pitch * j(1, 0.025);
  const P = P0;
  const len = far ? P.tail * P.farTail * 0.85 + 0.4 : P.tail + 0.25;
  const n = s.n(len);
  const dry = new Float32Array(n);

  // --- crack: impulse doublet + HP noise burst (the N-wave that makes a shot "snap")
  if (P.crack > 0) {
    const a = P.crack * j(1, 0.1);
    const c = white(s.n(0.012), s.r);
    envAD(c, sr, 0.00005, P.crackDec * j(1, 0.15));
    svf(c, sr, 'hp', P.crackHP * pit, 0.6);
    mix(dry, unit(c), a);
    const k = Math.max(1, Math.round(sr * 0.00012));
    for (let i = 0; i < k; i++) { dry[i] += a * 0.7; dry[i + k] -= a * 0.5; }
  }
  // --- sizzle: the 2-8 kHz muzzle-blast hash that carries the 'crack' for ~10-20 ms
  if (P.sizzle > 0) {
    const b = white(s.n(P.sizzleDec * 8), s.r);
    envAD(b, sr, 0.0002, P.sizzleDec * j(1, 0.15));
    svf(b, sr, 'hp', P.sizzleHP * pit, 0.7);
    svf(b, sr, 'lp', 11000, 0.7);
    mix(dry, unit(b), P.sizzle * j(1, 0.1));
  }
  // --- blast: Friedlander pulse, lowpassed
  if (P.blast > 0) {
    const b = blastPulse(s, P.blastT * j(1, 0.1) / pit);
    svf(b, sr, 'lp', P.blastLP * pit, 0.7);
    mix(dry, unit(b), P.blast * 0.5 * j(1, 0.1));
  }
  // --- body: noise with collapsing lowpass
  if (P.body > 0) {
    const dec = P.bodyDec * j(1, 0.1);
    const b = white(s.n(dec * 9), s.r);
    const pk = pink(b.length, s.r); mix(b, pk, 1.2);
    envAD(b, sr, 0.00025, dec);
    svf(b, sr, 'lp', { f0: P.bodyLP[0] * pit, f1: P.bodyLP[1] * pit, tau: P.bodyTau }, 0.8);
    svf(b, sr, 'hp', 140, 0.7);
    mix(dry, unit(b), P.body * j(1, 0.1));
  }
  // --- bark formants: the weapon's voice (AK hollow/woody, M4 tight/high)
  for (const [amt, f, q] of [[P.bark, P.barkF, P.barkQ], [P.bark2, P.bark2F, P.bark2Q]]) {
    if (!(amt > 0)) continue;
    const dec = P.barkDec * j(1, 0.12);
    const b = white(s.n(dec * 8), s.r);
    envAD(b, sr, 0.0004, dec);
    svf(b, sr, 'bp', f * pit * j(1, 0.03), q);
    svf(b, sr, 'bp', f * pit, q * 0.7);
    mix(dry, unit(b), amt * 0.75 * j(1, 0.12));
  }
  // --- suppressed: "thwip" (swept resonant puff) + faint tonal "pew"
  if (P.supp) {
    const dec = P.thwipDec * j(1, 0.12);
    const b = white(s.n(dec * 9), s.r);
    envAD(b, sr, 0.0003, dec);
    svf(b, sr, 'bp', { f0: P.thwipF[0] * pit, f1: P.thwipF[1] * pit, tau: P.thwipTau }, 1.3);
    mix(dry, unit(b), P.thwip * j(1, 0.1));
    const pw = sweepSine(s.n(0.03), sr, P.pewF[0] * pit, P.pewF[1] * pit, 0.008, s.rand(0, TAU));
    envAD(pw, sr, 0.0005, 0.007);
    mix(dry, pw, P.pew * 0.5);
    const lo = white(s.n(0.02), s.r); envAD(lo, sr, 0.0005, 0.004); svf(lo, sr, 'lp', 900, 0.7);
    mix(dry, unit(lo), 0.35);
  }
  // --- thump: low sine with fast pitch drop
  if (P.thump > 0) {
    const dec = P.thumpDec * j(1, 0.1);
    const t = sweepSine(s.n(dec * 7), sr, P.thumpF[0] * pit, P.thumpF[1] * pit, P.thumpTau, 0);
    envAD(t, sr, 0.0006, dec);
    mix(dry, unit(t), P.thump * 0.45 * (stereo ? 1.1 : 1) * (far ? 1.2 : 1) * j(1, 0.08));
  }

  // --- supersonic N-wave: a separate sharp doublet a fraction of a ms off the muzzle blast
  if (P.nwave > 0 && !far) {
    const at = Math.round(s.rand(0.0003, 0.0016) * sr), w = Math.max(3, Math.round(s.rand(0.00022, 0.0004) * sr));
    const nw = new Float32Array(w + 8);
    for (let i = 0; i <= w; i++) nw[i] = 1 - 2 * i / w; // linear ramp + -> -
    svf(nw, sr, 'hp', 1500, 0.7);
    mix(dry, unit(nw), P.nwave * s.rand(0.9, 1.3), at);
  }
  // --- receiver / barrel ring: short inharmonic partials excited by the blast
  if (P.ring > 0) {
    const f = P.ringF * pit * j(1, 0.06);
    const md = [[f, 1, 0.022], [f * 1.37, 0.7, 0.017], [f * 2.11, 0.5, 0.012], [f * 2.73, 0.35, 0.009], [f * 3.6, 0.2, 0.006]]
      .map(([ff, a, t]) => [ff * j(1, 0.02), a * s.rand(0.6, 1.1), t * P.ringDec * s.rand(0.7, 1.4), s.rand(0, TAU)]);
    const rg = new Float32Array(s.n(0.12 * P.ringDec));
    modal(rg, sr, 0, md, 1, 0.0004);
    mix(dry, unit(rg), P.ring * j(1, 0.2));
  }
  // --- polymer snap (Kestrel): two tight high partials right on the transient
  if (P.snap > 0) {
    const f = P.snapF * pit * j(1, 0.04);
    const sn = new Float32Array(s.n(0.02));
    modal(sn, sr, 0, [[f, 1, 0.0022, s.rand(0, TAU)], [f * 1.48, 0.6, 0.0016, s.rand(0, TAU)], [f * 0.61, 0.4, 0.003, s.rand(0, TAU)]], 1, 0.0001);
    mix(dry, unit(sn), P.snap * 0.6 * j(1, 0.15), Math.round(0.0004 * sr));
  }
  // --- sculpted mid 'tube' resonance (Ondra)
  if (P.tube > 0) {
    const tb = white(s.n(0.05), s.r); envAD(tb, sr, 0.0005, 0.012 * j(1, 0.1));
    svf(tb, sr, 'bp', P.tubeF * pit, 6); svf(tb, sr, 'bp', P.tubeF * pit, 4);
    mix(dry, unit(tb), P.tube * 0.6);
  }
  // --- ground reflection: a 1-3 ms delayed, slightly dull copy -> the comb notches every
  //     outdoor recording has (varies with the shooter's stance, so per variation)
  if (P.ground > 0) {
    const gd = Math.round(s.rand(0.0011, 0.0032) * sr * (far ? 2 : 1));
    const gc = svf(copy(dry), sr, 'lp', s.rand(5000, 9000), 0.7);
    mix(dry, gc, P.ground * s.rand(0.5, 0.8) * (s.r() < 0.5 ? 1 : -0.85), gd);
  }

  // compress + saturate the dry blast: dense, loud, "recorded through a preamp" character
  unit(dry);
  if (P.comp > 0) { compress(dry, sr, -6, 20, 0.00002, 0.004, 0.0006); unit(dry); compress(dry, sr, -18 * P.comp, 3, 0.0008, 0.06, 0.0008); unit(dry); }
  const early = copy(dry);
  softclip(dry, P.drive * (far ? 0.7 : 1), P.asym);
  // --- grit (Atlas): a raw, crackling blast in the first ~90 ms (after the limiter, which would
  //     otherwise level it out again)
  if (P.grit > 0 && !far) {
    // the saturated blast breaks up: sharp momentary dropouts (multiplicative, so never louder than the blast)
    const cnt = Math.round(45 * P.grit);
    for (let k = 0; k < cnt; k++) {
      const u = Math.pow(s.r(), 1.3), at = Math.round((0.006 + 0.085 * u) * sr);
      const gl = Math.max(6, Math.round(s.rand(0.00015, 0.0006) * sr)), depth = Math.min(0.95, P.grit * s.rand(0.5, 0.9) * (1 - 0.5 * u));
      for (let i = 0; i < gl && at + i < n; i++) dry[at + i] *= 1 - depth * Math.sin(Math.PI * i / gl);
    }
  }

  const outs = stereo ? [dry, copy(dry)] : [dry];

  if (far) {
    // air absorption: 4-pole lowpass, the crack is gone, body becomes a thud
    svf(dry, sr, 'lp', P.farLP * j(1, 0.08), 0.6);
    svf(dry, sr, 'lp', P.farLP * 1.3, 0.6);
    unit(dry);
  }

  // --- mechanical (close only)
  if (!far) {
    const mt = P.mechDelay * j(1, 0.2);
    outs.forEach((o, ch) => {
      const g = stereo ? (ch ? 1 : 0.7) : 1;
      if (P.mech > 0) clack(o, s, mt, { amp: P.mech * g * 0.5, f: P.mechF * j(1, 0.05), ring: P.mechRing, body: P.mechBody });
      if (P.mech2 > 0) clack(o, s, P.mech2Delay * j(1, 0.15), { amp: P.mech2 * g * 0.45, f: P.mech2F * j(1, 0.05), ring: P.mechRing * 0.8, body: P.mechBody * 0.8 });
      // AK: loose furniture / magazine rattle after the carrier slams
      if (P.rattle > 0) rattle(o, s, mt + s.rand(0.004, 0.012), s.rand(0.04, 0.07), { amp: P.rattle * g * 0.35, count: 4 + Math.floor(s.r() * 4), f: 2300, ring: 0.008 });
      // AR-15 family: the buffer spring "sproing" as the carrier returns
      if (P.spring > 0) {
        const sn = s.n(0.14), sp = new Float32Array(sn);
        const f0 = P.springF * j(1, 0.05);
        let ph = 0;
        for (let i = 0; i < sn; i++) {
          const t = i / sr;
          ph += TAU * f0 * (1 + 0.06 * Math.exp(-t / 0.01)) / sr;
          sp[i] = (Math.sin(ph) + 0.4 * Math.sin(2.02 * ph)) * Math.exp(-t / 0.035) * (0.75 + 0.25 * Math.sin(TAU * 31 * t)) * Math.min(1, t / 0.0008);
        }
        mix(o, sp, P.spring * g * 0.3, s.n(P.mech2Delay * j(1, 0.1) + 0.004));
      }
    });
  }

  // --- dense early-reflection cluster (ground, walls, the shooter's own body): thickens the blast
  if (!far && P.cluster > 0) {
    const cl = svf(copy(early), sr, 'lp', 5000, 0.7);
    outs.forEach((o) => {
      const acc = new Float32Array(n);
      for (let i = 0; i < 14; i++) {
        const d = 0.002 + P.clusterLen * Math.pow(s.r(), 0.8);
        mix(acc, cl, (s.r() < 0.5 ? -1 : 1) * Math.exp(-d / P.clusterLen) * s.rand(0.4, 1), Math.round(d * sr));
      }
      softclip(unit(acc), 1.5);
      mix(o, acc, P.cluster);
    });
  }

  // --- early reflections: band-limited slapbacks of the unclipped blast
  const echoes = far
    ? [[j(0.09, 0.3), 0.45], [j(0.21, 0.25), 0.38], [j(0.37, 0.2), 0.3], [j(0.6, 0.2), 0.2], [j(0.85, 0.2), 0.12]]
    : P.echoes;
  const eSrc = svf(copy(early), sr, 'lp', far ? 900 : 2600, 0.7);
  if (far) svf(eSrc, sr, 'lp', 1100, 0.7);
  svf(eSrc, sr, 'hp', far ? 120 : 180, 0.7);
  unit(eSrc);
  outs.forEach((o, ch) => {
    for (let i = 0; i < echoes.length; i++) {
      const [d, g] = echoes[i];
      const dd = d * j(1, 0.12) * (stereo ? (ch ? 1.09 : 0.93) : 1);
      const gg = g * (stereo && (i & 1) === ch ? 0.55 : 1);
      mix(o, eSrc, gg * j(1, 0.2), Math.round(dd * sr));
    }
  });

  // --- diffuse rolling tail
  const T60 = P.tailT60 * (far ? 1.5 : 1) * j(1, 0.1);
  const tAmt = P.tailAmt * (far ? P.farAmt : 1);
  const lp0 = far ? P.tailLP[0] * 0.55 : P.tailLP[0], lp1 = far ? P.tailLP[1] * 0.6 : P.tailLP[1];
  outs.forEach((o) => {
    const tl = pink(n, s.r);
    const roll = wander(n, sr, 5 + s.r() * 3, s.r);
    const k = Math.exp(-6.91 / (T60 * sr));
    const ka = Math.exp(-1 / ((far ? 0.03 : 0.012) * sr));
    let e = 1, ea = 1;
    for (let i = 0; i < n; i++) {
      tl[i] *= (1 - ea) * e * (1 + P.roll * roll[i]);
      e *= k; ea *= ka;
    }
    // reflections lose their top end fast: steep lowpass that closes within ~150 ms
    svf(tl, sr, 'lp', { f0: lp0, f1: lp1, tau: Math.min(0.12, T60 * 0.15) }, 0.6);
    svf(tl, sr, 'lp', { f0: lp0 * 1.4, f1: lp1 * 1.4, tau: Math.min(0.12, T60 * 0.15) }, 0.6);
    svf(tl, sr, 'hp', far ? 60 : P.tailHP, 0.7);
    mix(o, unit(tl), tAmt);
  });

  // the muzzle transient is the loudest instant of a close shot: mechanical / rattle layers that
  // pile up a few ms later are soft-limited so they never top it by more than a few percent
  if (!far) for (const o of outs) {
    const n3 = Math.round(0.003 * sr);
    let p0 = 0; for (let i = 0; i < n3; i++) p0 = Math.max(p0, Math.abs(o[i]));
    const c = 1.05 * p0, k = 0.9 * p0;
    for (let i = n3; i < o.length; i++) { const a = Math.abs(o[i]); if (a > k) o[i] = Math.sign(o[i]) * (k + (c - k) * Math.tanh((a - k) / (c - k))); }
  }
  // per-take EQ variance (mic distance / angle never repeats exactly)
  const tilt = s.rand(-1.8, 1.8), pf = s.rand(600, 1800), pg = s.rand(-2.5, 2.5);
  for (const o of outs) {
    biquad(o, sr, 'highshelf', 3500, 0.7, tilt);
    biquad(o, sr, 'peak', pf, 1.2, pg);
    dcblock(o, sr, 25); fadeOut(o, sr, Math.min(0.25, len * 0.3));
  }
  return outs;
}

// ---- non-firearm "fire" sounds ---------------------------------------------------------------
export function taserZap(s) {
  const sr = s.sr, n = s.n(0.7);
  const o = new Float32Array(n);
  // arc buzz: rich 120 Hz saw with jittered frequency, gated
  let ph = 0;
  const w = wander(n, sr, 40, s.r);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const env = Math.min(1, t / 0.004) * Math.exp(-t / 0.25);
    ph += (120 + 25 * w[i]) / sr; ph -= Math.floor(ph);
    o[i] = (2 * ph - 1) * env * 0.35;
  }
  svf(o, sr, 'bp', 1800, 0.6);
  // crackle: sparse sharp sparks
  for (let k = 0; k < 90; k++) {
    const t = Math.pow(s.r(), 1.6) * 0.55;
    burst(o, s, t, { dur: 0.0015, amp: s.rand(0.2, 0.9) * Math.exp(-t / 0.3), hp: 2500, decay: 0.0004 });
  }
  // discharge crack
  burst(o, s, 0, { dur: 0.004, amp: 1.2, hp: 1200, decay: 0.001 });
  softclip(o, 2);
  return [o];
}

