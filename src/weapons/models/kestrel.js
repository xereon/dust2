// KESTREL line: Warden-issue weapons. Hard-anodised machined aluminium in slate and graphite,
// slate polymer with stippled grip fields, octagonal handguards with staggered trapezoid slots,
// wedge-hooded reflex sights, faceted compensators, left-side non-reciprocating charging
// handles. Original designs:
//   AR-7 (m4a4)      carbine: monolithic upper, octagonal free-float guard, triangular
//                    skeleton stock on a buffer tube, windowed polymer magazine
//   AR-7S (m4a1s)    AR-7 with an octagonal suppressor sleeve
//   SR-8 (scar20)    long semi-auto marksman rifle on the AR-7 architecture, fluted barrel
//   CR-3 (famas)     compact bullpup carbine with a raised rail spine
//   AR-9 (aug)       bullpup rifle with a block-mounted prism optic and folding foregrip
//   SM-4 (mp9)       polymer machine pistol, mag in the grip, angular foregrip
//   PDW-2 (mp7)      slim PDW with a telescoping wire stock and a long rail
//   PDW-6 (p90)      bullpup PDW: magazine behind the grip, integrated front hand-stop
import * as G from './geo.js';
import { H, RH, LHg, LHv, MAGG, grip, guard, trigger, boxMag, linearComp, reflexSight, scope, octGuard, screws, swivel, rail, moulded, kestrelMark, DEG } from './kit.js';

const { side, cross, lathe, cyl, box, deform } = G;

/** Left-side charging handle (part 'bolt'): a slim lever in a slot on the upper. */
function sideCharger(b, u, y = 0.45) {
  b.add('dark', side([[u - 0.3, y - 0.12], [u + 2.6, y - 0.12], [u + 2.6, y + 0.12], [u - 0.3, y + 0.12]], 0.02, { x: -0.54, bevel: 0 }));
  b.part('bolt', [-0.6, y, -u]);
  b.add('anod_dark', side([[u - 0.1, y - 0.1], [u + 0.5, y - 0.1], [u + 0.5, y + 0.1], [u - 0.1, y + 0.1]], 0.3, { x: -0.68, r: 0.04, bevel: 0.02 }));
  b.add('anod_dark', side([[u - 0.15, y - 0.25], [u + 0.45, y - 0.2], [u + 0.4, y + 0.25], [u - 0.1, y + 0.3]], 0.22, { x: -0.92, r: 0.1, bevel: 0.04 }));
  b.anchor('charge', [-0.9, y, -u]);
  b.part('body');
}

/** Triangular skeleton stock on a buffer tube with a cheek riser and rubber pad. */
function skeletonStock(b, len = 8.0, o = {}) {
  b.add('anod_dark', cyl(0.58, 0.58, len - 1.0, 20, { u0: -(len - 1.0) }), { p: [0, 0.1, 0] });
  b.add('anod_dark', lathe([[0.62, -0.6], [0.7, -0.5], [0.7, 0.0], [0.6, 0.05]], 20), { p: [0, 0.1, 0] });
  const L = len;
  b.add('poly_slate', side([[-(L - 3.3), 0.8], [-(L + 0.05), 0.75], [-(L + 0.15), 0.4], [-(L + 0.15), -4.3], [-(L - 0.25), -4.5], [-(L - 3.6), -0.75]], 1.25,
    { r: 0.25, bevel: 0.16, bseg: 3, holes: [[[-(L - 0.55), 0.2, 0.2], [-(L - 0.55), -3.4, 0.25], [-(L - 2.9), -0.5, 0.2]]] }));
  b.add('rubber', side([[-(L + 0.55), 0.85], [-(L + 0.1), 0.8], [-(L + 0.1), -4.45], [-(L + 0.55), -4.4]], 1.4, { r: 0.18, bevel: 0.08 }));
  if (o.riser !== false) b.add('poly_slate', side([[-(L - 3.6), 0.6], [-(L + 0.0), 0.6], [-(L + 0.0), 1.35], [-(L - 3.2), 1.25]], 1.05, { r: 0.18, bevel: 0.12 }));
  if (b.detail) {
    b.add('anod_slate', box(0.18, 0.5, 0.9, { r: 0.06 }), { p: [0, -0.62, (L - 2.6)] });
    swivel(b, 'steel', [-0.7, 0.1, L - 1.6], [0, 90, 0], 0.3);
  }
}

