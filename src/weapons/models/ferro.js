// FERRO line (sold to both sides): old-world gunmaking. Deep salt-blued steel, oiled walnut with
// hand-cut checkering panels, engraved scroll plates, brass bead sights. Original designs:
//   Levante (nova)       pump shotgun: round receiver with a scroll plate, ribbed walnut pump,
//                        straight English-style walnut stock
//   Maestrale (xm1014)   gas semi-auto shotgun: long receiver with a vent-rib barrel,
//                        walnut pistol-grip stock, magazine-tube clamp
//   Grecale (mag7)       compact box-fed pump: stubby receiver, magazine in the grip, short
//                        vent-rib barrel, walnut slide
//   Libeccio (ssg08)     light bolt-action: slim walnut sporter stock with a schnabel tip,
//                        fluted bolt, slim scope in low rings
import * as G from './geo.js';
import { H, RH, LHg, MAGG, grip, guard, trigger, boxMag, scope, swivel, flashCone } from './kit.js';

const { side, cross, lathe, cyl, box, sphere, torus, deform } = G;

/** Engraved scroll plate: raised oval with a rim and a few scroll "C" curls (detail only). */
function scrollPlate(b, x, uc, vc, w = 2.6, h = 1.1, s = 1) {
  if (!b.detail) return;
  b.add('stainless', side([[uc - w / 2, vc - h / 2], [uc + w / 2, vc - h / 2], [uc + w / 2, vc + h / 2], [uc - w / 2, vc + h / 2]].map((p) => [...p, Math.min(w, h) * 0.45]), 0.05, { x, bevel: 0.02 }), { c: 0xb8b8b8 });
  for (let i = 0; i < 4; i++) {
    const cu = uc - w * 0.32 + i * w * 0.21, cv = vc + (i % 2 ? 0.12 : -0.12);
    b.add('dark', torus(0.13, 0.018, { rs: 3, ts: 12, arc: Math.PI * 1.5 }), { p: [x + s * 0.03, cv, -cu], r: [0, 90, i * 70] });
  }
}
/** Vented sighting rib on a barrel with a brass bead. */
function ventRib(b, u0, u1, y, mat = 'blued_deep') {
  b.add(mat, side([[u0, y + 0.08], [u1, y + 0.08], [u1, y + 0.18], [u0, y + 0.18]], 0.36, { r: 0.03, bevel: 0.02 }));
  if (b.detail) for (let u = u0 + 0.6; u < u1 - 0.3; u += 1.1) b.add(mat, box(0.18, 0.12, 0.25, { r: 0.03 }), { p: [0, y + 0.02, -u] });
  b.add('brass', sphere(0.09, 10, 8), { p: [0, y + 0.28, -(u1 - 0.2)] });
}
/** Checkered walnut panel (a stipple-textured inset) on both sides. */
function checker(b, pts, w) {
  if (!b.detail) return;
  for (const s of [-1, 1]) b.add('knurl', side(pts.map((p) => [...p, 0.2]), 0.05, { x: s * (w / 2 + 0.005), bevel: 0.015 }), { c: 0x8a5a3a });
}

