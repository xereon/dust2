// Faction looks for SIROCCO: paint functions (baked into the atlas) + gear geometry.
//   T  = RAIDERS. Irregular desert raiding crew: sun-faded layered cloth, a wound head wrap and
//        face veil (original "comb-and-step" weave), long A-line shirt over loose trousers, a
//        canvas-and-leather chest rig, a wide cloth sash, cloth-wrapped forearms, sand goggles,
//        worn suede boots. Palette: rust / ochre / faded indigo / sand, one bold accent each.
//   CT = WARDENS. Disciplined town guard: fitted slate blue-grey uniform with a standing collar,
//        epaulettes and the Warden shoulder badge (a gate tower under a rising sun on a heater
//        shield: original), trouser side stripe, low-profile plate carrier, a peaked field cap
//        or an open helmet with a short visor peak, knee pads and gloves.
// Silhouettes are kept far apart on purpose: Raiders read loose and layered (bulky head wrap,
// flared hem), Wardens read crisp and narrow (cap/helmet line, straight legs, boxy carrier).
import * as THREE from 'three';
import {
  fbm, vnoise, hex, set3, mix3, sstep, clamp01, stitch, folds,
  cloth, nylon, polymer, leather, metal, flat,
} from './paint.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const HC = { x: 1.05, y: 66.4 };
const frac = (x) => x - Math.floor(x);
const tri = (x) => Math.abs(frac(x) - 0.5) * 2;   // triangle wave 0..1

// colour constants (hoisted so paint loops do not allocate)
const C_DARK = [0.03, 0.025, 0.02];
const C_SCLERA = [0.86, 0.83, 0.78];
const C_CATCH = [1.0, 0.98, 0.95];
const C_LASH = [0.07, 0.05, 0.04];
const C_BLACK = [0.06, 0.06, 0.065];

// ---- shared paint helpers -------------------------------------------------------------------
function headAngle(ctx) { return Math.atan2(-ctx.z, ctx.x - HC.x); }  // 0 front, + = left

const BI = { face: -1, s: 0, t: 0, e: 0 };
function boxInfo(ctx) {
  const is = ctx.island;
  BI.s = (ctx.u - is.u0) / Math.max(1e-6, is.u1 - is.u0); BI.t = (ctx.v - is.v0) / Math.max(1e-6, is.v1 - is.v0);
  BI.e = Math.min(ctx.u - is.u0, is.u1 - ctx.u, ctx.v - is.v0, is.v1 - ctx.v);
  BI.face = is.face ?? -1;
  return BI;
}
/** Darken + lower a texel (cut lines, gaps). */
function groove(ctx, k = 0.75, d = 0.04) { ctx.r *= k; ctx.g *= k; ctx.b *= k; ctx.h -= d; }
/** Worn, lighter edges on raised fabric / leather (rubbed by use). */
function rubEdge(ctx, e, w = 0.18, amt = 0.25) {
  if (e < w) { const t = (1 - e / w) * amt * (0.6 + 0.4 * vnoise(ctx.x * 4, ctx.y * 4, ctx.z * 4)); ctx.r += (0.85 - ctx.r) * t * 0.5; ctx.g += (0.78 - ctx.g) * t * 0.5; ctx.b += (0.66 - ctx.b) * t * 0.5; }
}

// Hairline height above which the scalp shows hair, by head angle (0 front, pi back).
function hairline(aa) {
  if (aa < 0.7) return 68.95 - 0.35 * (aa / 0.7) ** 2;
  if (aa < 1.12) return 68.6 - 0.9 * ((aa - 0.7) / 0.42);
  if (aa < 1.38) return 67.7 - 2.0 * ((aa - 1.12) / 0.26);             // sideburn
  if (aa < 1.5) return 65.7 + 1.6 * ((aa - 1.38) / 0.12);
  if (aa < 1.85) return 67.3 - 0.4 * ((aa - 1.5) / 0.35);              // over the ear
  return 66.9 - 3.4 * Math.min(1, (aa - 1.85) / 0.6);                   // nape
}

/**
 * Bare face: skin with pores, flush and stubble, almond eyes (sclera, iris, pupil and a wet
 * catchlight with near-mirror roughness), lids and lash line, brows, lips, cropped hair.
 */
function facePaint(o) {
  const skinC = hex(o.skin), lip = hex(o.lip ?? 0x7d4f42), brow = hex(o.brow ?? 0x231810), hair = hex(o.hair ?? 0x1c150f);
  const iris = hex(o.iris ?? 0x4a3322), beard = hex(o.beard ?? 0x2a1f17);
  const stub = o.stubble ?? 0.35;
  return (ctx) => {
    const a = headAngle(ctx), y = ctx.y, aa = Math.abs(a);
    set3(ctx, skinC);
    const n = fbm(ctx.x * 1.6, ctx.y * 1.6, ctx.z * 1.6, 3);
    ctx.r *= 1 + n * 0.07; ctx.g *= 1 + n * 0.09; ctx.b *= 1 + n * 0.1;
    // warmth on cheeks, nose and ears; cooler, thinner skin under the eyes
    const flush = Math.exp(-(((aa - 0.62) / 0.3) ** 2)) * Math.exp(-(((y - 65.3) / 0.9) ** 2))
      + 0.8 * Math.exp(-((a / 0.16) ** 2)) * Math.exp(-(((y - 65.3) / 0.6) ** 2))
      + 0.7 * Math.exp(-(((aa - 1.62) / 0.15) ** 2)) * Math.exp(-(((y - 66) / 0.9) ** 2));
    ctx.r *= 1 + flush * 0.04; ctx.g *= 1 - flush * 0.02; ctx.b *= 1 - flush * 0.03;
    const under = Math.exp(-(((aa - 0.3) / 0.2) ** 2)) * Math.exp(-(((y - 66.25) / 0.22) ** 2));
    ctx.r *= 1 - under * 0.1; ctx.g *= 1 - under * 0.1; ctx.b *= 1 - under * 0.05;
    {
      // broad facial planes in the albedo (cavity tone), so the face keeps its structure at
      // 10-30 m where the head is a few dozen pixels: deep-set orbits, hollow below the
      // cheekbone, temples and the jaw underside darker; brow ridge, nose bridge and the top of
      // the cheekbone a touch lighter
      const G = (v, c, w) => Math.exp(-(((v - c) / w) ** 2));
      // eye-socket AO: a broad soft pool under the brow (reads as two dark sockets at 10 m)
      const orbit = G(aa, 0.3, 0.24) * G(y, 66.7, 0.5);
      const orbitIn = G(aa, 0.18, 0.08) * G(y, 66.85, 0.3);          // deepest at the inner corner
      const hollow = G(aa, 0.72, 0.2) * G(y, 64.6, 0.55);
      const temple = G(aa, 1.15, 0.18) * G(y, 67.2, 0.6);
      const jawU = sstep(63.3, 62.4, y) * (aa < 1.3 ? 1 : 0);
      const underNose = G(a, 0, 0.1) * G(y, 64.75, 0.18);
      const sideNose = G(aa, 0.13, 0.05) * G(y, 65.7, 0.6);
      const ridge = G(aa, 0.3, 0.32) * G(y, 67.45, 0.2) + G(a, 0, 0.05) * G(y, 66.0, 0.65) * 0.9 + G(aa, 0.62, 0.17) * G(y, 65.75, 0.3) * 0.8;
      const dk = 1 - 0.34 * orbit - 0.16 * orbitIn - 0.17 * hollow - 0.1 * temple - 0.16 * jawU - 0.25 * underNose - 0.14 * sideNose + 0.12 * ridge;
      ctx.occ = Math.min(ctx.occ ?? 1, 1 - 0.3 * orbit - 0.2 * underNose);
      ctx.r *= dk; ctx.g *= dk * (1 - 0.02 * orbit); ctx.b *= dk * (1 - 0.01 * orbit);
    }
    ctx.rough = 0.48 + n * 0.08 - Math.exp(-((a / 0.2) ** 2)) * Math.exp(-(((y - 65.6) / 0.8) ** 2)) * 0.12; // oily T-zone
    ctx.sss = 1;
    // pores (two octaves, stronger on the nose and cheeks) + fine wrinkle lines
    const pz = 1 + 0.8 * flush;
    ctx.h += (vnoise(ctx.x * 18, ctx.y * 18, ctx.z * 18) * 0.004 + vnoise(ctx.x * 36, ctx.y * 36, ctx.z * 36) * 0.002) * pz;
    {
      const dx = a * 3.9, ax = Math.abs(dx);
      // nasolabial folds: from the nose wing down and out to the mouth corner
      const t = (65.0 - y) / 1.2;
      if (t > 0 && t < 1) { const lx = 0.5 + 0.32 * t; ctx.h -= 0.02 * Math.exp(-(((ax - lx) / 0.07) ** 2)) * Math.sin(t * Math.PI); }
      // crow's feet: short lines fanning from the outer eye corners
      if (ax > 1.55 && ax < 2.1 && Math.abs(y - 66.72) < 0.35) {
        const ang = Math.atan2(y - 66.72, ax - 1.5);
        ctx.h -= 0.008 * Math.max(0, Math.sin(ang * 9)) * (1 - (ax - 1.55) / 0.55);
      }
      // under-eye line
      if (Math.abs(y - (66.36 - 0.05 * (ax - 1.1) ** 2)) < 0.04 && ax > 0.75 && ax < 1.6) ctx.h -= 0.008;
    }
    // forehead lines (sun-squint): fine height grooves
    if (y > 67.6 && y < 68.6 && aa < 0.6) ctx.h -= Math.max(0, Math.sin((y - 67.6) * 14)) * 0.006;
    // stubble / beard shadow below the cheekbones
    const jaw = sstep(64.9, 64.2, y) * sstep(1.5, 1.25, aa) + sstep(63.0, 62.2, y) * (aa < 1.6 ? 1 : 0);
    if (jaw > 0 && stub > 0) {
      const sp = vnoise(ctx.x * 22, ctx.y * 22, ctx.z * 22) * 0.5 + 0.5;
      mix3(ctx, beard, clamp01(jaw * stub * (0.55 + sp * 0.6)));
      ctx.rough += jaw * 0.15; ctx.sss *= 1 - jaw * stub * 0.5;
    }
    // lips + mouth line (lips are skin: keep sss)
    const mx = a * 3.9, my = y - 63.95;
    if (Math.abs(mx) < 0.62 && my > -0.36 && my < 0.24) {
      const w = 1 - (mx / 0.62) ** 2;
      const up = my > 0 ? my < 0.2 * w + 0.02 : false, lo = my <= 0 && my > -0.32 * w;
      if (up || lo) { mix3(ctx, lip, 0.72 * Math.sqrt(w)); ctx.rough = 0.42; if (lo) ctx.h += 0.012 * w; }
      if (Math.abs(my) < 0.03 * (0.4 + w)) { groove(ctx, 0.55, 0.02); }
    }
    // nostrils
    for (const s of [-1, 1]) { const d = Math.hypot((a - 0.075 * s) * 3.9 / 0.09, (y - 64.95) / 0.07); if (d < 1) { set3(ctx, C_DARK, 2.5); ctx.h -= 0.03; } }
    // eyes
    for (const ca of [0.3, -0.3]) {
      const dx = (a - ca) * 3.95 * (ca > 0 ? 1 : -1), dy = y - 66.72;  // dx: + toward the outer corner
      const ry = 0.2 * (1 - 0.15 * dx);                                  // almond: rounder inside
      const ed = Math.hypot(dx / 0.5, (dy - 0.02 * dx) / ry);
      // brow: tapering band, thick at the inner end, arching over the eye
      const by = dy - (0.58 - 0.18 * dx * dx + 0.04 * dx);
      const bw = 0.13 * (1.1 - 0.5 * (dx + 0.5));
      if (dx > -0.58 && dx < 0.68 && Math.abs(by) < bw) {
        const hairs = 0.6 + 0.4 * Math.sin((dx * 2.5 + by * 6) * 30);
        mix3(ctx, brow, 0.95 * (0.7 + 0.3 * hairs)); ctx.rough = 0.8; ctx.h += 0.008; ctx.sss *= 0.3;
      }
      if (ed < 1) {
        const ix = dx + 0.02, iy = dy;
        const ir = Math.hypot(ix, iy) / 0.185;
        if (ir < 1) {
          // iris: radial fibres, darker limbal ring; pupil
          set3(ctx, iris);
          const fib = 0.85 + 0.15 * Math.sin(Math.atan2(iy, ix) * 23);
          const k = fib * (ir > 0.82 ? 0.6 : 1) * (1.1 - 0.25 * ir);
          ctx.r *= k; ctx.g *= k; ctx.b *= k;
          if (ir < 0.42) set3(ctx, C_DARK);
        } else {
          set3(ctx, C_SCLERA);
          const corner = sstep(0.55, 1, ed); ctx.r *= 1 - corner * 0.25; ctx.g *= 1 - corner * 0.32; ctx.b *= 1 - corner * 0.3;
        }
        // upper lid shadow + lash line
        if (dy > ry * 0.55 - 0.05) { ctx.r *= 0.55; ctx.g *= 0.52; ctx.b *= 0.5; }
        if (ed > 0.82 && dy > 0) set3(ctx, C_LASH);
        // wet catchlight: tiny, very glossy
        if (Math.hypot(ix + 0.06, iy - 0.06) < 0.045) set3(ctx, C_CATCH);
        ctx.rough = 0.04; ctx.metal = 0; ctx.h = -0.02 + 0.03 * (1 - ed * ed); ctx.sss = 0.2; ctx.occ = 0.92;
      } else if (ed < 1.55) {
        // lids: upper lid crease shadow, lower lid rim
        const t = (ed - 1) / 0.55;
        const k = dy > 0 ? 0.78 + 0.22 * t : 0.86 + 0.14 * t;
        ctx.r *= k; ctx.g *= k * 0.97; ctx.b *= k * 0.97;
        if (dy > 0 && Math.abs(ed - 1.38) < 0.06) ctx.h -= 0.012;
        ctx.h += 0.01 * Math.sin(t * Math.PI);
      }
    }
    // cropped hair
    const hl = hairline(aa);
    if (y > hl) {
      const d = y - hl;
      const t = sstep(0, 0.35, d);
      const strand = 0.8 + 0.2 * vnoise(ctx.x * 9, ctx.y * 30, ctx.z * 9);
      const k = 0.35 + 0.65 * t;   // scalp shows through at the fringe
      mix3(ctx, hair, k);
      ctx.r *= strand; ctx.g *= strand; ctx.b *= strand;
      ctx.rough = 0.7; ctx.h += vnoise(ctx.x * 14, ctx.y * 40, ctx.z * 14) * 0.008 * t; ctx.sss *= 1 - t;
    }
  };
}

