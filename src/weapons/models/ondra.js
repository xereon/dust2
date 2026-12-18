// ONDRA line (sold to both sides): industrial Central-workshop design. Stamped and welded
// steel in green-grey stoved enamel, oxblood bakelite furniture, big rivets, chunky controls.
//   S3 Hush (mp5sd)   integrally suppressed SMG: square stamped receiver, fat ribbed
//                     suppressor jacket, forward cocking tube, folding steel butt
//   S8 (ump45)        boxy SMG with a slab-sided receiver, bakelite grip and a ribbed guard
//   L9 (m249)         box-fed LMG: tall receiver, side-mounted ammo box, folding carry bar,
//                     heat-shielded quick-change barrel, folded bipod
//   R12 (awp)         heavy bolt-action: stamped steel chassis with a skeleton butt and
//                     adjustable comb, big fluted barrel, chunky triple-port brake, long scope
import * as G from './geo.js';
import { H, RH, LHg, LHv, MAGG, grip, guard, trigger, boxMag, scope, rivets, swivel, frontPost, flashCone, rail } from './kit.js';
import { boltAction } from './ferro.js';

const { side, cross, lathe, cyl, box, sphere, torus, deform } = G;
const ENAMEL = 'paint_ondra';

/** Pressed stiffening ribs along a stamped flank (raised lines). */
function pressRibs(b, x, u0, u1, ys, mat = ENAMEL) {
  if (!b.detail) return;
  for (const y of ys) b.add(mat, box(0.06, 0.12, u1 - u0, { r: 0.04 }), { p: [x, y, -(u0 + u1) / 2] });
}

// ================================= S3 Hush (mp5sd) =============================================
export function buildS3(b) {
  const D = b.detail;
  b.add(ENAMEL, side([[0, -0.6], [9.2, -0.6], [9.2, 0.55], [0, 0.55]], 1.25, { r: 0.12, bevel: 0.07 }));
  pressRibs(b, 0.64, 0.6, 8.6, [0.25]); pressRibs(b, -0.64, 0.6, 8.6, [0.25]);
  b.add(ENAMEL, cyl(0.42, 0.42, 9.3, 18, { u0: 0 }), { p: [0, 0.78, 0] });
  rivets(b, [[[0.64, -0.3, -0.5], 1], [[-0.64, -0.3, -0.5], -1], [[0.64, -0.3, -8.6], 1], [[-0.64, -0.3, -8.6], -1]], 0.11);
  if (D) {
    // square rear aperture block + front post on the cocking tube
    b.add(ENAMEL, side([[0.6, 0.95], [1.6, 0.95], [1.6, 1.75], [0.6, 1.75]], 0.85, { r: 0.12, bevel: 0.05, holes: [[[0.9, 1.25], [1.3, 1.25], [1.3, 1.6], [0.9, 1.6]]] }));
    b.add('dark', side([[3.0, -0.2], [5.6, -0.2], [5.6, 0.4], [3.0, 0.4]], 0.02, { x: 0.635, bevel: 0 }));
  }
  // fat suppressor jacket with pressed rings
  b.add(ENAMEL, lathe([[0.72, 9.0], [1.0, 9.2], [1.0, 20.2], [0.86, 20.4], [0.25, 20.45]], 26), { c: 0xb8b8b8 });
  if (D) for (let u = 10.0; u < 19.8; u += 0.9) b.add(ENAMEL, lathe([[1.0, u], [1.05, u + 0.05], [1.05, u + 0.2], [1.0, u + 0.25]], 24), { c: 0xb0b0b0 });
  b.add('dark', cyl(0.2, 0.2, 0.05, 12, { u0: 20.42 }));
  // bakelite handguard under the suppressor root
  b.add('bakelite_ox', side([[9.6, -0.5], [14.8, -0.5], [14.8, -1.5], [9.9, -1.5]], 2.1, { r: 0.3, bevel: 0.32, bseg: 3 }));
  grip(b, 'bakelite_ox', { u0: 1.6, u1: 3.2, v0: -0.6, L: 3.8, ang: 12, w: 1.12, swell: 0.1, grooves: 2 });
  guard(b, ENAMEL, 3.2, 4.8, -0.6, 0.55, 0.9);
  trigger(b, 3.8, -0.65, 'steel');
  // folding steel butt (folded under along the right)
  b.add(ENAMEL, box(0.22, 0.3, 7.0, { r: 0.08 }), { p: [0.75, -0.95, 3.2] });
  b.add(ENAMEL, box(0.22, 0.3, 7.0, { r: 0.08 }), { p: [0.75, 0.25, 3.2] });
  b.add('rubber', box(0.5, 2.0, 0.8, { r: 0.15 }), { p: [0.75, -0.35, 6.8] });
  // cocking lever on the tube (left)
  b.part('bolt', [0, 0.75, -8.3]);
  b.add(ENAMEL, cyl(0.07, 0.07, 0.9, 8, { axis: 'x' }), { p: [-0.75, 0.9, -8.2] });
  b.add('bakelite_ox', sphere(0.18, 10, 8), { p: [-1.25, 0.9, -8.2] });
  b.part('body');
  boxMag(b, { u0: 5.4, u1: 6.6, v0: -0.6, len: 6.8, curve: 0.9, w: 0.82, mat: ENAMEL, base: 'steel', ribs: [0.5], pivotFront: true });
  b.anchor('muzzle', [0, 0, -20.5]);
  b.anchor('eject', [0.62, 0.2, -4.5]);
  b.anchor('pivot', [0, -1.2, -6]);
  return { ...H(RH(2.4, -1.9, 12), LHg(12.5, -1.5, -0.7), { magGrab: MAGG(6.2, -3.6), chargeGrab: { p: [-1.6, 1.0, -8.2], across: [0, -0.1, 1], palm: [0.9, -0.3, 0], pose: 'pinch' } }), magPivot: 'rock', boltTravel: 2.8 };
}