// ================================= Levante / Maestrale ========================================
function ferroShotgun(b, P) {
  const D = b.detail;
  // rounded receiver: profile with a domed top, scroll plates both sides
  b.add('blued_deep', side([[0, -0.9], [8.2, -0.9], [8.2, 0.55], [7.6, 0.85, 0.4], [0.6, 0.92, 0.4], [0, 0.6]], 1.4, { r: 0.18, bevel: 0.16, bseg: 3 }));
  scrollPlate(b, 0.7, 4.2, -0.1, 3.4, 1.0, 1);
  scrollPlate(b, -0.7, 4.2, -0.1, 3.4, 1.0, -1);
  if (D) {
    b.add('dark', side([[3.0, -0.4], [6.4, -0.4], [6.4, 0.45], [3.0, 0.45]], 0.02, { x: 0.71, bevel: 0 }));
    b.add('dark', side([[3.2, -0.92], [6.8, -0.92], [6.8, -0.95], [3.2, -0.95]], 0.8, { bevel: 0 }));
    for (const s of [1, -1]) { G.screw(b, 'stainless', [0.7 * s, -0.6, -0.8], 0.1, s > 0 ? 'x' : '-x'); G.screw(b, 'stainless', [0.7 * s, -0.6, -7.6], 0.1, s > 0 ? 'x' : '-x'); }
  }
  // barrel with vent rib + magazine tube with an end cap
  b.add('blued_deep', lathe([[0.48, 8.0], [0.44, 8.6], [0.42, P.muzzleU - 0.2], [0.38, P.muzzleU], [0.3, P.muzzleU], [0.3, P.muzzleU - 0.3]], 20));
  ventRib(b, 8.4, P.muzzleU - 0.1, 0.42);
  b.add('blued_deep', lathe([[0.42, 8.0], [0.42, P.tubeEnd - 0.4], [0.46, P.tubeEnd - 0.35], [0.46, P.tubeEnd], [0.3, P.tubeEnd + 0.05]], 16), { p: [0, -0.95, 0] });
  b.add('stainless', side([[P.tubeEnd - 1.6, 0.35], [P.tubeEnd - 0.8, 0.35], [P.tubeEnd - 0.8, -1.4], [P.tubeEnd - 1.6, -1.4]], 0.95, { r: 0.18, bevel: 0.06 }));
  // pump / forend (part 'pump' for Levante; fixed forend for Maestrale)
  if (P.pump) b.part('pump', [0, -0.95, -12]);
  const fe = side([[P.fe[0], -0.35], [P.fe[1], -0.35], [P.fe[1] + 0.2, -0.9], [P.fe[1], -1.55], [P.fe[0], -1.62], [P.fe[0] - 0.2, -1.0]], 1.65, { r: 0.25, bevel: 0.36, bseg: 4, cseg: 4 });
  b.add('wood_walnut', deform(fe, (v) => { if (P.pump) v.y += 0.06 * Math.sin(-v.z * 4.0) * (v.y < -1.2 ? 1 : 0); }, 55));
  if (P.pump && D) for (let u = P.fe[0] + 0.5; u < P.fe[1] - 0.3; u += 0.42) for (const s of [-1, 1]) b.add('wood_walnut', torus(0.08, 0.04, { rs: 4, ts: 8 }), { p: [s * 0.84, -1.0, -u], r: [0, 90, 0], s: [1, 3, 1] });
  if (!P.pump) checker(b, [[P.fe[0] + 0.6, -0.6], [P.fe[1] - 0.6, -0.6], [P.fe[1] - 0.8, -1.35], [P.fe[0] + 0.8, -1.35]], 1.6);
  b.part('body');
  // trigger group, guard, stock
  guard(b, 'blued_deep', 2.5, 4.6, -0.85, 0.44, 0.95);
  trigger(b, 3.2, -0.9, 'brass');
  if (P.straight) {
    // straight English stock (wrist hold) with checkered wrist
    const st = side([[0.3, 0.75], [-1.2, 0.6], [-13.4, -0.4], [-13.6, -0.7], [-13.6, -5.3], [-13.2, -5.45], [-6.0, -3.4], [-2.2, -2.5], [0.3, -0.95]], 1.4, { r: 0.4, bevel: 0.36, bseg: 4, cseg: 5 });
    b.add('wood_walnut', deform(st, (v) => { const t = Math.min(1, Math.max(0, v.z / 13.6)); v.x *= 0.85 + 0.25 * t; }, 55));
    checker(b, [[-0.6, 0.2], [-3.6, -0.2], [-3.6, -2.0], [-0.6, -1.0]], 1.25);
  } else {
    grip(b, 'wood_walnut', { u0: 0.9, u1: 2.5, v0: -0.85, L: 4.0, ang: 18, w: 1.2, swell: 0.12, beaver: 0.2 });
    checker(b, [[0.8, -1.6], [2.3, -1.6], [1.6, -3.9], [0.3, -3.9]], 1.3);
    const st = side([[0.3, 0.7], [-1.0, 0.6], [-12.8, -0.2], [-13.0, -0.5], [-13.0, -5.0], [-12.6, -5.2], [-6.0, -3.4], [-2.0, -2.2], [0.3, -0.9]], 1.45, { r: 0.4, bevel: 0.36, bseg: 4, cseg: 5 });
    b.add('wood_walnut', deform(st, (v) => { const t = Math.min(1, Math.max(0, v.z / 13)); v.x *= 0.9 + 0.2 * t; }, 55));
  }
  b.add('rubber', side([[-(P.straight ? 14.05 : 13.45), -0.45], [-(P.straight ? 13.55 : 12.95), -0.55], [-(P.straight ? 13.55 : 12.95), -5.4], [-(P.straight ? 14.05 : 13.45), -5.3]], 1.55, { r: 0.18, bevel: 0.08 }));
  swivel(b, 'stainless', [0, -4.6, 11.0], [0, 0, 90]);
  // bolt (part) visible in the port
  b.part('bolt', [0, 0.2, -5]);
  b.add('stainless', side([[3.3, -0.3], [6.1, -0.3], [6.1, 0.38], [3.3, 0.38]], 1.2, { r: 0.08, bevel: 0.04 }));
  if (!P.pump) { b.add('stainless', cyl(0.08, 0.08, 0.5, 8, { axis: 'x' }), { p: [0.9, 0.05, -5.6] }); b.add('stainless', sphere(0.14, 8, 6), { p: [1.15, 0.05, -5.6] }); }
  b.part('body');
  b.anchor('muzzle', [0, 0, -P.muzzleU]);
  b.anchor('eject', [0.75, 0.2, -5]);
  b.anchor('pivot', [0, -1.5, -5]);
}