// Original shemagh-style weave: fine two-tone check with doubled "comb" threads, a stepped
// zig-zag band near the island edges and a rolled hem.
const DUST_C = hex(0xb7a07a);
function scarfPaint(color, o = {}) {
  const base = hex(color), line = hex(o.line ?? 0x5b4632), band = hex(o.band || o.line || 0x5b4632);
  return (ctx) => {
    set3(ctx, base);
    const m = fbm(ctx.x * 0.5, ctx.y * 0.5, ctx.z * 0.5, 3);
    const k = 1 + m * 0.16; ctx.r *= k; ctx.g *= k; ctx.b *= k;
    // sun fade: tops of folds lighter
    const fade = clamp01(ctx.ny * 0.5 + 0.3) * 0.12;
    ctx.r += (1 - ctx.r) * fade; ctx.g += (0.95 - ctx.g) * fade; ctx.b += (0.85 - ctx.b) * fade;
    const u = ctx.u / 0.62, v = ctx.v / 0.62;
    const fu = frac(u), fv = frac(v);
    const comb = (f, i) => (f < 0.1 ? 1 : ((Math.floor(i) % 4 === 0) && f > 0.2 && f < 0.28) ? 0.6 : 0);
    const lu = comb(fu, u), lv = comb(fv, v);
    if (lu || lv) mix3(ctx, line, (lu && lv ? 0.42 : 0.24) * Math.max(lu, lv));
    // woven texture (band-limited) + loose weave relief
    ctx.h += vnoise(ctx.u * 3.0, ctx.v * 3.0, 0.7) * 0.007 + (lu || lv ? -0.003 : 0.002);
    ctx.rough = 0.93;
    // basket-weave thread relief (normal detail at atlas scale)
    ctx.h += 0.005 * Math.sin(ctx.u * 44.9) * Math.sin(ctx.v * 44.9) + 0.002 * Math.sin((ctx.u + ctx.v) * 90);
    const is = ctx.island;
    const e = Math.min(ctx.v - is.v0, is.v1 - ctx.v);
    if (o.band !== false && e < 1.9 && e > 0.7) {
      // twin zig-zag cords (original motif): soft-edged so it survives the atlas resolution
      const zz = 0.95 + 0.32 * tri(ctx.u / 0.9);
      const d = Math.min(Math.abs(e - zz), Math.abs(e - zz - 0.42));
      if (d < 0.11) mix3(ctx, band, 0.62 * sstep(0.11, 0.05, d));
    }
    if (e < 0.35) { ctx.h -= (0.35 - e) * 0.05; mix3(ctx, line, 0.25); }
    if (o.dust) mix3(ctx, DUST_C, clamp01((1 - ctx.ao) * 0.9 + m * 0.2) * o.dust);
    // wound turns: diagonal fold ridges
    const kind = ctx.part.data.kind;
    if (kind === 'wrap' || kind === 'turban') folds(ctx, ctx.v - is.v0 - 3 + ctx.u * 0.35, 8, 0.05, 1.6, 3.3);
    else folds(ctx, ctx.v - is.v0 - 2, 3, 0.05, 1.4, 5.1);
  };
}

// sun-faded cotton (tunic / trousers / sleeves) with optional detail callbacks
function faded(color, o = {}) {
  const fadeC = hex(o.fade ?? 0xe4d7bd), baseC = hex(color);
  return cloth({
    color, mottle: 0.16, dust: o.dust ?? 0.8, dustTop: o.dustTop ?? 22, wrinkle: o.wrinkle,
    pattern: (ctx) => {
      set3(ctx, baseC);
      // uneven bleaching on the sun side (shoulders, thighs)
      const sun = clamp01(ctx.ny * 0.6 + 0.35 + fbm(ctx.x * 0.15, ctx.y * 0.15, ctx.z * 0.15, 2) * 0.6);
      mix3(ctx, fadeC, sun * (o.fadeAmt ?? 0.18));
      const slub = vnoise(ctx.u * 0.4, ctx.v * 4.0, 5.5);
      ctx.r *= 1 + slub * 0.05; ctx.g *= 1 + slub * 0.05; ctx.b *= 1 + slub * 0.04;
    },
    detail: o.detail,
  });
}

const SOLE_DUST = hex(0xa38e6c);
function rubberSole(color = 0x1f1d1b) {
  const base = hex(color);
  return (ctx) => {
    set3(ctx, base);
    ctx.rough = 0.92;
    if (ctx.ny < -0.6) {
      const lu = Math.floor(ctx.x / 0.9), lv = frac(ctx.z / 0.8 + (lu & 1) * 0.5);
      ctx.h += (frac(ctx.x / 0.9) < 0.6 && lv < 0.6 ? 1 : 0) * 0.08;
    } else {
      ctx.h += Math.sin(ctx.y * 11) * 0.012;
      if (ctx.y > 0.95) { ctx.r *= 1.25; ctx.g *= 1.2; ctx.b *= 1.15; }
      const d = clamp01(0.4 + fbm(ctx.x * 0.4, ctx.y, ctx.z * 0.4) * 0.8);
      mix3(ctx, SOLE_DUST, d * 0.35);
    }
  };
}

function bootPaint(color, o = {}) {
  const base = leather({ color, rough: o.rough ?? 0.6, dust: o.dust ?? 1 }), lace = hex(o.lace ?? 0x2a2622);
  const toe = o.toeCap ? hex(o.toeCap) : null;
  return (ctx) => {
    base(ctx);
    if (o.suede) { ctx.rough = 0.95; ctx.h += vnoise(ctx.x * 20, ctx.y * 20, ctx.z * 20) * 0.004; }
    const fwd = ctx.nx;
    if (fwd > 0.55 && ctx.y > 3.2 && ctx.y < 9.3 && Math.abs(ctx.nz) < 0.6) {
      const k = frac(ctx.y / 0.62);
      const w = Math.abs(ctx.nz) < 0.45 ? 1 : 0;
      const zig = Math.abs(k - 0.5) * 2;
      if (w && Math.abs(Math.abs(ctx.nz) * 2.2 - zig) < 0.35) { set3(ctx, lace); ctx.h += 0.05; ctx.rough = 0.8; }
      else if (w) ctx.h -= 0.02;
    }
    // separate toe cap panel with stitching
    if (toe && ctx.y < 3.4) mix3(ctx, toe, 0.7);
    if (ctx.y < 1.5) stitch(ctx, Math.abs(ctx.y - 1.25), 0.05, 0.02);
    if (Math.abs(ctx.y - 3.4) < 0.12) stitch(ctx, Math.abs(ctx.y - 3.4), 0.04, 0.015);
    if (ctx.y > 9.0) ctx.h += 0.02;
    if (ctx.y > 3 && ctx.y < 5.5 && ctx.nx > 0.2) ctx.h += Math.sin(ctx.y * 7 + ctx.z * 1.5) * 0.012;
    // scuffed toes
    if (o.scuff && ctx.nx > 0.5 && ctx.y < 3.2) { const s = fbm(ctx.x * 2, ctx.y * 2, ctx.z * 2, 2); if (s > 0.15) { ctx.r *= 1.15; ctx.g *= 1.12; ctx.b *= 1.1; ctx.rough = 1; } }
  };
}