// ================================= AR-7 / AR-7S / SR-8 =========================================
function ar7(b, P) {
  const D = b.detail;
  const E = P.recEnd ?? 7.2;
  const up = [[-0.52, -0.55], [0.52, -0.55], [0.52, 0.7, 0.04], [0.36, 0.95, 0.04], [-0.36, 0.95, 0.04], [-0.52, 0.7, 0.04]];
  b.add('anod_slate', cross(up, E, { u0: 0, bevel: 0.05 }));
  rail(b, 'anod_slate', 0.1, E + (P.hgLen ?? 12.3) - 0.3, 0.92, { w: 0.84 });
  if (D) {
    b.add('dark', side([[2.6, -0.15], [5.0, -0.15], [5.0, 0.5], [2.6, 0.5]], 0.02, { x: 0.53, bevel: 0 }));
    b.add('anod_dark', side([[2.55, -0.22], [5.05, -0.22], [5.05, -0.05], [2.55, -0.05]], 0.07, { x: 0.56, bevel: 0.02, r: 0.03 }));
    b.add('anod_slate', side([[1.4, 0.1], [2.4, 0.1], [2.3, 0.65], [1.6, 0.65]], 1.32, { r: 0.12, bevel: 0.06 }));
    for (const s of [1, -1]) b.add('anod_dark', side([[0.6, 0.05], [1.3, 0.05], [1.3, 0.6], [0.6, 0.6]].map((p) => [...p, 0.08]), 0.03, { x: s * 0.525, bevel: 0.01 }));
  }
  sideCharger(b, 5.6, 0.45);
  b.add('poly_slate', side([[-0.1, -0.55], [E, -0.55], [E, -0.95], [P.mag.u1 + 0.25, -1.35], [P.mag.u0 - 0.3, -1.35], [P.mag.u0 - 0.6, -1.0], [0.4, -1.05], [-0.1, -0.85]], 1.02, { r: 0.08, bevel: 0.06 }));
  b.add('poly_slate', side([[P.mag.u0 - 0.35, -0.95], [P.mag.u1 + 0.35, -0.95], [P.mag.u1 + 0.25, -1.7], [P.mag.u0 - 0.2, -1.75]], 1.24, { r: 0.08, bevel: 0.08 }));
  if (D) {
    screws(b, [[[0.52, -0.75, -0.55], 'x'], [[-0.52, -0.75, -0.55], '-x'], [[0.52, -0.7, -(E - 0.4)], 'x'], [[-0.52, -0.7, -(E - 0.4)], '-x']], 0.1);
    for (const s of [1, -1]) b.add('anod_dark', side([[0.9, -0.55], [1.5, -0.45], [1.55, -0.75], [0.95, -0.8]], 0.08, { x: s * 0.56, r: 0.06, bevel: 0.02 }));
    b.add('anod_dark', box(0.1, 0.32, 0.32, { r: 0.05 }), { p: [0.56, -0.92, -(P.mag.u0 - 0.6)] });
    b.add('anod_dark', side([[P.mag.u0 - 0.2, -0.55], [P.mag.u0 + 0.6, -0.55], [P.mag.u0 + 0.55, -0.85], [P.mag.u0 - 0.15, -0.85]], 0.08, { x: -0.56, r: 0.05 }));
  }
  grip(b, 'stipple_slate', { u0: 0.25, u1: 1.95, v0: -1.0, L: 3.95, ang: 17, w: 1.08, swell: 0.1, grooves: 1, beaver: 0.15 });
  guard(b, 'poly_slate', 1.95, 4.3, -0.95, 0.5, 0.95, { angular: true });
  trigger(b, 2.9, -1.0, 'anod_dark', { flat: true });
  const hg0 = E, hgL = P.hgLen ?? 12.3;
  octGuard(b, 'anod_slate', hg0, hgL, 0.92, 0.12, { rail: false });
  if (D) {
    b.add('anod_dark', cyl(0.24, 0.24, 0.3, 14, { axis: 'x' }), { p: [-0.78, -0.2, -(hg0 + 1.0)] });
    b.add('poly_slate', side([[hg0 + hgL - 2.0, -0.72], [hg0 + hgL - 1.2, -0.72], [hg0 + hgL - 1.35, -1.25], [hg0 + hgL - 1.75, -1.25]], 0.8, { r: 0.12, bevel: 0.08 }));
  }
  const bEnd = P.barrelEnd, br = P.barrelR ?? 0.33;
  b.add('anod_dark', lathe([[0.36, hg0 + hgL - 0.5], [br, hg0 + hgL], [br, bEnd]], 18));
  if (P.fluted && D) for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; b.add('dark', box(0.05, 0.08, bEnd - hg0 - hgL - 0.6, { r: 0.03 }), { p: [Math.cos(a) * br, Math.sin(a) * br, -(hg0 + hgL + (bEnd - hg0 - hgL) / 2)], r: [0, 0, a / DEG] }); }
  if (P.comp !== false) linearComp(b, 'anod_dark', bEnd, 0.42, P.muzzleU - bEnd);
  skeletonStock(b, P.stockLen ?? 8.0);
  boxMag(b, { u0: P.mag.u0, u1: P.mag.u1, v0: -1.0, len: P.mag.len ?? 7.0, curve: P.mag.curve ?? 0.75, mat: 'poly_black', base: 'poly_black', w: 0.9, window: P.mag.window ?? 7, ribs: [0.16, 0.84], pivotFront: true });
  if (P.optic === 'reflex') reflexSight(b, 'anod_dark', 2.4, 0.92 + 0.24);
  b.anchor('muzzle', [0, 0, -P.muzzleU]);
  b.anchor('eject', [0.62, 0.25, -3.9]);
  b.anchor('pivot', [0, -1.0, -5.5]);
}