export function buildLevante(b) {
  ferroShotgun(b, { muzzleU: 26.2, tubeEnd: 22.6, pump: true, straight: true, fe: [9.4, 15.2] });
  return { ...H(RH(0.2, -2.6, 25), LHg(12.5, -2.55, -0.65)), shells: 4, loadPort: [0.1, -2.1, -5.4], pumpTravel: 3.2, pumpAction: true, boltTravel: 2.8, magPivot: 'straight' };
}

export function buildMaestrale(b) {
  ferroShotgun(b, { muzzleU: 26.2, tubeEnd: 22.6, pump: false, straight: false, fe: [9.0, 16.0] });
  return { ...H(RH(1.6, -2.2, 16), LHg(12.5, -2.55, -0.65)), shells: 4, loadPort: [0.1, -2.1, -5.4], pumpTravel: 3.2, pumpAction: false, boltTravel: 2.8, magPivot: 'straight' };
}

// ================================= Grecale (mag7) ============================================
export function buildGrecale(b) {
  const D = b.detail;
  b.add('blued_deep', side([[0, -0.6], [7.5, -0.6], [7.5, 0.85], [7.0, 1.05, 0.3], [0.4, 1.05, 0.3], [0, 0.7]], 1.45, { r: 0.14, bevel: 0.14, bseg: 3 }));
  scrollPlate(b, 0.73, 4.4, 0.2, 3.2, 0.9, 1);
  scrollPlate(b, -0.73, 4.4, 0.2, 3.2, 0.9, -1);
  b.add('blued_deep', lathe([[0.5, 7.4], [0.47, 8.0], [0.47, 16.0], [0.4, 16.1], [0.32, 16.1], [0.32, 15.8]], 20));
  ventRib(b, 7.6, 16.0, 0.47);
  // walnut slide (part 'pump') under the barrel
  b.part('pump', [0, -0.6, -9]);
  b.add('wood_walnut', side([[8.2, -0.1], [13.6, -0.1], [13.8, -0.6], [13.6, -1.75], [8.2, -1.75], [8.0, -0.6]], 1.6, { r: 0.25, bevel: 0.34, bseg: 4 }));
  if (D) for (let u = 8.7; u < 13.3; u += 0.42) for (const s of [-1, 1]) b.add('wood_walnut', torus(0.08, 0.04, { rs: 4, ts: 8 }), { p: [s * 0.8, -1.0, -u], r: [0, 90, 0], s: [1, 3, 1] });
  b.add('blued_deep', cyl(0.3, 0.3, 6.0, 12, { u0: 8.0 }), { p: [0, -0.55, 0] });
  b.part('body');
  grip(b, 'wood_walnut', { u0: 1.3, u1: 2.8, v0: -0.55, L: 4.2, ang: 12, w: 1.25, swell: 0.12 });
  checker(b, [[1.2, -1.3], [2.6, -1.3], [2.1, -3.9], [0.8, -3.9]], 1.35);
  guard(b, 'blued_deep', 2.8, 4.9, -0.55, 0.5, 0.95);
  trigger(b, 3.5, -0.6, 'brass');
  // folding steel-and-walnut butt (folded flat against the left)
  b.add('blued_deep', box(0.25, 0.6, 3.2, { r: 0.1 }), { p: [-0.85, -0.2, 1.4] });
  b.add('wood_walnut', box(0.5, 2.6, 0.9, { r: 0.2 }), { p: [-0.85, -1.2, 3.2] });
  const t = Math.tan(12 * Math.PI / 180);
  boxMag(b, { u0: 1.55 - 0.5 * t, u1: 2.55 - 0.5 * t, v0: -1.2, len: 4.2, w: 1.1, mat: 'blued_deep', base: 'wood_walnut', rake: -t, ribs: false, lip: false, pivotFront: false });
  b.anchor('muzzle', [0, 0, -16.15]);
  b.anchor('eject', [0.75, 0.2, -4]);
  b.anchor('pivot', [0, -1.2, -4]);
  return { ...H(RH(1.9, -2.0, 14), LHg(10.0, -2.35, -0.6), { magGrab: MAGG(2.1, -5.5) }), magFed: true, magPivot: 'straight', pumpTravel: 3.0, pumpAction: true, boltTravel: 0 };
}