function glovePaint(color, o = {}) {
  const base = leather({ color, rough: 0.72 });
  const pad = hex(o.pad ?? color);
  return (ctx) => {
    base(ctx);
    ctx.h += vnoise(ctx.u * 3.5, ctx.v * 3.5, 2.2) * 0.005;
    if (o.pad !== undefined && (ctx.island.face === 0 || ctx.island.face === 2)) mix3(ctx, pad, 0.6);
    const b = boxInfo(ctx);
    if (b.e < 0.12) ctx.h -= 0.01;
  };
}

function legWrinkles(ctx) {
  const k = ctx.part.data.kind;
  if (k === 'leg') {
    const side = ctx.part.data.side === 'L' ? -1 : 1;
    const back = ctx.nx < -0.2 ? 1 : 0;
    folds(ctx, ctx.y - 20.5 + vnoise(ctx.u * 0.6, 1.3, side) * 1.2, 4.2, 0.09 + 0.05 * back, 0.85 + vnoise(ctx.u * 0.4, 7, side) * 0.25, 1.3);
    folds(ctx, ctx.y - 9.8, 2.2, 0.1, 1.5, 4.1);
    folds(ctx, ctx.y - 29, 5, 0.035, 0.45, 9.2);
    if (ctx.nz * side > 0.9) stitch(ctx, (1 - ctx.nz * side) * 6, 0.1, 0.02);
    if (-ctx.nz * side > 0.93) stitch(ctx, (1 + ctx.nz * side) * 6, 0.08, 0.015);
  } else if (k === 'hips') {
    const az = Math.abs(ctx.z);
    if (az < 0.25 && (ctx.nx < -0.3 || ctx.y < 34.2)) stitch(ctx, az, 0.06, 0.02);
    folds(ctx, ctx.y - 33.8, 1.6, 0.025, 1.1, 2.1);
  } else if (k === 'pocket') {
    const b = boxInfo(ctx);
    if (b.face === 0) {
      if (Math.abs(b.s - 0.72) < 0.03) groove(ctx, 0.75, 0.05);
      else if (b.s > 0.72) ctx.h += 0.03;
      if (Math.abs(b.t - 0.5) < 0.06 && b.s > 0.2 && b.s < 0.66) ctx.h -= 0.03;
    }
    if (b.e < 0.25) stitch(ctx, Math.abs(b.e - 0.12), 0.03, 0.02);
    rubEdge(ctx, b.e, 0.15, 0.3);
  }
}

// ---- RAIDER paints --------------------------------------------------------------------------------
// Neutral-light bases: the per-variant tints multiply these into rust / ochre / indigo / sand.
const R_TUNIC = 0xd2bf9c, R_TROUSER = 0xbfa47a, R_SCARF = 0xe0d3b8, R_SASH = 0xd8cbb8;
// contrasting trim: dark woven band with light cord edges + a small repeating lozenge, big
// enough (1.5-2 in) to survive at 20-30 m where the weave and fine folds have mipped away
const TRIM_D = hex(0x3a2a22), TRIM_C = hex(0xd9c49a), TRIM_M = hex(0x8a3a24), WRAP_D = hex(0x4a3b2e);
function trimBand(ctx, d, w, along) {
  // d: distance into the band from its outer edge (0..w); along: coordinate along the band
  if (d < 0 || d > w) return false;
  set3(ctx, TRIM_D);
  const e = Math.min(d, w - d);
  if (e < 0.16) { mix3(ctx, TRIM_C, 0.85); ctx.h += 0.012; }
  else {
    const cx = Math.abs(frac(along / 1.4) - 0.5) * 2, cy = Math.abs((d - w / 2) / (w / 2 - 0.16));
    if (cx + cy < 0.62) mix3(ctx, cx + cy < 0.3 ? TRIM_C : TRIM_M, 0.8);
    ctx.h += 0.006;
  }
  ctx.rough = 0.9;
  return true;
}
function tunicDetail(ctx) {
  const k = ctx.part.data.kind;
  if (k === 'torso') {
    // front placket trim from the throat to the sash, and a shoulder yoke a shade darker
    if (ctx.nx > 0.35 && ctx.y > 40 && ctx.y < 59.6 && Math.abs(ctx.z) < 1.05) {
      trimBand(ctx, 1.05 - Math.abs(ctx.z), 2.1, ctx.y);
    }
    if (ctx.y > 56.2) { ctx.r *= 0.86; ctx.g *= 0.85; ctx.b *= 0.84; }
    if (Math.abs(ctx.y - 56.2) < 0.25) stitch(ctx, Math.abs(ctx.y - 56.2), 0.06, 0.02);
    // open placket at the throat, side seams, darker sweat patches under the arms
    if (ctx.nx > 0.9 && ctx.y > 52 && ctx.y < 59.5) {
      const d = Math.abs(ctx.z);
      if (d < 0.08) groove(ctx, 0.6, 0.05); else stitch(ctx, Math.abs(d - 0.45), 0.05, 0.015);
    }
    if (Math.abs(ctx.nz) > 0.97) stitch(ctx, (1 - Math.abs(ctx.nz)) * 8, 0.08, 0.02);
    if (ctx.y > 51 && ctx.y < 55 && Math.abs(ctx.nz) > 0.8) { ctx.r *= 0.9; ctx.g *= 0.88; ctx.b *= 0.86; }
    folds(ctx, ctx.y - 44, 3.0, 0.05, 0.9, 3.3);
  } else if (k === 'sleeve') {
    folds(ctx, ctx.v - ctx.island.v0 - 13.5, 3, 0.08, 1.0, 1.1);
    folds(ctx, ctx.v - ctx.island.v0 - 5, 4, 0.04, 0.6, 7.7);
  } else if (k === 'skirt') {
    // long drape folds running down from the waist, hem stitch and fraying
    const is = ctx.island;
    const dv = is.v1 - ctx.v;   // from the hem up (loft runs waist -> hem)
    const drape = Math.sin(ctx.u * 1.15 + vnoise(ctx.u * 0.3, ctx.v * 0.08, 2) * 2.5);
    ctx.h += drape * 0.06 * sstep(14, 2, dv);
    if (dv > 0.45 && dv < 2.45) trimBand(ctx, dv - 0.45, 2.0, ctx.u);
    if (dv < 0.8) { stitch(ctx, Math.abs(dv - 0.55), 0.05, 0.02); ctx.r *= 0.92; ctx.g *= 0.92; ctx.b *= 0.92; }
    if (dv < 0.15) ctx.h -= vnoise(ctx.u * 6, 1, 1) * 0.03;
    // side vents
    const a = Math.atan2(-ctx.z, ctx.x);
    if (Math.abs(Math.abs(a) - Math.PI / 2) < 0.04 && dv < 7) groove(ctx, 0.5, 0.06);
  }
}
function trouserDetail(ctx) {
  legWrinkles(ctx);
  if (ctx.part.data.kind !== 'leg') return;
  // loose trousers gathered at the ankle: extra bunching
  folds(ctx, ctx.y - 8.5, 3.5, 0.12, 1.7, 6.6);
  const side = ctx.part.data.side === 'L' ? -1 : 1;
  // knee patch on the left leg: a darker, differently-woven repair with a running stitch
  if (side < 0 && ctx.nx > 0.25) {
    const pu = ctx.z, pv = ctx.y - 20.5;
    const e = Math.max(Math.abs(pv) / 2.6, Math.abs(ctx.nz) / 0.62);
    if (e < 1) {
      ctx.r *= 0.72; ctx.g *= 0.7; ctx.b *= 0.66;
      ctx.h += 0.02 + vnoise(ctx.u * 5, ctx.y * 5, 3.3) * 0.006;
      if (e > 0.88) { stitch(ctx, (1 - e) * 3, 0.08, 0.02); if (frac(ctx.y * 1.6 + pu) < 0.5) mix3(ctx, TRIM_C, 0.5); }
    }
  }
  // shin wraps: a dark cloth strip wound from the ankle to below the knee (big, readable shape)
  if (ctx.y > 3.2 && ctx.y < 14.5) {
    const a = Math.atan2(ctx.nz, ctx.nx);
    const t = (ctx.y + side * a * 0.32) / 1.45, f = frac(t);
    set3(ctx, WRAP_D);
    const m = fbm(ctx.x * 0.5, ctx.y * 0.5, ctx.z * 0.5, 2); ctx.r *= 1 + m * 0.15; ctx.g *= 1 + m * 0.15; ctx.b *= 1 + m * 0.13;
    // overlapping turns: rounded strip, dark gap under each lap, lighter worn lap edge
    ctx.h += Math.sin(f * Math.PI) * 0.05 - (f > 0.92 ? 0.03 : 0);
    const lap = f > 0.9 ? 0.55 : f < 0.12 ? 1.18 : 1;
    ctx.r *= lap; ctx.g *= lap; ctx.b *= lap;
    if (ctx.y > 13.9 || ctx.y < 3.7) { ctx.r *= 0.75; ctx.g *= 0.75; ctx.b *= 0.75; }
    ctx.rough = 0.93; ctx.dustK = 0.45;   // dark wraps hold less dust than the pale trousers
  }
}
const LEATHER_C = hex(0x5c3a22), BRASS_C = hex(0xb08a4a);
function canvasPaint(color, o = {}) {
  return nylon({
    color, dust: 0.6, detail: (ctx) => {
      ctx.h += vnoise(ctx.u * 5, ctx.v * 5, 4.4) * 0.006;   // coarse canvas
      const b = boxInfo(ctx);
      const e = b.face >= 0 ? b.e : Math.min(ctx.v - ctx.island.v0, ctx.island.v1 - ctx.v);
      if (e < 0.45) stitch(ctx, Math.abs(e - 0.17), 0.03, 0.015);
      rubEdge(ctx, e, 0.2, 0.35);
      if (o.flap && b.face === 0) {
        // leather flap with a brass snap
        if (b.s > o.flap) { mix3(ctx, LEATHER_C, 0.9); ctx.rough = 0.6; ctx.h += 0.03; rubEdge(ctx, Math.min(b.e, (b.s - o.flap) * 2), 0.15, 0.4); }
        if (Math.abs(b.s - o.flap) < 0.025) groove(ctx, 0.6, 0.05);
        if (Math.hypot(b.s - (o.flap + 0.1), b.t - 0.5) < 0.07) { set3(ctx, BRASS_C); ctx.metal = 0.9; ctx.rough = 0.35; ctx.h += 0.04; }
      }
    },
  });
}
function leatherStrap(color) {
  return leather({
    color, rough: 0.55, detail: (ctx) => {
      const is = ctx.island, e = Math.min(ctx.v - is.v0, is.v1 - ctx.v, ctx.u - is.u0, is.u1 - ctx.u);
      if (e < 0.3) stitch(ctx, Math.abs(e - 0.12), 0.025, 0.012);
      rubEdge(ctx, e, 0.12, 0.45);
      const cr = vnoise(ctx.u * 6, ctx.v * 1.5, 8.8);   // cracking across the strap
      if (cr > 0.55) { ctx.h -= 0.008; ctx.r *= 0.85; ctx.g *= 0.85; ctx.b *= 0.85; }
    },
  });
}