// ================================= S8 (ump45) ================================================
export function buildS8(b) {
  const D = b.detail;
  b.add(ENAMEL, side([[0, -0.9], [11.8, -0.9], [12.2, -0.5], [12.2, 0.8], [0.3, 0.85], [0, 0.5]], 1.4, { r: 0.12, bevel: 0.08 }));
  pressRibs(b, 0.71, 1.0, 11.0, [0.35, -0.5]); pressRibs(b, -0.71, 1.0, 11.0, [0.35, -0.5]);
  rivets(b, [[[0.71, 0.0, -0.5], 1], [[-0.71, 0.0, -0.5], -1], [[0.71, 0.0, -11.6], 1], [[-0.71, 0.0, -11.6], -1], [[0.71, 0.0, -6.0], 1], [[-0.71, 0.0, -6.0], -1]], 0.12);
  rail(b, 'steel', 1.0, 9.8, 0.85, { w: 0.82 });
  // ribbed bakelite lower guard around the barrel root
  b.add('bakelite_ox', side([[8.2, -0.9], [12.0, -0.9], [11.9, -1.9], [8.4, -1.9]], 1.5, { r: 0.25, bevel: 0.26, bseg: 3 }));
  if (D) for (let u = 8.6; u < 11.8; u += 0.4) for (const s of [-1, 1]) b.add('dark', box(0.04, 0.6, 0.12, { r: 0.02 }), { p: [s * 0.76, -1.4, -u] });
  b.add('steel', lathe([[0.3, 12.1], [0.3, 12.8]], 14));
  flashCone(b, 'steel', 12.8, 0.34, 1.25);
  frontPost(b, 'steel', 11.2, 0.8, 1.6);
  grip(b, 'bakelite_ox', { u0: 1.3, u1: 2.9, v0: -0.85, L: 3.9, ang: 18, w: 1.15, swell: 0.1, grooves: 2 });
  guard(b, ENAMEL, 2.9, 5.1, -0.85, 0.55, 0.95);
  trigger(b, 3.6, -0.9, 'steel');
  // fixed wire-frame butt in enamelled tube
  b.add(ENAMEL, G.tube([[0, 0.5, 0.1], [0, 0.4, 8.6]], 0.22, { rs: 10 }));
  b.add(ENAMEL, G.tube([[0, -0.6, 0.1], [0, -2.6, 8.6]], 0.22, { rs: 10 }));
  b.add('rubber', box(1.2, 3.6, 0.45, { r: 0.15 }), { p: [0, -1.1, 8.9] });
  b.part('bolt', [0, 0.6, -9.0]);
  b.add('steel', cyl(0.08, 0.08, 1.0, 8, { axis: 'x' }), { p: [-0.9, 0.45, -9.0] });
  b.add('bakelite_ox', box(0.3, 0.35, 0.5, { r: 0.1 }), { p: [-1.45, 0.45, -9.0] });
  b.part('body');
  boxMag(b, { u0: 5.4, u1: 7.1, v0: -0.9, len: 7.0, curve: 0.2, w: 0.95, mat: ENAMEL, base: 'steel', ribs: [0.3, 0.7] });
  b.anchor('muzzle', [0, 0, -14.05]);
  b.anchor('eject', [0.75, 0.2, -5]);
  b.anchor('pivot', [0, -1.5, -5]);
  return { ...H(RH(2.0, -2.2, 20), LHg(10.4, -1.95, -0.65), { magGrab: MAGG(6.4, -4.2), chargeGrab: { p: [-1.5, 0.6, -9], across: [0, -0.1, 1], palm: [0.9, -0.3, 0], pose: 'pinch' } }), magPivot: 'straight', boltTravel: 2.4 };
}