function arCfg(lu, lv, extra = {}) {
  return {
    ...H(RH(0.8, -2.2, 16), LHg(lu, lv + 0.06, -0.55), {
      magGrab: MAGG(5.6, -3.2),
      chargeGrab: { p: [-1.25, 0.55, -5.9], across: [0, -0.1, 1], palm: [0.9, -0.3, 0], pose: 'pinch' },
    }),
    magPivot: 'straight', boltTravel: 2.4, inspectL: [0.5, -3.2, -6.5], ...extra,
  };
}

export function buildAR7(b) {
  ar7(b, { mag: { u0: 4.45, u1: 6.9 }, barrelEnd: 21.6, muzzleU: 23.35, optic: 'reflex' });
  return arCfg(11.2, -1.18);
}

export function buildAR7S(b) {
  ar7(b, { mag: { u0: 4.45, u1: 6.9, len: 5.0, curve: 0.2, window: 5 }, hgLen: 11.4, barrelEnd: 19.2, muzzleU: 19.2, comp: false, optic: 'reflex' });
  b.add('anod_dark', lathe([[0.3, 18.6], [0.36, 18.7], [0.36, 19.2], [0.2, 19.22]], 16));
  b.part('silencer', [0, 0, -19.0]);
  const oct = []; for (let i = 0; i < 8; i++) { const a = (i + 0.5) * Math.PI / 4; oct.push([Math.cos(a) * 0.72, Math.sin(a) * 0.72, 0.06]); }
  b.add('anod_dark', cross(oct, 7.4, { u0: 19.0, bevel: 0.06 }));
  b.add('anod_slate', cross(oct.map((p) => [p[0] * 1.04, p[1] * 1.04, 0.05]), 0.5, { u0: 19.05, bevel: 0.04 }));
  b.add('anod_slate', cross(oct.map((p) => [p[0] * 1.04, p[1] * 1.04, 0.05]), 0.45, { u0: 25.95, bevel: 0.04 }));
  if (b.detail) for (let i = 0; i < 5; i++) for (const fa of [1, 3, 5, 7]) {
    const a = fa * Math.PI / 4, rr = 0.72 * Math.cos(Math.PI / 8) + 0.005;
    b.add('dark', box(0.03, 0.18, 0.5, { r: 0.03 }), { p: [Math.cos(a) * rr, Math.sin(a) * rr, -(20.3 + i * 1.1)], r: [0, 0, a / DEG] });
  }
  b.add('dark', cyl(0.2, 0.2, 0.05, 12, { u0: 26.42 }));
  b.anchor('muzzle_s', [0, 0, -27.0]);
  b.anchor('silGrab', [0, 0, -23.5]);
  b.part('body');
  const cfg = arCfg(11.0, -1.14, { silencer: true });
  cfg.hands.silGrab = { p: [-0.95, 0, -23.5], across: [0, 0.1, 1], palm: [0.95, 0.2, 0], pose: 'cup' };
  return cfg;
}