// ---- WARDEN paints --------------------------------------------------------------------------------
const W_NAVY = hex(0x1f2a3a), W_GOLD = hex(0xc9a24a), W_WHITE = hex(0xe6e3da), W_TEAL = hex(0x2e6b6e);
/**
 * Warden badge on a local (s, t) in [-1, 1] (t up): heater shield, navy field, gold rim, a
 * white gate tower with three merlons and an arched gate, a gold half-sun rising behind it,
 * teal base band. Returns true when the texel is on the badge.
 */
function wardenBadge(ctx, s, t) {
  const half = t > -0.2 ? 0.8 : 0.8 * Math.sqrt(Math.max(0, 1 - ((t + 0.2) / 0.8) ** 2));
  if (t > 1 || t < -1 || Math.abs(s) > half) return false;
  const edge = Math.min(half - Math.abs(s), 1 - t);
  set3(ctx, W_NAVY); ctx.rough = 0.85; ctx.h += 0.025;
  const sr = Math.hypot(s, t - 0.15);
  if (t > 0.15 && sr < 0.55) set3(ctx, W_GOLD);
  else if (t > 0.15 && sr < 0.72 && frac(Math.atan2(t - 0.15, s) / Math.PI * 9) < 0.45) set3(ctx, W_GOLD);
  const tw = Math.abs(s) < 0.26 && t > -0.5 && t < 0.42;
  const mer = t >= 0.42 && t < 0.58 && Math.abs(s) < 0.3 && frac((s + 0.3) / 0.2) < 0.55;
  if (tw || mer) set3(ctx, W_WHITE);
  if (Math.abs(s) < 0.1 && t > -0.5 && t < -0.15 + 0.1 * Math.sqrt(Math.max(0, 1 - (s / 0.1) ** 2))) set3(ctx, W_NAVY);
  if (t < -0.5 && t > -0.72) set3(ctx, W_TEAL);
  if (edge < 0.1) { set3(ctx, W_GOLD); ctx.h += 0.01; ctx.rough = 0.6; }
  if (edge < 0.04) ctx.h -= 0.02;
  return true;
}
function uniformDetail(ctx) {
  const k = ctx.part.data.kind;
  if (k === 'sleeve') {
    folds(ctx, ctx.v - ctx.island.v0 - 13.5, 2.2, 0.05, 1.3, 1.1);
    // shoulder badge on the outer upper sleeve
    const out = ctx.nz * (ctx.z < 0 ? -1 : 1);
    const dv = ctx.v - ctx.island.v0;
    if (out > 0.3 && dv > 2.4 && dv < 6.4) {
      const s = (ctx.nx - 0.05) / 0.42, t = (4.35 - dv) / 1.75;
      if (wardenBadge(ctx, s, t)) return;
    }
    if (out > 0.985) ctx.h += 0.01;   // pressed crease
    const de = ctx.island.v1 - ctx.v;
    if (de < 1.4) { ctx.h += 0.015; stitch(ctx, Math.abs(de - 1.2), 0.035, 0.018); }
  } else if (k === 'torso') {
    folds(ctx, ctx.y - 41.6, 1.6, 0.03, 1.4, 2.1);
    if (ctx.nx > 0.9) {
      const d = Math.abs(ctx.z);
      stitch(ctx, Math.abs(d - 0.5), 0.035, 0.014);
      if (d < 0.14 && frac(ctx.y / 2.6) < 0.09) { set3(ctx, C_BLACK, 2.2); ctx.h += 0.035; ctx.rough = 0.35; }
    }
    if (ctx.y > 55.5) stitch(ctx, Math.abs(Math.abs(ctx.z) - 4.6) * 0.8, 0.05, 0.02);   // yoke seams
    if (Math.abs(ctx.nz) > 0.97) stitch(ctx, (1 - Math.abs(ctx.nz)) * 8, 0.07, 0.018);
  } else if (k === 'collar') {
    const is = ctx.island; const e = Math.min(ctx.v - is.v0, is.v1 - ctx.v);
    if (e < 0.2) stitch(ctx, Math.abs(e - 0.1), 0.03, 0.015);
  }
}
function trouserStripe(ctx) {
  legWrinkles(ctx);
  if (ctx.part.data.kind === 'leg') {
    const side = ctx.part.data.side === 'L' ? -1 : 1;
    const o = ctx.nz * side;
    // thin dark-navy piping (a saturated stripe read as a painted streak under grazing sun)
    if (o > 0.985 && ctx.y > 9.5) { mix3(ctx, W_NAVY, 0.7 * sstep(0.985, 0.992, o)); ctx.h += 0.006; }
    // rubbed, paler knees with grime ground into the weave; darker seat/back-of-knee
    const kd = Math.hypot((ctx.y - 20.3) / 3.2, ctx.nz / 0.7);
    if (ctx.nx > 0.2 && kd < 1) {
      const w = (1 - kd) * sstep(0.2, 0.6, ctx.nx), n = fbm(ctx.x * 1.2, ctx.y * 1.2, ctx.z * 1.2, 2);
      mix3(ctx, [0.52, 0.55, 0.56], w * (0.35 + n * 0.2));
      ctx.h += vnoise(ctx.u * 7, ctx.v * 7, 1.9) * 0.006 * w;
    }
    if (ctx.nx < -0.4 && Math.abs(ctx.y - 19.6) < 2.2) { ctx.r *= 0.85; ctx.g *= 0.85; ctx.b *= 0.86; }
  }
}
function carrierPaint(color, o = {}) {
  const base = nylon({ color });
  return (ctx) => {
    base(ctx);
    const b = boxInfo(ctx);
    const is = ctx.island;
    if (o.laser) {
      // laser-cut slot rows (modern low-profile carrier)
      const ry = frac((ctx.y - 0.2) / 1.25), rx = frac((ctx.u - is.u0) / 1.6);
      if (ry > 0.42 && ry < 0.58 && rx > 0.12 && rx < 0.88) groove(ctx, 0.55, 0.035);
    }
    const e = b.face >= 0 ? b.e : Math.min(ctx.v - is.v0, is.v1 - ctx.v);
    if (e < 0.45) stitch(ctx, Math.abs(e - 0.16), 0.03, 0.015);
    rubEdge(ctx, e, 0.12, 0.12);
    if (o.flap && b.face === 0) {
      if (Math.abs(b.s - o.flap) < 0.025) groove(ctx, 0.7, 0.05);
      else if (b.s > o.flap) ctx.h += 0.025;
    }
    if (o.badge && b.face === 0) {
      // ID panel: pale name tape + badge on the chest
      if (b.s > 0.12 && b.s < 0.88 && b.t > 0.08 && b.t < 0.92) {
        const s = (b.t - 0.25) / 0.14, t = (b.s - 0.5) / 0.32;
        if (!wardenBadge(ctx, s, t)) {
          if (b.t > 0.42 && b.t < 0.88 && b.s > 0.3 && b.s < 0.7) { mix3(ctx, W_WHITE, 0.55); ctx.rough = 0.9; }   // name tape
          else { ctx.r *= 0.85; ctx.g *= 0.85; ctx.b *= 0.85; ctx.rough = 0.95; }
        }
      }
    }
  };
}
function helmetPaint(color) {
  const base = polymer({ color, rough: 0.6, mottle: 0.08, grain: 0.01, wear: 0.35, wearColor: 0x9aa2a6 });
  return (ctx) => {
    base(ctx);
    const a = Math.atan2(-ctx.z, ctx.x - 1.05);
    // rear reflective ID band, bolt heads
    if (ctx.y > 67.6 && ctx.y < 68.3 && Math.abs(a) > 2.3) { set3(ctx, W_WHITE, 0.9); ctx.rough = 0.4; ctx.h += 0.01; }
    if (Math.abs(ctx.y - 67.9) < 0.18 && Math.abs(Math.abs(a) - 1.25) < 0.06) { set3(ctx, C_BLACK); ctx.h += 0.04; ctx.metal = 0.6; ctx.rough = 0.4; }
    if (Math.abs(a) < 0.32 && ctx.y > 69.4 && ctx.y < 70.8) wardenBadge(ctx, a / 0.24, (ctx.y - 70.1) / 0.68);
  };
}
function capPaint(color) {
  const base = cloth({ color, mottle: 0.1 });
  return (ctx) => {
    base(ctx);
    const is = ctx.island;
    if (ctx.part.data.kind === 'cap') {
      const a = Math.atan2(-ctx.z, ctx.x - 1.05);
      const seam = Math.abs(frac((a + Math.PI) / (Math.PI / 3)) - 0.5);
      if (ctx.y > 70.2) stitch(ctx, Math.abs(seam - 0.5) * 3, 0.06, 0.015);
      if (ctx.y < 69.0) { ctx.r *= 0.82; ctx.g *= 0.82; ctx.b *= 0.82; if (Math.abs(ctx.y - 68.95) < 0.05) ctx.h -= 0.02; }
      if (Math.abs(a) < 0.3 && ctx.y > 69.0 && ctx.y < 70.8) wardenBadge(ctx, a / 0.22, (ctx.y - 69.9) / 0.78);
    } else {
      const e = Math.min(ctx.v - is.v0, is.v1 - ctx.v, ctx.u - is.u0, is.u1 - ctx.u);
      if (frac(e / 0.22) < 0.15) ctx.h -= 0.008;
      ctx.r *= 0.85; ctx.g *= 0.85; ctx.b *= 0.85;
    }
  };
}

const LENS_GREY = hex(0x4b5560), LENS_AMBER = hex(0x8a5a1c);
function lensPaint(o = {}) {
  const frame = hex(o.frame ?? 0x1b1d1e), lens = o.amber ? LENS_AMBER : LENS_GREY;
  return (ctx) => {
    const b = boxInfo(ctx);
    set3(ctx, frame); ctx.rough = 0.6;
    if (b.face === 0) {
      const inLens = b.s > 0.16 && b.s < 0.84 && b.t > 0.07 && b.t < 0.93 && Math.abs(b.t - 0.5) > 0.035;
      if (inLens) { set3(ctx, lens); ctx.rough = 0.06; ctx.metal = 0.8; ctx.h += 0.02; }
      else ctx.h -= 0.01;
    } else if (o.worn) rubEdge(ctx, b.e, 0.2, 0.5);
  };
}