// ================================= L9 (m249) ================================================
export function buildL9(b) {
  const D = b.detail;
  b.add(ENAMEL, side([[0, -0.95], [11.6, -0.95], [11.6, 1.3], [0.5, 1.35], [0, 0.9]], 1.8, { r: 0.12, bevel: 0.08 }));
  pressRibs(b, 0.91, 0.8, 10.8, [0.6, -0.4]); pressRibs(b, -0.91, 0.8, 10.8, [0.6, -0.4]);
  rivets(b, [[[0.91, 0.1, -0.6], 1], [[-0.91, 0.1, -0.6], -1], [[0.91, 0.1, -11.0], 1], [[-0.91, 0.1, -11.0], -1]], 0.13);
  b.part('cover', [0, 1.3, -8.5]);
  b.add(ENAMEL, side([[1.4, 1.25], [8.6, 1.25], [8.6, 2.0], [2.0, 2.1], [1.4, 1.75]], 1.9, { r: 0.14, bevel: 0.06 }));
  rail(b, 'steel', 2.4, 5.6, 2.02, { w: 0.82 });
  b.part('body');
  // quick-change barrel with a perforated heat shield + flash cone, carry bar (folded)
  b.add('blued', lathe([[0.56, 11.5], [0.5, 12], [0.46, 28.6], [0.4, 28.7]], 18));
  b.add(ENAMEL, lathe([[0.82, 11.6], [0.86, 11.8], [0.86, 19.5], [0.8, 19.7]], 18));
  if (D) for (let i = 0; i < 6; i++) for (let a = 0; a < 3; a++) b.add('dark', cyl(0.12, 0.12, 0.06, 8, { axis: 'y' }), { p: [Math.cos(a + 0.7) * 0.86, Math.sin(a + 0.7) * 0.86, -(12.6 + i * 1.15)], r: [0, 0, (a + 0.7) * 57.3 - 90] });
  flashCone(b, 'blued', 28.6, 0.42, 3.0);
  b.add('steel', G.tube([[0.8, 0.9, -11.8], [1.1, 1.0, -14.5], [1.1, 1.0, -17.5], [0.8, 0.9, -19.0]], 0.13, { rs: 8 }));
  for (const s of [-1, 1]) b.add('steel', G.tube([[0.35 * s, -0.5, -27.0], [0.38 * s, -0.7, -23.0], [0.38 * s, -0.75, -20.6]], 0.15, { rs: 8 }));
  // bakelite lower handguard (support hand)
  b.add('bakelite_ox', side([[12.0, -0.65], [19.0, -0.65], [18.8, -2.15], [12.3, -2.15]], 1.85, { r: 0.3, bevel: 0.34, bseg: 3 }));
  grip(b, 'bakelite_ox', { u0: 1.0, u1: 2.6, v0: -0.85, L: 4.1, ang: 16, w: 1.2, swell: 0.12, grooves: 2 });
  guard(b, ENAMEL, 2.6, 4.8, -0.85, 0.55, 0.95, { square: true });
  trigger(b, 3.3, -0.9, 'steel');
  // stamped skeleton butt
  b.add(ENAMEL, side([[0.2, 0.7], [-9.0, 0.3], [-9.2, -4.4], [-8.6, -4.6], [-3.0, -1.6], [0.2, -0.9]], 1.5, { r: 0.3, bevel: 0.14, holes: [[[-1.4, 0.2, 0.2], [-7.8, -0.05, 0.3], [-7.9, -3.0, 0.3], [-3.2, -0.9, 0.3]]] }));
  b.add('rubber', side([[-9.65, 0.35], [-9.15, 0.35], [-9.15, -4.55], [-9.65, -4.45]], 1.6, { r: 0.18, bevel: 0.08 }));
  // side-hung ammo box (part 'mag') with a canvas lid
  b.part('mag', [0, -0.9, -6.5]);
  b.add(ENAMEL, side([[4.7, -1.0], [9.0, -1.0], [9.0, -5.9], [4.7, -5.9]], 2.8, { r: 0.2, bevel: 0.08 }), { p: [-0.5, 0, 0] });
  if (D) {
    b.add('canvas', side([[4.6, -0.9], [9.1, -0.9], [9.1, -1.5], [4.6, -1.5]], 2.9, { r: 0.12, bevel: 0.05 }), { p: [-0.5, 0, 0] });
    pressRibs(b, -1.92, 5.0, 8.7, [-3.4, -4.6]);
    for (let i = 0; i < 4; i++) b.add('brass', cyl(0.17, 0.17, 1.6, 8, { axis: 'x' }), { p: [0.45, -0.75 + i * 0.04, -(5.5 + i * 0.45)] });
  }
  b.part('body');
  // charging handle (part 'bolt'): stamped slot on the right flank + a bakelite paddle
  b.add('dark', side([[6.4, 0.0], [10.8, 0.0], [10.8, 0.3], [6.4, 0.3]], 0.02, { x: 0.91, bevel: 0 }));
  b.part('bolt', [0.95, 0.15, -10.2]);
  b.add('steel', side([[9.8, 0.03], [10.6, 0.03], [10.6, 0.27], [9.8, 0.27]], 0.3, { x: 1.02, r: 0.05, bevel: 0.02 }));
  b.add('bakelite_ox', side([[9.9, -0.25], [10.5, -0.25], [10.45, 0.55], [9.95, 0.55]], 0.35, { x: 1.35, r: 0.12, bevel: 0.06 }));
  b.anchor('charge', [1.4, 0.15, -10.2]);
  b.part('body');
  b.anchor('muzzle', [0, 0, -31.6]);
  b.anchor('eject', [0, -1, -5]);
  b.anchor('pivot', [0, -1.5, -6]);
  return { ...H(RH(1.6, -2.2, 16), LHg(15.5, -2.3, -0.7), { magGrab: MAGG(6.8, -3.5), chargeGrab: { p: [1.6, 0.7, -9.9], across: [0, 0, 1], palm: [-0.4, -0.9, 0], pose: 'pinch' } }), coverGrab: [-0.2, 2.8, -6], boltTravel: 3.4, magPivot: 'straight' };
}