// ================================= bolt actions (Libeccio here, Ondra R12 in ondra.js) =========
/**
 * Bolt-action receiver + bolt part. P: { r (receiver radius), len, mat, boltMat, knob ('ball' |
 * 'tactical'), handleU (u of the handle root), lift }.
 */
export function boltAction(b, P) {
  const r = P.r ?? 0.62, L = P.len ?? 8.8;
  b.add(P.mat, lathe([[r * 0.85, -0.1], [r, 0.0], [r, L - 0.2], [r * 0.9, L]], 24));
  if (b.detail) {
    b.add('dark', side([[2.2, -0.05], [5.0, -0.05], [5.0, r * 0.9], [2.2, r * 0.9]], 0.02, { x: r + 0.005, bevel: 0 }));
    b.add('dark', box(0.03, 0.3, 2.8, { r: 0.02 }), { p: [r * 0.95, 0.0, -1.3], r: [0, 0, 0] });   // bolt-handle raceway
  }
  b.part('bolt', [0, 0, -0.9]);
  b.add(P.boltMat ?? 'stainless', lathe([[0.42, -1.6], [0.46, -1.5], [0.46, 4.6], [0.4, 4.7]], 18));
  if (b.detail) for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; b.add('dark', box(0.04, 0.06, 2.2, { r: 0.02 }), { p: [Math.cos(a) * 0.46, Math.sin(a) * 0.46, -2.4], r: [0, 0, a / G.DEG] }); }
  b.add(P.mat, lathe([[0.001, -2.0], [0.36, -1.98], [0.44, -1.75], [0.44, -1.55], [0.001, -1.5]], 16));   // shroud
  // handle swept down and back + knob
  const hu = P.handleU ?? 0.6;
  b.add(P.boltMat ?? 'stainless', G.tube([[0.35, 0.05, -hu], [1.05, -0.05, -hu + 0.15], [1.55, -0.35, -hu + 0.45]], 0.11, { rs: 8 }));
  if (P.knob === 'tactical') b.add('knurl', lathe([[0.001, 0], [0.26, 0.02], [0.32, 0.3], [0.3, 0.7], [0.001, 0.72]], 14), { p: [1.5, -0.32, -hu + 0.4], r: [-60, 0, -80] });
  else b.add('wood_walnut', sphere(0.3, 14, 10), { p: [1.75, -0.45, -hu + 0.6] });
  b.anchor('boltGrab', [1.9, -0.5, -hu + 0.7]);
  b.part('body');
}