// ---- gear geometry helpers ----------------------------------------------------------------------
/** Closed slab over the torso between angles th0..th1 (0 = front, +left), heights by top/bot. */
function panel(mb, H, o) {
  const { th0, th1, offIn, offOut, nu = 20, nv = 8, skin } = o;
  const top = typeof o.top === 'function' ? o.top : () => o.top;
  const bot = typeof o.bot === 'function' ? o.bot : () => o.bot;
  const nArc = Math.round(nu * 0.42), nCap = Math.max(2, Math.round((nu - 2 * nArc) / 2));
  const total = 2 * nArc + 2 * nCap;
  const mid = (offIn + offOut) / 2, half = (offOut - offIn) / 2;
  const R = 7;
  const fn = (i, j, out) => {
    let th, off;
    if (i <= nArc) { th = th0 + (th1 - th0) * (i / nArc); off = offOut; }
    else if (i <= nArc + nCap) { const f = ((i - nArc) / nCap) * Math.PI; th = th1 + (Math.sin(f) * half) / R; off = mid + half * Math.cos(f); }
    else if (i <= 2 * nArc + nCap) { th = th1 - (th1 - th0) * ((i - nArc - nCap) / nArc); off = offIn; }
    else { const f = ((i - 2 * nArc - nCap) / nCap) * Math.PI; th = th0 - (Math.sin(f) * half) / R; off = mid - half * Math.cos(f); }
    const yb = bot(th), yt = top(th);
    let y, k = 1;
    const e = Math.min(0.3, (yt - yb) * 0.2);
    if (j === 0) { y = yb; k = 0; } else if (j === nv) { y = yt; k = 0; }
    else if (j === 1) { y = yb + e * 0.35; k = 0.8; } else if (j === nv - 1) { y = yt - e * 0.35; k = 0.8; }
    else y = yb + e + (yt - yb - 2 * e) * ((j - 1) / (nv - 2));
    const s = H.torsoSurf(y, th, mid + (off - mid) * k + (o.bulge ? o.bulge(th, y) : 0));
    out.copy(s.p);
  };
  return mb.surface(total, nv, fn, skin, {});
}
/** Pose a box on the torso surface. Returns [centre, quat]. Local +X = outward normal. */
function onTorso(H, y, th, off, hx) {
  const s = H.torsoSurf(y, th, off + hx);
  const q = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.atan2(-s.n.z, s.n.x));
  return [s.p, q];
}
/** Closed waist ring: the classic fixed superellipse, or (human bodies, H.torsoSurf from the
 *  real torso) the body surface at that height plus `hoff`. */
function waistRing(H, y, rf, rb, rs, n, off, cnt, hoff) {
  if (!H.noHead) return ringPts(y, rf, rb, rs, n, off, cnt);
  const out = [];
  for (let k = 0; k < cnt; k++) out.push(H.torsoSurf(y, (k / cnt) * Math.PI * 2, hoff).p);
  return out;
}
function ringPts(y, rf, rb, rs, n, off, cnt, th0 = 0, th1 = Math.PI * 2, cx = 0) {
  const out = [];
  for (let k = 0; k < cnt; k++) {
    const th = th0 + ((th1 - th0) * k) / (th1 - th0 >= Math.PI * 2 - 1e-6 ? cnt : cnt - 1);
    const c = Math.cos(th), s = Math.sin(th), ex = 2 / n;
    const rx = c >= 0 ? rf : rb;
    const x = Math.sign(c) * Math.abs(c) ** ex * rx, z = -Math.sign(s) * Math.abs(s) ** ex * rs;
    const nn = V(x / (rx * rx), 0, z / (rs * rs)).normalize();
    out.push(V(x + cx, y, z).addScaledVector(nn, off));
  }
  return out;
}
function limbBox(mb, H, R, side, which, t, ang, off, h, skinFn, o = {}) {
  const L = side === 'L' ? H.LEG_L : H.LEG_R;
  const a = which === 't' ? L.hip : L.knee, b = which === 't' ? L.knee : L.ankle;
  const axis = b.clone().sub(a).normalize();
  const c = a.clone().lerp(b, t);
  const s = side === 'L' ? -1 : 1;
  const out = V(Math.cos(ang), 0, Math.sin(ang) * s);
  out.addScaledVector(axis, -out.dot(axis)).normalize();
  const up = axis.clone().negate();
  const zz = new THREE.Vector3().crossVectors(out, up);
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(out, up, zz));
  const cen = c.addScaledVector(out, off + h.x);
  mb.rbox(cen, h, o.r ?? 0.35, q, skinFn(cen), { seg: R.boxSeg, bend: o.bend, mid: o.mid });
  return { cen, q, out, up };
}
/** Knee pads (shell + strap) skinned to `prefix` + side (calf bones or toggles). */
function kneePads(mb, H, R, S, prefix, fwd, o = {}) {
  for (const side of ['L', 'R']) {
    mb.part('kneepad_' + side, S.kneepad, { group: 'leg' + side, data: { kind: 'kneepad' } });
    const L = side === 'L' ? H.LEG_L : H.LEG_R;
    const s = side === 'L' ? -1 : 1;
    const sk = [[H.BONE[prefix + side], 1]];
    const c = L.knee.clone().add(V(fwd, -0.9, 0.15 * s));
    mb.ellipsoid(c, V(o.depth ?? 0.95, o.h ?? 2.35, o.w ?? 2.05), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -0.06)), R.limbU, 6, sk, { lat0: -Math.PI / 2, lat1: Math.PI / 2 });
    const st = L.knee.clone().lerp(L.ankle, 0.17);
    const pts = ringPts(st.y, fwd + 0.1, fwd + 0.1, fwd - 0.2, 2, 0, 14, 0, Math.PI * 2);
    for (const p of pts) { p.x += st.x; p.z += st.z; }
    mb.part('kneestrap_' + side, S.strap, { group: 'leg' + side });
    mb.tube(pts, 0, 4, sk, { rect: [0.1, 0.4], n: 8, closed: true });
  }
}

// Skull-hugging shell: ellipsoid about `hc` with a lower edge latitude lat0(th) (th 0 = front).
function shell(mb, R, hc, rx, ry, rz, lat0, skin, o = {}) {
  const nu = o.nu ?? R.headU, nv = o.nv ?? 7;
  const pt = (th, la, out) => {
    let k = 1;
    if (o.bump) k += o.bump(th, la);
    const fy = o.flatTop ? Math.min(1, 1.1 - 0.1 * Math.sin(la)) : 1;
    return out.set(hc.x + Math.cos(la) * Math.cos(th) * rx * k, hc.y + Math.sin(la) * ry * fy * k, hc.z - Math.cos(la) * Math.sin(th) * rz * k);
  };
  const lat1 = o.lat1 ?? Math.PI / 2;
  mb.surface(nu, nv, (i, j, out) => {
    const th = Math.PI + (i / nu) * Math.PI * 2;
    const l0 = lat0(th);
    const t = j / nv;
    pt(th, l0 + (lat1 - l0) * (1 - (1 - t) ** 1.3), out);
  }, skin, { wrap: true });
  return pt;
}

/**
 * Rifle sling: a thick webbing strap from the left shoulder blade, over the left shoulder, across
 * the chest to the right hip, with a slider buckle. `off` clears whatever vest/rig is under it.
 */
function sling(mb, H, S, off, hwPaint, band = 0) {
  const { torsoSkin } = H;
  const skin = (p) => torsoSkin(V(p.x, Math.min(Math.max(p.y, 43), 56), p.z));
  mb.part('sling', S.strap, { group: 'core', data: { kind: 'sling' } });
  const pts = [
    H.torsoSurf(50.5, Math.PI - 0.85, off * 0.8).p, H.torsoSurf(55.5, Math.PI - 1.0, off * 0.75).p,
    V(-0.9, 60.0, -4.9), V(1.6, 59.4, -4.7),
    H.torsoSurf(54.2, 0.95, off).p, H.torsoSurf(50.2, 0.38, off).p, H.torsoSurf(46.6, -0.3, off).p,
    H.torsoSurf(43.6, -0.95, off * 0.95).p, H.torsoSurf(41.8, -1.5, off * 0.9).p,
  ];
  // lift over the pouch row (band of y) so the strap rides on top of the gear, not through it
  for (const q of pts) if (band && q.y > 44.8 && q.y < 52.2) { const n = V(q.x - 0.4, 0, q.z).normalize(); q.addScaledVector(n, band); }
  mb.tube(pts, 0, 6, skin, { rect: [0.62, 0.17], n: 8, smooth: 3, up: V(0, 1, 0) });
  mb.part('sling_hw', hwPaint, { group: 'core' });
  const [c, q] = onTorso(H, 50.2, 0.38, off + band, 0.12);
  mb.rbox(c, V(0.12, 0.42, 0.72), 0.06, q.multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), 0.75)), skin(c), { seg: 1 });
}