// ================================= R12 (awp) ==============================================
export function buildR12(b) {
  const D = b.detail;
  boltAction(b, { r: 0.7, len: 9.0, mat: ENAMEL, knob: 'tactical', handleU: 0.3 });
  rail(b, 'steel', -0.3, 9.4, 0.68, { w: 0.9 });
  // heavy fluted barrel + triple-port brake
  b.add('blued', lathe([[0.62, 8.9], [0.56, 9.6], [0.52, 12], [0.46, 33.0]], 22));
  if (D) for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; b.add('dark', box(0.05, 0.08, 12.0, { r: 0.03 }), { p: [Math.cos(a) * 0.5, Math.sin(a) * 0.5, -22.0], r: [0, 0, a / G.DEG] }); }
  b.add(ENAMEL, side([[33.0, -0.55], [37.2, -0.55], [37.2, 0.55], [33.0, 0.55]].map((p) => [...p, 0.2]), 1.3, { bevel: 0.1, r: 0.2 }));
  if (D) for (let i = 0; i < 3; i++) for (const s of [-1, 1]) b.add('dark', box(0.05, 0.6, 0.55, { r: 0.05 }), { p: [s * 0.66, 0, -(33.7 + i * 1.15)] });
  b.add('dark', cyl(0.25, 0.25, 0.05, 12, { u0: 37.18 }));
  // stamped chassis: bedding block + long ribbed forend
  b.add(ENAMEL, side([[-0.6, -0.3], [9.4, -0.3], [9.4, -1.6], [-0.6, -1.6]], 1.6, { r: 0.12, bevel: 0.08 }));
  b.add(ENAMEL, side([[9.2, -0.3], [21.0, -0.4], [21.4, -0.9], [21.0, -1.9], [9.2, -1.9]], 1.85, { r: 0.25, bevel: 0.2, bseg: 3 }));
  if (D) for (let u = 10.0; u < 20.6; u += 1.3) for (const s of [-1, 1]) b.add('dark', box(0.04, 0.7, 0.75, { r: 0.05 }), { p: [s * 0.93, -1.1, -u] });
  pressRibs(b, 0.81, -0.4, 9.0, [-1.0]); pressRibs(b, -0.81, -0.4, 9.0, [-1.0]);
  // grip (bakelite) + guard + skeleton butt with an adjustable comb
  grip(b, 'bakelite_ox', { u0: -1.5, u1: 0.2, v0: -1.55, L: 3.9, ang: 10, w: 1.15, swell: 0.12, grooves: 2 });
  b.add(ENAMEL, side([[0.2, -1.55], [3.0, -1.55], [3.0, -1.8], [2.7, -2.7], [0.5, -2.7], [0.2, -2.2]], 0.45, { r: 0.12, bevel: 0.04, holes: [[[0.45, -1.7], [2.75, -1.7], [2.5, -2.5], [0.7, -2.5], [0.45, -2.1]]] }));
  b.part('trigger', [0, -2.25, 0.1]);
  b.add('steel', side([[1.0, -1.6], [1.3, -1.6], [1.26, -2.0], [1.1, -2.3], [0.96, -2.32], [1.04, -1.95]], 0.22, { r: 0.06 }));
  b.part('body');
  b.add(ENAMEL, side([[-1.0, -0.3], [-12.6, -0.6], [-12.9, -1.0], [-12.9, -5.6], [-12.4, -5.8], [-8.0, -4.6], [-4.8, -5.4], [-3.6, -5.2], [-2.0, -2.6], [-1.0, -1.6]], 1.5,
    { r: 0.3, bevel: 0.16, bseg: 3, holes: [[[-4.0, -1.4, 0.3], [-11.6, -1.4, 0.3], [-11.6, -4.3, 0.3], [-8.2, -3.5, 0.3], [-5.0, -4.0, 0.3]]] }));
  b.add('bakelite_ox', side([[-3.0, 0.0], [-9.8, -0.25], [-9.8, 1.0], [-3.4, 1.1]], 1.05, { r: 0.25, bevel: 0.16, bseg: 3 }));
  if (D) for (const u of [-4.4, -8.6]) { b.add('steel', cyl(0.12, 0.12, 0.9, 10, { axis: 'y' }), { p: [0, -0.3, -u] }); b.add('knurl_steel', cyl(0.24, 0.24, 0.2, 14, { axis: 'x' }), { p: [0.82, -0.25, -u] }); }
  b.add('rubber', side([[-13.4, -0.55], [-12.85, -0.55], [-12.85, -5.75], [-13.4, -5.65]], 1.7, { r: 0.2, bevel: 0.08 }));
  // monopod spike folded under the butt + bipod at the forend tip
  b.add('steel', cyl(0.18, 0.18, 3.0, 10, { axis: 'y' }), { p: [0, -6.2, 10.9] });
  for (const s of [-1, 1]) b.add('steel', G.tube([[0.45 * s, -1.7, -20.6], [0.5 * s, -1.95, -16.5], [0.5 * s, -2.0, -13.0]], 0.17, { rs: 8 }));
  // magazine (5 rd, short box)
  b.part('mag', [0, -2.1, -5.4]);
  b.add(ENAMEL, side([[3.6, -1.4], [6.0, -1.4], [6.0, -3.0], [3.6, -3.0]], 1.0, { r: 0.12, bevel: 0.05 }), { c: 0xb8b8b8 });
  b.add('steel', side([[3.5, -2.95], [6.1, -2.95], [6.1, -3.25], [3.5, -3.25]], 1.15, { r: 0.1, bevel: 0.04 }));
  b.part('body');
  swivel(b, 'steel', [-0.95, -1.2, -19.5]);
  scope(b, 2.35, { u0: -2.6, len: 14.2, tube: 0.59, obj: 1.18, oc: 0.9, rings: [1.0, 6.8], mat: 'anod_dark', capMat: ENAMEL });
  b.anchor('muzzle', [0, 0, -37.2]);
  b.anchor('eject', [0.7, 0.1, -4.4]);
  b.anchor('pivot', [0, -1.5, -3]);
  return {
    ...H({ p: [1.02, -3.0, 2.75], across: [0, -0.985, 0.17], palm: [-0.9, 0, 0.45], pose: 'trigger' }, LHg(13.8, -2.45, -0.5),
      { magGrab: MAGG(3.8, -3.8), boltGrab: { p: [2.2, -0.3, 0.2], across: [0, 0, 1], palm: [-0.4, -0.9, 0], pose: 'pinch' } }),
    bolt: true, scope: true, boltTravel: 4.4, boltLiftDeg: 62, magPivot: 'straight', inspectL: [0.5, -4.5, -8],
  };
}