export function buildSR8(b) {
  ar7(b, { mag: { u0: 4.6, u1: 7.05, len: 5.2, curve: 0.2, window: 5 }, hgLen: 14.2, barrelEnd: 24.8, muzzleU: 26.8, fluted: true, barrelR: 0.42, stockLen: 9.0 });
  b.add('anod_dark', box(1.2, 0.5, 0.8, { r: 0.12 }), { p: [0, -0.95, -19.8] });
  for (const s of [-1, 1]) b.add('anod_slate', G.tube([[0.42 * s, -1.1, -19.6], [0.42 * s, -1.15, -16.0], [0.42 * s, -1.1, -13.0]], 0.15, { rs: 8 }));
  scope(b, 2.4, { u0: -1.5, len: 13.6, tube: 0.59, obj: 1.15, oc: 0.85, mat: 'anod_dark', mount: 'block', rings: [1.8, 7.2] });
  return {
    ...H(RH(0.9, -2.2, 16), LHg(14.5, -1.7, -0.55), { magGrab: MAGG(5.8, -3.4), chargeGrab: { p: [-1.25, 0.55, -5.9], across: [0, -0.1, 1], palm: [0.9, -0.3, 0], pose: 'pinch' } }),
    scope: true, magPivot: 'straight', boltTravel: 3.0,
  };
}

// ================================= bullpups: CR-3 / AR-9 / PDW-6 ===============================
/**
 * Kestrel bullpup shell. P: { gripU (front of grip top), trigU, magU ([u0, u1] behind the grip),
 * frontU (shell nose), buttU (negative), muzzleU, top ('spine' | 'optic'), fore ('cradle' |
 * 'vgrip' | 'stop'), foreU, hgLen, magLen }.
 */