// ---- RAIDER gear -----------------------------------------------------------------------------------
function raiderGear(mb, R, H) {
  const { BONE, torsoSkin, rigid } = H;
  const S = STYLE.T;
  const chestSkin = (p) => torsoSkin(V(p.x, Math.max(p.y, 49), p.z));
  const hs = rigid('head');

  // long shirt skirt: A-line from the waist to above the knee, follows the thighs below
  mb.part('skirt', S.shirt, { group: 'core', data: { kind: 'skirt' } });
  const skirtSkin = (p) => {
    const t = clamp01((40.5 - p.y) / 12) ** 0.9 * 0.92;   // follows the thighs (no trouser poke-through)
    const s = sstep(-2.6, 2.6, p.z);
    return [[BONE.pelvis, 1 - t], [BONE.thigh_L, t * (1 - s)], [BONE.thigh_R, t * s]];
  };
  const sk = (y, rf, rb, rs, n = 2.3) => ({ c: V(0, y, 0), t: V(0, -1, 0), f: V(1, 0, 0), rf, rb, rl: rs, rr: rs, n });
  mb.loft([
    sk(43.2, 4.4, 4.6, 6.75, 2.4), sk(40.6, 4.95, 5.25, 7.65), sk(37.5, 5.75, 6.0, 9.0),
    sk(33.5, 6.25, 6.35, 9.6), sk(29.5, 6.5, 6.55, 9.8), sk(26.4, 6.6, 6.65, 9.9), sk(26.1, 6.25, 6.3, 9.55),
  ], R.torsoU, skirtSkin, { sub: R.sub, seam: Math.PI });
  // turned-and-stitched hem: a rolled edge with real thickness so the skirt reads as cloth, not
  // a lamp shade; slightly uneven (heavier at the back where it has been sat on)
  {
    const hem = ringPts(26.25, 6.43, 6.48, 9.72, 2.3, 0.0, 48);
    hem.forEach((q, k) => { q.y += 0.12 * Math.sin(k * 0.9) - (q.x < 0 ? 0.15 : 0); });
    mb.tube(hem, (t) => 0.3 + 0.04 * Math.sin(t * 40), 6, skirtSkin, { closed: true });
  }

  // wide cloth sash (variant accent) + leather belt with a pouch and a sheathed blade
  mb.part('sash', S.sash, { group: 'core', data: { kind: 'sash' } });
  mb.tube(waistRing(H, 41.6, 5.05, 5.35, 7.75, 2.4, 0.12, 30, 0.45), 0, 4, [[BONE.pelvis, 0.6], [BONE.spine1, 0.4]], { rect: [0.22, 1.3], n: 6, closed: true });
  {
    const k0 = V(1.6, 41.4, -7.55);
    mb.ellipsoid(k0, V(0.9, 0.85, 0.6), null, 10, 6, rigid('pelvis'), {});
    const tailSkin = () => [[BONE.pelvis, 0.5], [BONE.thigh_L, 0.5]];
    mb.tube([k0.clone().add(V(0, -0.5, -0.2)), V(2.0, 38.0, -8.6), V(2.3, 34.2, -9.6), V(2.1, 31.0, -9.95)], 0, 4, tailSkin, { rect: [0.12, 0.85], n: 6, smooth: 3, up: V(1, 0, 0) });
    mb.tube([k0.clone().add(V(-0.4, -0.5, -0.1)), V(0.6, 38.4, -8.5), V(0.4, 35.6, -9.5)], 0, 4, tailSkin, { rect: [0.1, 0.7], n: 6, smooth: 3, up: V(1, 0, 0) });
  }
  mb.part('belt', S.belt, { group: 'core' });
  mb.tube(waistRing(H, 39.9, 5.25, 5.55, 8.05, 2.4, 0.06, 30, 0.75), 0, 4, [[BONE.pelvis, 1]], { rect: [0.12, 0.5], n: 10, closed: true });
  mb.part('buckle', S.metal, { group: 'core' });
  mb.rbox(V(5.4, 39.9, -0.6), V(0.16, 0.62, 0.9), 0.14, null, rigid('pelvis'), { seg: 1 });
  mb.part('hip_pouch', S.pouchFlap, { group: 'core' });
  mb.rbox(V(-1.8, 38.2, 8.35), V(1.1, 1.9, 1.5), 0.45, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 1.3, 0.08)), rigid('pelvis'), { seg: R.boxSeg });
  mb.part('sheath', S.belt, { group: 'core' });
  mb.rbox(V(-4.6, 36.2, 6.4), V(0.45, 3.4, 0.95), 0.4, new THREE.Quaternion().setFromEuler(new THREE.Euler(0.15, 0.9, -0.35)), rigid('pelvis'), { seg: 1, taper: 0.4 });
  // leather pistol holster on the right hip: body, covering flap with a stud, belt loop
  mb.part('holster', S.belt, { group: 'core', data: { kind: 'holster' } });
  {
    const hq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.12, 0.25, -0.1));
    const hb = V(0.3, 35.0, 7.25);
    mb.rbox(hb, V(1.25, 3.1, 0.62), 0.38, hq, rigid('pelvis'), { seg: 2, taper: 0.35 });
    mb.rbox(hb.clone().add(V(0.05, 2.35, 0.32)), V(1.3, 1.0, 0.16), 0.12, hq, rigid('pelvis'), { seg: 1, bend: 0.1 });
    mb.rbox(hb.clone().add(V(0, 3.35, -0.25)), V(0.7, 0.75, 0.12), 0.06, hq, rigid('pelvis'), { seg: 1 });
    mb.part('holster_hw', S.metal, { group: 'core' });
    mb.ellipsoid(hb.clone().add(V(0.05, 1.6, 0.52)), V(0.17, 0.17, 0.09), null, 8, 4, rigid('pelvis'), {});
  }
  sling(mb, H, S, 1.55, S.metal, 1.25);

  // canvas chest rig: one row of four magazine pouches with leather flaps
  mb.part('rig', S.canvas, { group: 'core', data: { kind: 'rig' } });
  panel(mb, H, { th0: -1.05, th1: 1.05, offIn: 0.35, offOut: 0.95, bot: 45.4, top: 50.6, nu: R.torsoU, nv: 6, skin: chestSkin });
  mb.part('rig_pouch', S.pouchFlap, { group: 'core' });
  for (const th of [-0.68, -0.23, 0.23, 0.68]) {
    const h = V(0.75, 2.25, 1.05);
    const [c, q] = onTorso(H, 48.6, th, 0.95, h.x);
    mb.rbox(c, h, 0.3, q, chestSkin(c), { seg: R.boxSeg, mid: 2 });
  }
  // leather X harness over the shoulders
  mb.part('harness', S.strap, { group: 'core' });
  for (const s of [-1, 1]) {
    const f = H.torsoSurf(50.6, 0.8 * -s, 1.0).p, b = H.torsoSurf(47.0, Math.PI - 0.7 * s, 0.7).p;
    const pts = [f, H.torsoSurf(55.5, 0.75 * -s, 0.85).p, V(1.4, 59.0, 4.2 * s), V(-0.6, 59.6, 4.4 * s), V(-2.5, 58.6, 3.6 * s), H.torsoSurf(53.5, Math.PI - 0.25 * s, 0.75).p, b];
    mb.tube(pts, 0, 5, (p) => torsoSkin(V(p.x, Math.min(p.y, 56), p.z)), { rect: [0.75, 0.13], n: 6, smooth: 3, up: V(0, 1, 0) });
  }
  mb.part('harness_hw', S.metal, { group: 'core' });
  for (const s of [-1, 1]) {
    const [c, q] = onTorso(H, 52.3, 0.78 * -s, 0.85, 0.08);
    mb.rbox(c, V(0.08, 0.45, 0.55), 0.06, q, chestSkin(c), { seg: 1 });
  }

  if (!H.noHead) {   // human bodies build their own head gear (humanagent.js)
  // head wrap: a bulky wound turban over the skull, down over the ears, knotted at the back
  mb.part('scarf_wrap', S.scarf, { group: 'head', data: { kind: 'turban', texScale: 1.25 } });
  const hc = V(0.95, 66.55, 0);
  const lat0 = (th) => {
    const a = Math.abs(Math.atan2(Math.sin(th), Math.cos(th)));
    return -0.02 + 0.2 * Math.cos(a) * (a < 1.2 ? 1 : 0.2) - 0.35 * sstep(1.1, 2.4, a);
  };
  const wpt = shell(mb, R, hc, 4.9, 6.1, 4.4, lat0, hs, {
    nv: 9,
    bump: (th, la) => 0.035 * Math.sin(la * 9 + th * 1.6) + 0.025 * Math.sin(la * 5 - th * 2.3 + 1.3) + 0.04 * Math.max(0, Math.cos(th - 2.6)) * Math.max(0, Math.sin(la)),
  });
  {
    // rolled brow band: the last turn of cloth across the forehead (follows the wrap surface)
    const pts = [];
    for (let k = 0; k <= 16; k++) {
      const th = -1.6 + (k / 16) * 3.2;
      pts.push(wpt(th, lat0(th) + 0.05, V(0, 0, 0)).add(V(0, -0.08, 0)));
    }
    mb.tube(pts, (t) => 0.36 * Math.sqrt(Math.max(0.05, 1 - (2 * t - 1) ** 6)), 6, hs, { smooth: 2 });
    // a second, diagonal turn crossing the crown
    const pts2 = [];
    for (let k = 0; k <= 14; k++) {
      const th = 0.9 - (k / 14) * 3.6, la = 0.35 + 0.75 * Math.sin((k / 14) * Math.PI);
      pts2.push(wpt(th, la, V(0, 0, 0)));
    }
    mb.tube(pts2, (t) => 0.3 * Math.sqrt(Math.max(0.05, 1 - (2 * t - 1) ** 6)), 6, hs, { smooth: 2 });
    // rolled lower edge of the wrap round the back and sides: real thickness where it meets
    // the head/veil, so the wrap reads as a separate layer of cloth, not a painted skull
    const edge = [];
    for (let k = 0; k <= 22; k++) {
      const th = 1.25 + (k / 22) * (Math.PI * 2 - 2.5);
      edge.push(wpt(th, lat0(th) + 0.03, V(0, 0, 0)).add(V(0, 0.05, 0)));
    }
    mb.tube(edge, (t) => 0.34 + 0.05 * Math.sin(t * 19), 6, hs, { smooth: 2 });
    // knot + tail at the back of the head falling to the left shoulder blade
    const kn = V(-3.6, 66.2, -1.4);
    mb.ellipsoid(kn, V(1.0, 1.0, 1.05), null, 10, 6, hs, {});
    const tailSkin = (p) => { const t = clamp01((65 - p.y) / 6); return [[BONE.head, 1 - t], [BONE.chest, t]]; };
    mb.tube([kn.clone().add(V(-0.3, -0.5, 0)), V(-4.4, 63.0, -2.0), V(-4.6, 59.5, -2.8), V(-4.4, 56.0, -3.2)], 0, 4, tailSkin, { rect: [0.16, 1.35], n: 6, smooth: 3, up: V(1, 0, 0) });
  }
  // face veil: drawn up over the nose, loose under the chin, tucked into the wrap at the sides
  mb.part('scarf_veil', S.scarf, { group: 'head', data: { kind: 'veil', texScale: 1.25 } });
  {
    const veilSkin = (p) => { const t = clamp01((61.8 - p.y) / 2.5); return [[BONE.head, 1 - t], [BONE.neck, t]]; };
    // nose drape + sharp-valleyed diagonal folds running from the bridge back under the ears,
    // growing deeper as the cloth sags below the chin
    const vb = (amp) => (th, r) => {
      const a = Math.atan2(Math.sin(th), Math.cos(th)), k = Math.abs(a), y = r.c.y;
      const sag = clamp01((65.6 - y) / 5);
      const f = Math.sin(k * 6.5 + y * 1.1 + (a > 0 ? 0.7 : 0));
      const crease = (Math.abs(f) ** 0.5 - 0.6) * (0.16 + 0.2 * sag) * sstep(0.2, 0.7, k);
      return amp * Math.exp(-((a / 0.5) ** 2)) + crease + 0.1 * sag * Math.sin(a * 3 + 1.1);
    };
    const vrg = (y, cx, rf, rb, rs, nose = 0) => ({ c: V(cx, y, 0), t: V(0, 1, 0), f: V(1, 0, 0), rf, rb, rl: rs, rr: rs, n: 2.1, bump: vb(nose) });
    mb.loft([
      vrg(58.4, 0.6, 4.3, 3.6, 4.6), vrg(59.6, 0.6, 3.75, 3.2, 3.8), vrg(60.9, 0.85, 3.65, 3.35, 3.6), vrg(62.2, 1.25, 3.9, 3.5, 3.75),
      vrg(63.5, 1.35, 4.3, 3.85, 3.95, 0.2), vrg(64.7, 1.25, 4.5, 4.15, 4.05, 0.72), vrg(65.55, 1.2, 4.4, 4.3, 4.1, 0.8),
      vrg(65.75, 1.2, 4.1, 4.25, 3.95, 0.62),
    ], R.headU, veilSkin, { sub: R.sub, seam: Math.PI });
  }
  // the veil's loose end sagging below the chin onto the chest in a soft V, with ripples
  mb.part('scarf_drape', S.scarf, { group: 'core', data: { kind: 'veil' } });
  {
    const dsk = (p) => { const t = clamp01((61.0 - p.y) / 3.5); return [[BONE.neck, 0.6 * (1 - t)], [BONE.head, 0.4 * (1 - t)], [BONE.chest, t]]; };
    const nu = 12, nv = 6;
    mb.surface(nu, nv, (i, j, out) => {
      const sx = (i / nu) * 2 - 1, t = j / nv;
      const y = 59.4 - 4.4 * t * (1 - 0.6 * Math.abs(sx) ** 1.5);
      const z = -sx * (3.6 - 1.2 * t);
      const x = 5.2 + 0.1 * t - 0.9 * sx * sx + 0.16 * Math.sin(sx * 7 + t * 2.4) * (0.3 + t);
      out.set(x, y, z);
    }, dsk, {});
  }
  // neck cowl: loose scarf gathered around the neck and over the collarbones
  mb.part('scarf_cowl', S.scarf, { group: 'core', data: { kind: 'cowl' } });
  {
    const cs = (p) => { const t = clamp01((p.y - 57.5) / 3); return [[BONE.chest, 1 - t * 0.6], [BONE.neck, t * 0.6]]; };
    const cr = (y, cx, rf, rb, rs) => ({ c: V(cx, y, 0), t: V(0, 1, 0), f: V(1, 0, 0), rf, rb, rl: rs, rr: rs, n: 2.3 });
    mb.loft([cr(55.6, 0.2, 3.9, 3.6, 5.2), cr(57.0, 0.3, 4.3, 3.9, 5.3), cr(58.6, 0.4, 3.9, 3.6, 4.4), cr(59.8, 0.4, 3.3, 3.2, 3.6), cr(60.2, 0.45, 2.9, 2.8, 3.1)], R.torsoU, cs, { sub: R.sub, seam: Math.PI });
  }

  // sand goggles: pushed up on the wrap (tog_head1) or down over the eyes (tog_head2)
  mb.part('goggles_up', S.goggles, { group: 'head', data: { kind: 'goggles' } });
  mb.rbox(V(5.15, 69.4, 0), V(0.5, 0.95, 3.0), 0.42, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0.55, 'YXZ')), [[BONE.tog_head1, 1]], { seg: R.boxSeg2, bend: 0.22, mid: 3 });
  mb.part('goggles_down', S.goggles, { group: 'head', data: { kind: 'goggles' } });
  mb.rbox(V(5.1, 66.75, 0), V(0.5, 0.92, 2.95), 0.42, null, [[BONE.tog_head2, 1]], { seg: R.boxSeg2, bend: 0.24, mid: 3 });
  mb.part('goggle_strap', S.belt, { group: 'head' });
  for (const [bone, y0, tilt] of [[BONE.tog_head1, 69.2, 0.5], [BONE.tog_head2, 66.75, 0.12]]) {
    const pts = [];
    for (let k = 0; k <= 12; k++) {
      const th = 0.42 + (k / 12) * (Math.PI * 2 - 0.84);
      pts.push(V(0.95 + Math.cos(th) * 5.08, y0 - tilt * Math.cos(th) * 1.4 + (Math.cos(th) < 0 ? -0.4 : 0), -Math.sin(th) * 4.62));
    }
    mb.tube(pts, 0, 4, [[bone, 1]], { rect: [0.07, 0.4], n: 8, smooth: 2 });
  }

  } // !noHead
  // cargo pockets low on the thighs + leather knee patches (toggle) + water flask on the hip
  for (const side of H.noCargo ? [] : ['L', 'R']) {   // human bodies: hidden by the skirt anyway
    mb.part('cargo_' + side, S.pants, { group: 'leg' + side, data: { kind: 'pocket' } });
    limbBox(mb, H, R, side, 't', 0.8, 1.4, 3.75, V(0.5, 1.9, 1.7), () => [[BONE['thigh_' + side], 1]], { r: 0.45, bend: 0.12 });
  }
  kneePads(mb, H, R, S, 'tog_knee', 3.9, { depth: 0.7, h: 2.1, w: 2.0 });
  mb.part('flask', S.flask, { group: 'core' });
  mb.ellipsoid(V(-3.2, 35.6, 8.0), V(1.5, 2.1, 0.9), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.75, 0)), 12, 7, rigid('pelvis'), {});
}