export function buildLibeccio(b) {
  const D = b.detail;
  boltAction(b, { r: 0.58, len: 8.4, mat: 'blued_deep', knob: 'ball', handleU: 0.5 });
  // slim fluted barrel + flash cone
  b.add('blued_deep', lathe([[0.55, 8.3], [0.48, 9.0], [0.4, 11], [0.34, 27.4]], 20));
  if (D) for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; b.add('dark', box(0.04, 0.06, 8.0, { r: 0.02 }), { p: [Math.cos(a) * 0.37, Math.sin(a) * 0.37, -19.0], r: [0, 0, a / G.DEG] }); }
  flashCone(b, 'blued_deep', 27.4, 0.36, 2.9);
  // walnut sporter stock: slim forend with a schnabel tip, cheek piece, checkered grip + forend
  const st = side([
    [18.6, -0.25], [8.6, -0.25], [8.0, -0.45], [0.5, -0.45], [-1.8, 0.05], [-13.2, -0.3], [-13.4, -0.6], [-13.4, -5.0], [-13.0, -5.2],
    [-6.5, -3.6], [-2.0, -3.6], [-0.6, -4.9], [0.6, -4.9], [0.9, -2.0], [2.8, -1.4], [17.6, -1.25], [18.4, -1.55], [18.9, -1.2],
  ], 1.5, { r: 0.35, bevel: 0.36, bseg: 4, cseg: 5 });
  b.add('wood_walnut', deform(st, (v) => {
    const u = -v.z;
    if (u > 5) v.x *= 0.86;
    if (u < -2) v.x *= 1 + 0.12 * Math.min(1, (-u - 2) / 6);
  }, 55));
  b.add('wood_walnut', side([[-3.0, 0.15], [-8.5, -0.3], [-8.5, -1.9], [-3.0, -1.2]], 0.3, { x: -0.82, r: 0.25, bevel: 0.12 }));
  checker(b, [[-0.1, -1.0], [0.4, -1.4], [0.3, -4.0], [-0.6, -4.2], [-1.2, -1.5]], 1.4);
  checker(b, [[11.0, -0.55], [15.5, -0.55], [15.5, -1.15], [11.0, -1.2]], 1.3);
  b.add('rubber', side([[-13.85, -0.35], [-13.35, -0.35], [-13.35, -5.15], [-13.85, -5.05]], 1.6, { r: 0.18, bevel: 0.08 }));
  b.add('blued_deep', side([[-0.35, -1.6], [2.4, -1.6], [2.2, -2.7], [0.0, -2.7]], 0.4, { r: 0.12, bevel: 0.04, holes: [[[-0.1, -1.75], [2.15, -1.75], [1.95, -2.5], [0.2, -2.5]]] }));
  b.part('trigger', [0, -2.05, 0]);
  b.add('brass', side([[0.55, -1.65], [0.85, -1.65], [0.8, -2.0], [0.62, -2.3], [0.5, -2.32], [0.58, -2.0]], 0.2, { r: 0.06 }));
  b.part('body');
  b.part('mag', [0, -1.8, -4.4]);
  b.add('blued_deep', side([[3.0, -1.2], [5.0, -1.2], [5.0, -2.3], [3.0, -2.3]], 0.95, { r: 0.1, bevel: 0.04 }));
  b.part('body');
  swivel(b, 'stainless', [0, -1.4, -16.5], [0, 0, 90]);
  swivel(b, 'stainless', [0, -4.4, 9.5], [0, 0, 90]);
  scope(b, 1.95, { u0: -1.8, len: 12, tube: 0.5, obj: 0.92, oc: 0.78, tr: 0.42, th: 0.7, rings: [1.0, 6.0], parallax: false, mat: 'blued_deep' });
  b.anchor('muzzle', [0, 0, -30.3]);
  b.anchor('eject', [0.6, 0.1, -4]);
  b.anchor('pivot', [0, -1.4, -3]);
  return {
    ...H({ p: [0.95, -2.7, 2.6], across: [0, -0.96, 0.28], palm: [-0.9, 0, 0.45], pose: 'trigger' }, LHg(12.5, -2.1, -0.5),
      { magGrab: MAGG(3.2, -3.3), boltGrab: { p: [1.95, -0.2, -0.3], across: [0, 0, 1], palm: [-0.4, -0.9, 0], pose: 'pinch' } }),
    bolt: true, scope: true, boltTravel: 3.6, boltLiftDeg: 60, magPivot: 'straight',
  };
}