function bullpup(b, P) {
  const D = b.detail;
  const f = P.frontU, bt = P.buttU;
  const outline = [[bt, 1.0, 0.25], [f - 1.0, 1.0, 0.3], [f, 0.5, 0.3], [f, -0.95, 0.3], [P.trigU + 1.4, -1.25, 0.3], [bt + 2.2, -1.3, 0.6], [bt + 0.6, -4.6, 0.3], [bt, -4.6, 0.15]];
  b.add('poly_slate', deform(side(outline, 1.7, { r: 0.25, bevel: 0.22, bseg: 3, cseg: 4 }), (v) => {
    const u = -v.z;
    if (v.y < -1.2) v.x *= 0.82;
    if (u > f - 2.5 && v.y > 0.2) v.x *= 0.9;
  }, 50));
  if (D) for (const s of [-1, 1]) {
    b.add('poly_black', side([[bt + 0.8, 0.6], [P.magU[1] + 0.6, 0.6], [P.magU[1] + 0.9, -0.95], [bt + 1.6, -0.95]].map((p) => [...p, 0.2]), 0.08, { x: s * 0.86, bevel: 0.03 }));
    b.add('stipple_slate', side([[bt + 0.6, -1.5], [bt + 2.2, -1.5], [bt + 1.2, -4.1], [bt + 0.4, -4.1]].map((p) => [...p, 0.2]), 0.08, { x: s * 0.72, bevel: 0.03 }));
  }
  b.add('rubber', side([[bt - 0.45, 1.05], [bt + 0.05, 1.05], [bt + 0.05, -4.65], [bt - 0.45, -4.55]], 1.5, { r: 0.2, bevel: 0.08 }));
  if (D) {
    const fx = 0.85;   // shell flank (after the bevel)
    for (const s of [-1, 1]) {
      // panel parting lines: spine seam, a vertical joint behind the magwell, the nose cap joint
      b.add('dark', box(0.03, 0.035, f - bt - 1.6, { r: 0.01 }), { p: [s * fx, 0.62, -(bt + f) / 2 - 0.3] });
      b.add('dark', box(0.03, 2.1, 0.035, { r: 0.01 }), { p: [s * fx, -0.25, -(P.magU[1] + 1.25)], r: [6, 0, 0] });
      b.add('dark', box(0.03, 1.35, 0.035, { r: 0.01 }), { p: [s * fx, -0.15, -(f - 1.6)] });
      // cooling vents ahead of the trigger: raked slots in a recessed tray
      b.add('poly_black', side([[f - 3.4, -0.55], [f - 1.9, -0.55], [f - 1.9, 0.3], [f - 3.4, 0.3]].map((p) => [...p, 0.12]), 0.04, { x: s * fx, bevel: 0.015 }));
      for (let i = 0; i < 5; i++) b.add('dark', box(0.05, 0.62, 0.09, { r: 0.03 }), { p: [s * (fx + 0.01), -0.12, -(f - 3.15 + i * 0.28)], r: [-18, 0, 0] });
      // stippled grip zone on the forward shell (support-hand area) + screw bosses
      b.add('stipple_slate', side([[P.trigU + 1.5, -1.15], [f - 0.4, -0.95], [f - 0.4, -0.65], [P.trigU + 1.5, -0.7]].map((p) => [...p, 0.1]), 0.05, { x: s * fx, bevel: 0.015 }));
      for (const uu of [bt + 1.4, P.magU[1] + 2.0, f - 1.0]) G.screw(b, 'steel', [s * (fx + 0.02), 0.25, -uu], 0.08, s > 0 ? 'x' : '-x');
    }
    // moulded maker marks on the left flank: falcon mark, model name, maker line
    // (on the graphite side insert, whose face sits at x = 0.9)
    kestrelMark(b, 'poly_slate', -0.905, bt + 2.0, -0.2, 0.38);
    moulded(b, 'poly_slate', P.name || 'KESTREL', -0.905, bt + 4.6, -0.5, 0.07);
    moulded(b, 'poly_slate', 'KESTREL', -0.905, bt + 4.6, 0.05, 0.05);
  }
  if (P.top === 'optic') {
    b.add('anod_dark', side([[P.magU[0] - 0.6, 0.95], [f - 1.4, 0.95], [f - 2.0, 1.7], [P.magU[0] + 0.2, 1.75]], 1.1, { r: 0.2, bevel: 0.12 }));
    scope(b, 2.6, { u0: P.magU[0] - 1.6, len: 7.2, tube: 0.55, obj: 0.82, oc: 0.72, tr: 0.36, th: 0.45, mat: 'anod_dark', parallax: false, mount: 'block', rings: [P.magU[0] + 0.4, P.magU[0] + 3.4] });
  } else {
    b.add('anod_slate', side([[P.magU[0] - 0.2, 0.95], [f - 0.6, 0.95], [f - 0.6, 1.4], [P.magU[0] + 0.2, 1.55]], 0.92, { r: 0.12, bevel: 0.08 }));
    rail(b, 'anod_slate', P.magU[0] + 0.2, f - P.magU[0] - 1.0, 1.42, { w: 0.82 });
    reflexSight(b, 'anod_dark', P.trigU - 2.0, 1.42 + 0.24, { len: 2.0 });
  }
  b.part('bolt', [0, 1.2, -(P.trigU + 1.0)]);
  b.add('anod_dark', side([[P.trigU + 0.6, 0.85], [P.trigU + 1.4, 0.85], [P.trigU + 1.4, 1.25], [P.trigU + 0.6, 1.25]], 0.3, { x: -0.95, r: 0.08, bevel: 0.04 }));
  b.anchor('charge', [-1.0, 1.05, -(P.trigU + 1.0)]);
  b.part('body');
  const hl = P.hgLen ?? 4.5;
  octGuard(b, 'anod_slate', f - 0.4, hl, 0.78, 0.0, { rail: P.top !== 'optic' });
  b.add('anod_dark', lathe([[0.32, f + hl - 0.6], [0.3, f + hl], [0.3, P.muzzleU - 1.5]], 16));
  linearComp(b, 'anod_dark', P.muzzleU - 1.5, 0.38, 1.5);
  grip(b, 'stipple_slate', { u0: P.gripU - 1.5, u1: P.gripU, v0: -1.25, L: 3.9, ang: 14, w: 1.1, swell: 0.1, grooves: 1 });
  guard(b, 'poly_slate', P.gripU, P.trigU + 1.3, -1.2, 1.3, 1.0, { angular: true });
  trigger(b, P.trigU, -1.3, 'anod_dark', { flat: true });
  if (P.fore === 'vgrip') {
    b.add('poly_slate', side([[P.foreU - 0.55, -0.7], [P.foreU + 0.55, -0.7], [P.foreU + 0.45, -3.6], [P.foreU + 0.2, -3.85], [P.foreU - 0.4, -3.85], [P.foreU - 0.55, -3.4]], 1.0, { r: 0.2, bevel: 0.2, bseg: 2 }));
    if (D) b.add('anod_dark', cyl(0.14, 0.14, 1.1, 10, { axis: 'x' }), { p: [0, -0.85, -P.foreU] });
    if (D) for (const s of [-1, 1]) b.add('stipple_slate', side([[P.foreU - 0.4, -1.2], [P.foreU + 0.38, -1.2], [P.foreU + 0.3, -3.3], [P.foreU - 0.35, -3.3]].map((p) => [...p, 0.12]), 0.04, { x: s * 0.5, bevel: 0.012 }));
  } else if (P.fore === 'stop') {
    b.add('poly_slate', side([[P.foreU - 0.6, -0.9], [P.foreU + 0.9, -0.9], [P.foreU + 0.9, -3.2], [P.foreU + 0.5, -3.4], [P.foreU + 0.1, -3.0], [P.foreU - 0.6, -1.5]], 1.25, { r: 0.25, bevel: 0.22, bseg: 3 }));
  }
  boxMag(b, { u0: P.magU[0], u1: P.magU[1], v0: -1.3, len: P.magLen ?? 4.6, curve: P.magCurve ?? 0.25, mat: 'poly_black', base: 'poly_black', w: 0.88, window: 5, pivotFront: false });
  b.anchor('muzzle', [0, 0, -P.muzzleU]);
  b.anchor('eject', [0.9, 0, -(P.magU[1] + 0.5)]);
  b.anchor('pivot', [0, -1.5, -1]);
}