// ---- WARDEN gear -----------------------------------------------------------------------------------
function wardenGear(mb, R, H) {
  const { BONE, torsoSkin, rigid } = H;
  const S = STYLE.CT;
  const chestSkin = (p) => torsoSkin(V(p.x, Math.max(p.y, 49.5), p.z));

  // standing (mandarin) collar
  mb.part('collar', S.shirt, { group: 'core', data: { kind: 'collar' } });
  {
    const pts = ringPts(59.9, 2.75, 2.85, 3.05, 2.1, 0.05, 20, 0.18, Math.PI * 2 - 0.18, 0.35);
    mb.tube(pts, 0, 5, () => [[BONE.chest, 0.55], [BONE.neck, 0.45]], { rect: [0.12, 0.75], n: 6, smooth: 2 });
  }
  // epaulettes
  mb.part('epaulette', S.shirt, { group: 'core', data: { kind: 'collar' } });
  for (const s of [-1, 1]) {
    const c = V(-0.1, 58.55, 5.25 * s);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.38 * -s, 0, 0, 'XYZ'));
    mb.rbox(c, V(1.0, 0.11, 2.1), 0.1, q, (p) => torsoSkin(V(p.x, 57, p.z)), { seg: 1 });
  }

  // low-profile plate carrier: crisp front/back plates, laser-cut cummerbund, flat pouches
  mb.part('plates', S.carrier, { group: 'core', data: { kind: 'plate' } });
  const ftop = (th) => 55.8 - 2.1 * Math.max(0, (Math.abs(th) - 0.3) / 0.55) ** 2;
  panel(mb, H, { th0: -0.88, th1: 0.88, offIn: 0.3, offOut: 1.45, bot: 45.0, top: ftop, nu: R.torsoU, nv: 8, skin: chestSkin });
  panel(mb, H, { th0: Math.PI - 0.92, th1: Math.PI + 0.92, offIn: 0.3, offOut: 1.35, bot: 45.4, top: (th) => 56.6 - 1.4 * Math.max(0, (Math.abs(Math.PI - Math.abs(th)) - 0.4) / 0.52) ** 2, nu: R.torsoU, nv: 8, skin: chestSkin });
  mb.part('cummerbund', S.carrierLaser, { group: 'core', data: { kind: 'cummer' } });
  panel(mb, H, { th0: 0.72, th1: Math.PI - 0.72, offIn: 0.2, offOut: 0.75, bot: 44.8, top: 50.0, nu: 12, nv: 6, skin: torsoSkin });
  panel(mb, H, { th0: -Math.PI + 0.72, th1: -0.72, offIn: 0.2, offOut: 0.75, bot: 44.8, top: 50.0, nu: 12, nv: 6, skin: torsoSkin });
  mb.part('pc_strap', S.carrierStrap, { group: 'core' });
  for (const s of [-1, 1]) {
    const f = H.torsoSurf(55.1, 0.52 * -s, 1.25).p, b = H.torsoSurf(55.8, Math.PI + 0.52 * s, 1.2).p;
    const pts = [f, V(2.1, 58.3, 4.0 * s), V(0.1, 59.4, 4.45 * s), V(-2.0, 58.8, 4.15 * s), b];
    mb.tube(pts, 0, 6, (p) => torsoSkin(V(p.x, 56, p.z)), { rect: [1.05, 0.3], n: 6, smooth: 3, up: V(0, 1, 0) });
  }
  // ID panel with the badge, two flat mag pouches, radio + handset
  mb.part('id_panel', S.idPanel, { group: 'core' });
  {
    const h = V(0.18, 1.25, 2.6);
    const [c, q] = onTorso(H, 52.8, 0, 1.45, h.x);
    mb.rbox(c, h, 0.15, q, chestSkin(c), { seg: 1, bend: 0.03 });
  }
  mb.part('mag_pouch', S.pouch, { group: 'core' });
  for (const th of [-0.27, 0.27]) {
    const h = V(0.55, 1.55, 1.2);
    const [c, q] = onTorso(H, 47.4, th, 1.45, h.x);
    mb.rbox(c, h, 0.22, q, chestSkin(c), { seg: R.boxSeg, mid: 2 });
  }
  mb.part('radio', S.polymerDark, { group: 'core' });
  {
    const [c, q] = onTorso(H, 48.2, 1.45, 0.75, 0.75);
    mb.rbox(c, V(0.75, 1.9, 1.05), 0.3, q, chestSkin(c), { seg: 1 });
    const a0 = c.clone().add(V(-0.2, 1.9, 0.1));
    mb.tube([a0, a0.clone().add(V(-0.2, 2.6, 0))], (t) => 0.17 - 0.05 * t, 5, chestSkin(c), {});
    const [c2, q2] = onTorso(H, 54.3, 0.62, 1.4, 0.35);
    mb.rbox(c2, V(0.35, 0.75, 0.55), 0.18, q2, chestSkin(c2), { seg: 1 });
  }
  // duty belt + holster on the right thigh + pouch
  mb.part('belt', S.belt, { group: 'core' });
  mb.tube(waistRing(H, 40.8, 4.7, 5.0, 7.25, 2.4, 0.3, 28, 0.35), 0, 4, [[BONE.pelvis, 1]], { rect: [0.25, 0.8], n: 8, closed: true });
  mb.part('buckle', S.metal, { group: 'core' });
  mb.rbox(V(5.15, 40.8, 0), V(0.18, 0.62, 1.05), 0.1, null, rigid('pelvis'), { seg: 1 });
  mb.part('belt_pouch', S.pouch, { group: 'core' });
  mb.rbox(V(-2.8, 40.3, -7.3), V(0.85, 1.3, 1.2), 0.28, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -1.9, 0)), rigid('pelvis'), { seg: R.boxSeg });
  mb.part('holster', S.polymerDark, { group: 'legR' });
  limbBox(mb, H, R, 'R', 't', 0.2, 1.45, 4.0, V(0.8, 3.0, 1.5), () => [[BONE.thigh_R, 1]], { r: 0.35 });
  sling(mb, H, S, 2.0, S.polymerDark, 0.9);

  if (!H.noHead) {
  // headgear: peaked field cap (tog_head1) or open helmet with a short visor peak (tog_head2)
  const capSkin = [[BONE.tog_head1, 1]];
  mb.part('cap', S.cap, { group: 'head', data: { kind: 'cap' } });
  const capLat = (th) => 0.33 + 0.05 * Math.cos(th);
  const cpt = shell(mb, R, V(1.05, 67.0, 0), 4.3, 4.55, 3.78, capLat, capSkin, { nv: 6, flatTop: true });
  {
    // band round the head opening: the cap is a separate fabric shell with a thick edge
    const rim = [];
    for (let k = 0; k < 36; k++) { const th = (k / 36) * Math.PI * 2; rim.push(cpt(th, capLat(th) + 0.02, V(0, 0, 0))); }
    mb.tube(rim, 0.2, 5, capSkin, { closed: true });
    // crown button
    mb.ellipsoid(cpt(0, Math.PI / 2, V(0, 0, 0)).add(V(0, 0.05, 0)), V(0.32, 0.14, 0.32), null, 10, 4, capSkin, {});
  }
  mb.part('cap_brim', S.cap, { group: 'head', data: { kind: 'brim' } });
  mb.rbox(V(5.55, 68.45, 0), V(1.35, 0.07, 2.75), 0.06, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -0.16, 'YXZ')), capSkin, { seg: 1, bend: 0.17, mid: 3 });
  const helmSkin = [[BONE.tog_head2, 1]];
  mb.part('helmet', S.helmet, { group: 'head', data: { kind: 'helmet' } });
  const lat0 = (th) => 0.05 + 0.22 * Math.cos(th) + 0.28 * Math.sin(th) ** 2;
  const hpt = shell(mb, R, V(1.05, 67.25, 0), 4.95, 5.2, 4.6, lat0, helmSkin, { nv: 7, bump: (th, la) => 0.035 * Math.exp(-((Math.sin(th) / 0.12) ** 2)) * Math.max(0, Math.sin(la)) });
  mb.part('helmet_rim', S.rubber, { group: 'head' });
  {
    const rim = [];
    for (let k = 0; k < 32; k++) { const th = (k / 32) * Math.PI * 2; rim.push(hpt(th, lat0(th) + 0.01, V(0, 0, 0))); }
    mb.tube(rim, 0.26, 5, helmSkin, { closed: true });
    // short visor peak (brow guard), side rails, one comms earpiece
    mb.part('helmet_hw', S.polymerDark, { group: 'head' });
    mb.rbox(hpt(0, lat0(0) + 0.07, V(0, 0, 0)).add(V(0.75, -0.05, 0)), V(0.95, 0.1, 2.7), 0.08, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -0.25, 'YXZ')), helmSkin, { seg: 1, bend: 0.2, mid: 3 });
    for (const s of [-1, 1]) {
      const pr = hpt(Math.PI / 2 * -s, 0.32, V(0, 0, 0));
      mb.rbox(pr.add(V(0.2, 0, 0.12 * s)), V(2.0, 0.3, 0.2), 0.08, null, helmSkin, { seg: 1 });
    }
    mb.ellipsoid(V(0.95, 66.0, -4.0), V(1.0, 1.25, 0.65), null, 10, 6, helmSkin, {});
  }
  // clear ballistic glasses with the helmet
  mb.part('glasses', S.glasses, { group: 'head', data: { kind: 'goggles' } });
  mb.rbox(V(5.18, 66.82, 0), V(0.16, 0.48, 2.75), 0.14, null, helmSkin, { seg: 1, bend: 0.2, mid: 3 });

  } // !noHead
  // trouser pocket + knee pads
  mb.part('cargo', S.pants, { group: 'legL', data: { kind: 'pocket' } });
  limbBox(mb, H, R, 'L', 't', 0.45, 1.4, 3.35, V(0.35, 2.4, 1.75), () => [[BONE.thigh_L, 1]], { r: 0.3, bend: 0.12 });
  kneePads(mb, H, R, S, 'calf_', 3.25);
}