export function buildCR3(b) {
  bullpup(b, { gripU: 5.0, trigU: 5.7, magU: [-4.2, -2.2], frontU: 9.5, buttU: -10.3, muzzleU: 17.1, top: 'spine', fore: 'cradle', hgLen: 5.2, name: 'CR-3' });
  return { ...H(RH(4.35, -2.2, 12), LHg(7.8, -2.3, -0.9), { magGrab: MAGG(-3.2, -3.6), chargeGrab: { p: [-1.2, 1.4, -6.7], across: [0, -0.1, 1], palm: [0.9, -0.3, 0], pose: 'pinch' } }), magPivot: 'straight', boltTravel: 2.4, elbowR: [6, -5, 5] };
}

export function buildAR9(b) {
  bullpup(b, { gripU: 1.0, trigU: 2.6, magU: [-3.6, -1.4], frontU: 7.4, buttU: -11.0, muzzleU: 19.3, top: 'optic', fore: 'vgrip', foreU: 4.9, hgLen: 6.0, magLen: 5.0, name: 'AR-9' });
  return { ...H(RH(0.2, -2.4, 16), LHv(4.9, -3.3), { magGrab: MAGG(-3.8, -4.2) }), magPivot: 'straight', scope: true, boltTravel: 2.4 };
}

export function buildPDW6(b) {
  bullpup(b, { gripU: 0.4, trigU: 2.2, magU: [-3.4, -1.3], frontU: 7.4, buttU: -6.0, muzzleU: 11.3, top: 'spine', fore: 'stop', foreU: 7.2, hgLen: 2.4, magLen: 6.2, magCurve: 0.05, name: 'PDW-6' });
  return {
    ...H({ p: [1.0, -2.6, 0.2], across: [0, -0.96, 0.27], palm: [-0.9, 0, 0.45], pose: 'trigger' }, { p: [-1.1, -2.5, -7.2], across: [0, -0.9, 0.3], palm: [1, 0, -0.15], pose: 'grip' },
      { magGrab: MAGG(-2.6, -4.6) }),
    magPivot: 'straight', boltTravel: 1.8, elbowL: [-4, -8, 5],
  };
}

// ================================= SM-4 / PDW-2 ===============================================
function compactSMG(b, P) {
  const D = b.detail;
  const E = P.recEnd;
  b.add('anod_slate', side([[0, -0.6], [E - 0.6, -0.6], [E, -0.2], [E, 0.55], [E - 0.5, 0.78], [0.2, 0.78], [0, 0.55]], 1.2, { r: 0.1, bevel: 0.08 }));
  rail(b, 'anod_slate', 0.4, E - 1.0, 0.78, { w: 0.82 });
  b.add('poly_slate', side([[0.3, -0.6], [E - 0.4, -0.6], [E - 0.6, -1.0], [P.gripU + 0.2, -1.05], [0.3, -0.95]], 1.15, { r: 0.1, bevel: 0.08 }));
  grip(b, 'stipple_slate', { u0: P.gripU - 1.5, u1: P.gripU, v0: -0.6, L: 4.0, ang: 10, w: 1.12, swell: 0.08 });
  guard(b, 'poly_slate', P.gripU, P.gripU + 2.4, -0.6, 0.55, 1.0, { angular: true });
  trigger(b, P.gripU + 0.8, -0.65, 'anod_dark', { flat: true });
  b.add('anod_dark', lathe([[0.3, E - 0.1], [0.3, P.muzzleU - 1.1]], 14));
  linearComp(b, 'anod_dark', P.muzzleU - 1.1, 0.34, 1.1);
  b.add('poly_slate', side([[P.foreU - 0.5, -0.6], [P.foreU + 0.55, -0.6], [P.foreU + 0.45, -3.3], [P.foreU + 0.7, -3.6], [P.foreU - 0.4, -3.6], [P.foreU - 0.55, -3.3]], 0.92, { r: 0.15, bevel: 0.18, bseg: 2 }));
  if (D) for (let i = 0; i < 4; i++) b.add('dark', box(0.94, 0.05, 0.6, { r: 0.02 }), { p: [0, -1.4 - i * 0.5, -(P.foreU + 0.05)] });
  if (P.stock === 'wire') {
    for (const s of [-1, 1]) b.add('anod_dark', cyl(0.11, 0.11, 6.0, 8, { u0: -6.0 }), { p: [0.45 * s, 0.1, 0] });
    b.add('poly_slate', side([[-6.6, 0.7], [-6.0, 0.7], [-6.0, -2.6], [-6.6, -2.6]], 1.3, { r: 0.25, bevel: 0.1 }));
    b.add('rubber', box(1.35, 3.4, 0.3, { r: 0.12 }), { p: [0, -0.95, 6.75] });
  } else {
    b.add('poly_slate', side([[-0.1, 0.4], [E - 1.5, 0.4], [E - 1.5, -0.2], [-0.1, -0.2]], 0.3, { x: 0.78, r: 0.1, bevel: 0.05 }));
    b.add('rubber', side([[-0.45, 0.6], [0.0, 0.6], [0.0, -1.6], [-0.45, -1.6]], 0.4, { x: 0.78, r: 0.1, bevel: 0.06 }));
  }
  b.part('bolt', [0, 0.95, -0.4]);
  b.add('anod_dark', side([[-0.3, 0.75], [0.4, 0.75], [0.4, 1.05], [-0.3, 1.05]], 1.35, { r: 0.08, bevel: 0.04 }));
  b.part('body');
  if (P.optic) reflexSight(b, 'anod_dark', 1.2, 0.78 + 0.24, { len: 1.9 });
  if (D) b.add('dark', side([[2.4, -0.2], [4.6, -0.2], [4.6, 0.45], [2.4, 0.45]], 0.02, { x: 0.605, bevel: 0 }));
  const t = Math.tan(10 * DEG);
  boxMag(b, { u0: P.gripU - 1.25 - 0.5 * t, u1: P.gripU - 0.25 - 0.5 * t, v0: -1.0, len: P.magLen ?? 7.2, w: 0.8, mat: 'poly_black', base: 'poly_black', rake: -t, ribs: [0.5], lip: false, pivotFront: false });
  b.anchor('muzzle', [0, 0, -P.muzzleU]);
  b.anchor('eject', [0.62, 0.3, -4.5]);
  b.anchor('pivot', [0, -1.5, -4]);
}

export function buildSM4(b) {
  compactSMG(b, { recEnd: 9.2, gripU: 2.8, foreU: 7.3, muzzleU: 11.25, stock: 'fold' });
  return { ...H(RH(1.9, -1.9, 12), LHv(7.3, -2.1), { magGrab: MAGG(2.2, -6.5) }), magPivot: 'straight', boltTravel: 1.5 };
}

export function buildPDW2(b) {
  compactSMG(b, { recEnd: 10.2, gripU: 2.8, foreU: 7.8, muzzleU: 12.6, stock: 'wire', optic: true, magLen: 6.6 });
  return { ...H(RH(1.9, -1.9, 12), LHv(7.8, -2.1), { magGrab: MAGG(2.2, -6.2) }), magPivot: 'straight', boltTravel: 1.5 };
}