// ---- styles -------------------------------------------------------------------------------------
export const STYLE = {
  T: {
    sleeve: 'full',
    sleeveBag: 1.22,
    pantsBag: 0.85,
    pants: faded(R_TROUSER, { wrinkle: trouserDetail, dust: 1.1, dustTop: 22 }),
    shirt: faded(R_TUNIC, { detail: tunicDetail, dust: 0.5, dustTop: 30, fadeAmt: 0.25 }),
    neck: facePaint({ skin: 0x80644f, stubble: 0.7, iris: 0x3a2818 }),
    head: facePaint({ skin: 0x80644f, stubble: 0.7, iris: 0x3a2818 }),
    skin: leather({ color: 0x5a3c26, rough: 0.7 }),
    wrap: scarfPaint(0xc7b597, { line: 0x6b5a44, band: false, dust: 0.25 }),
    scarf: scarfPaint(R_SCARF, { line: 0x6a4e36, band: 0x7a3524, dust: 0.2 }),
    sash: faded(R_SASH, { dust: 0.2, fadeAmt: 0.1 }),
    glove: glovePaint(0x5c3d26),
    boot: bootPaint(0x9a7a56, { dust: 0.8, suede: true, toeCap: 0x6e5038, scuff: true }),
    sole: rubberSole(0x2a2520),
    canvas: canvasPaint(0xa58e68),
    pouchFlap: canvasPaint(0xa58e68, { flap: 0.62 }),
    strap: leatherStrap(0x6a4529),
    belt: leatherStrap(0x4e3220),
    flask: leather({ color: 0x7a5a3a, rough: 0.5 }),
    metal: metal({ color: 0x9c7c44, rough: 0.4, metal: 0.9 }),
    goggles: lensPaint({ frame: 0x4a3626, amber: true, worn: true }),
    kneepad: leather({ color: 0x4e3826, rough: 0.7 }),
    gear: raiderGear,
  },
  CT: {
    sleeve: 'full',
    pantsBag: 0.18,
    pants: cloth({ color: 0x4b5763, wrinkle: trouserStripe, dust: 0.55, dustTop: 13, mottle: 0.08 }),
    shirt: cloth({ color: 0x5b6a78, detail: uniformDetail, mottle: 0.07 }),
    neck: facePaint({ skin: 0x947a6e, stubble: 0.3, iris: 0x4a5a5e, hair: 0x2a2018 }),
    head: facePaint({ skin: 0x947a6e, stubble: 0.3, iris: 0x4a5a5e, hair: 0x2a2018 }),
    skin: leather({ color: 0x242628, rough: 0.6 }),
    glove: glovePaint(0x2a2c2e, { pad: 0x3a3c3e }),
    boot: bootPaint(0x1e1e20, { dust: 0.35, lace: 0x111111, rough: 0.4, toeCap: 0x151517 }),
    sole: rubberSole(0x18181a),
    carrier: carrierPaint(0x3b434c),
    carrierLaser: carrierPaint(0x3b434c, { laser: true }),
    carrierStrap: carrierPaint(0x363e46),
    idPanel: carrierPaint(0x3b434c, { badge: true }),
    pouch: carrierPaint(0x3f4750, { flap: 0.72 }),
    belt: carrierPaint(0x1e2124),
    cap: capPaint(0x4f5d6b),
    helmet: helmetPaint(0x4c5866),
    rubber: flat(0x1c1c1c, 0.85),
    polymerDark: polymer({ color: 0x202224, rough: 0.5, wear: 0.2 }),
    metal: metal({ color: 0x8a8d90, rough: 0.3, metal: 0.95 }),
    glasses: lensPaint({ frame: 0x1a1c1e }),
    strap: nylon({ color: 0x1e1f21 }),
    kneepad: polymer({ color: 0x25292d, rough: 0.5, wear: 0.35, wearColor: 0x7a8088 }),
    gear: wardenGear,
  },
};

/**
 * Per-variant looks on a shared atlas: vertex-colour tints multiply baked parts (matched by part
 * name), and `hide` collapses gear toggle bones. Index = variant % length.
 * Raider bases are painted pale so the tints set the hue: rust / ochre / faded indigo / sand,
 * with one saturated accent each (the sash).
 */
export const VARIANTS = {
  T: [
    { name: 'raider_indigo', tint: { '^scarf': [0.2, 0.28, 0.7], '^(shirt|sleeve|skirt)': [1.0, 0.84, 0.6], '^(hips|leg|cargo)': [0.98, 0.88, 0.72], '^sash': [0.9, 0.12, 0.08], '^wrap': [0.62, 0.66, 0.82] }, hide: ['tog_head2', 'tog_kneeL', 'tog_kneeR'] },
    { name: 'raider_rust', tint: { '^scarf': [1.0, 0.92, 0.8], '^(shirt|sleeve|skirt)': [0.82, 0.36, 0.2], '^(hips|leg|cargo)': [0.86, 0.78, 0.64], '^sash': [0.1, 0.6, 0.62], '^wrap': [0.95, 0.82, 0.66] }, hide: ['tog_head1'] },
    { name: 'raider_ochre', tint: { '^scarf': [1.0, 0.6, 0.18], '^(shirt|sleeve|skirt)': [0.98, 0.9, 0.74], '^(hips|leg|cargo)': [0.38, 0.44, 0.7], '^sash': [0.95, 0.66, 0.1], '^wrap': [0.78, 0.6, 0.42], '^(head|neck)$': [0.86, 0.8, 0.76] }, hide: ['tog_head1', 'tog_head2', 'tog_kneeL', 'tog_kneeR'] },
  ],
  CT: [
    { name: 'warden_patrol', tint: {}, hide: ['tog_head2'] },
    { name: 'warden_line', tint: { '^(shirt|sleeve|collar|epaulette|hips|leg|cargo)': [0.82, 0.86, 0.92], '^(plates|cummer|pc_strap|mag_pouch|id_panel)': [0.78, 0.8, 0.84], '^(head|neck)$': [0.84, 0.74, 0.68] }, hide: ['tog_head1'] },
    { name: 'warden_post', tint: { '^(plates|cummer|pc_strap|mag_pouch|id_panel)': [2.15, 1.9, 1.45], '^helmet$': [1.35, 1.28, 1.12], '^(shirt|sleeve|collar|epaulette)': [1.12, 1.1, 1.06], '^(head|neck)$': [0.7, 0.58, 0.5] }, hide: ['tog_head1'] },
  ],
};
