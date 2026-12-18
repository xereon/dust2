// ATLAS line: Raider workshop weapons. Machined steel brushed with sand / oxide / teal enamel
// that chips back to bare metal on every edge, olive-wood and cedar furniture, copper wire and
// cord wraps, band-clamped field repairs, brass tacks. Original designs:
//   Oryx (ak47)      assault rifle: slab receiver with a sloped nose, under-barrel gas cylinder,
//                    wire-bound wood clamshell handguard, cage brake, swept steel magazine
//   Ibex (galil)     older sibling: teal receiver, tube-frame folding stock, slotted steel guard
//   Addax (sg553)    marksman carbine: short Oryx with a hex-shaded scope on a block mount
//   Mouflon (g3sg1)  semi-auto DMR: long wood stock with a cheek riser, bipod stubs, big scope
//   Boar (negev)     belt-fed LMG: box receiver, canvas-sided ammo box, carry bar, cooling fins
//   Hyena (mac10)    welded-box machine pistol with a cord-wrapped strap grip and wire stock
//   Jackal (tec9)    long-barrel machine pistol, forward magazine, perforated jacket
//   Fennec (glock)   service pistol: slab slide with a scalloped grip panel, wire-bound grip
import * as G from './geo.js';
import { H, RH, LHg, LHv, MAGG, grip, guard, trigger, boxMag, coil, bandClamp, cageBrake, flashCone, frontPost, scope, screws, rivets, swivel, knob, rail } from './kit.js';

const { side, cross, lathe, cyl, box, sphere, torus, deform } = G;

/** Brass tacks in a diamond on a stock side (Raider decoration). */
function tacks(b, x, uc, vc, s = 1, size = 0.6) {
  if (!b.detail) return;
  const pts = [[0, 0], [size, 0], [-size, 0], [0, size * 0.7], [0, -size * 0.7], [size * 0.5, size * 0.35], [-size * 0.5, size * 0.35], [size * 0.5, -size * 0.35], [-size * 0.5, -size * 0.35]];
  for (const [du, dv] of pts) G.rivet(b, 'brass', [x, vc + dv, -(uc + du)], 0.07, s);
}

// ================================= Oryx / Ibex / Addax ========================================
/**
 * Atlas rifle family. P: { key, rec (receiver paint), recEnd (u), grip, guardU, trig, mag,
 * hg: [u0, u1], hgBot, barrelR, muzzleU, muzzle ('cage' | 'cone'), stock ('wood' | 'tube'),
 * boltU, scope }.
 */
function atlasRifle(b, P) {
  const D = b.detail;
  const R = P.rec;
  const E = P.recEnd;               // receiver nose
  // ---------------- receiver: slab with a sloped nose and a raised top rib ----------------
  b.add(R, side([[0, 0.6], [0, -1.05], [0.35, -1.3], [E - 1.4, -1.3], [E, -0.95], [E, 0.35], [E - 0.55, 0.75], [0.45, 0.75]], 1.22, { r: 0.08, bevel: 0.07 }));
  // top rib (bare steel) carrying the rear aperture
  b.add('steel', box(0.5, 0.2, E - 1.2, { r: 0.06 }), { p: [0, 0.82, -(E / 2 - 0.1)] });
  // rear stock tang block
  b.add(R, side([[-0.3, 0.5], [0.4, 0.62], [0.4, -1.2], [-0.3, -1.05]], 1.28, { r: 0.08, bevel: 0.05 }));
  if (D) {
    // left: recessed oval lightening pocket + a riveted teal repair plate
    // milled pocket: bare steel floor, sharp painted rim
    b.add('steel', side([[1.0, -0.75], [3.9, -0.75], [4.3, -0.2], [3.9, 0.35], [1.0, 0.35], [0.7, -0.2]].map((p) => [...p, 0.3]), 0.04, { x: -0.6, bevel: 0.015 }), { c: 0x9a9a9a });
    b.add('paint_teal', side([[E - 3.4, -1.15], [E - 1.6, -1.15], [E - 1.6, -0.35], [E - 3.4, -0.35]].map((p) => [...p, 0.12]), 0.06, { x: -0.64, bevel: 0.02 }));
    rivets(b, [[[-0.68, -1.0, -(E - 3.2)], -1], [[-0.68, -0.5, -(E - 3.2)], -1], [[-0.68, -1.0, -(E - 1.8)], -1], [[-0.68, -0.5, -(E - 1.8)], -1]], 0.07);
    // screws along both sides
    for (const s of [1, -1]) screws(b, [[[0.62 * s, 0.4, -0.9], s > 0 ? 'x' : '-x'], [[0.62 * s, -0.95, -(E - 0.7)], s > 0 ? 'x' : '-x'], [[0.62 * s, 0.35, -(E - 0.9)], s > 0 ? 'x' : '-x']], 0.08);
    // safety / selector: rotary lever on the left above the grip
    b.add('steel', cyl(0.2, 0.2, 0.08, 14, { axis: 'x' }), { p: [-0.66, -0.55, -(P.grip.u1 + 0.4)] });
    b.add('steel', box(0.08, 0.16, 0.85, { r: 0.04 }), { p: [-0.7, -0.55, -(P.grip.u1 + 0.75)], r: [-18, 0, 0] });
    // rear aperture: ring on a short post
    b.add('steel', side([[E - 1.6, 0.9], [E - 0.95, 0.9], [E - 1.05, 1.32], [E - 1.5, 1.32]], 0.42, { r: 0.06, bevel: 0.03 }));
    b.add('steel', torus(0.17, 0.055, { rs: 5, ts: 16 }), { p: [0, 1.48, -(E - 1.28)] });
  }
  // right side: ejection port + charging slot; bolt carrier (part) with a round knob
  b.add('dark', side([[P.boltU - 2.6, -0.3], [P.boltU + 0.5, -0.3], [P.boltU + 0.5, 0.42], [P.boltU - 2.6, 0.42]], 0.02, { x: 0.615, bevel: 0 }));
  b.part('bolt', [0, 0.2, -P.boltU]);
  b.add('bright', side([[P.boltU - 2.5, -0.22], [P.boltU + 0.4, -0.22], [P.boltU + 0.4, 0.36], [P.boltU - 2.5, 0.36]], 1.05, { r: 0.08, bevel: 0.04 }));
  knob(b, 'paint_rust', [1.12, 0.12, -(P.boltU + 0.05)], 0.25, 0.55);
  b.anchor('charge', [1.15, 0.12, -P.boltU]);
  b.part('body');
  // magazine well: flared lips + a front catch paddle
  b.add(R, side([[P.mag.u0 - 0.35, -1.25], [P.mag.u1 + 0.35, -1.25], [P.mag.u1 + 0.2, -1.75], [P.mag.u0 - 0.2, -1.75]], 1.36, { r: 0.06, bevel: 0.05 }));
  if (D) b.add('steel', side([[P.mag.u0 - 0.75, -1.3], [P.mag.u0 - 0.4, -1.3], [P.mag.u0 - 0.45, -2.15], [P.mag.u0 - 0.7, -2.15]], 0.5, { r: 0.05 }));

  // ---------------- barrel, under-barrel gas cylinder, front sight ----------------
  const bu = E - 0.2, br = P.barrelR ?? 0.34;
  b.add('blued', lathe([[0.62, bu], [0.55, bu + 0.4], [0.42, bu + 1.0], [br, bu + 1.4], [br, P.muzzleU - 2.4], [br * 0.92, P.muzzleU - 2.2]], 22));
  const gy = -0.78, gEnd = P.hg[1] + 3.2;
  b.add('blued', cyl(0.27, 0.27, gEnd - P.hg[1] + 0.6, 16, { u0: P.hg[1] - 0.6 }), { p: [0, gy, 0] });
  // gas block clamped round both tubes (oxide paint) + adjustment screw
  b.add('paint_rust', side([[gEnd - 0.2, -1.15], [gEnd + 1.0, -1.15], [gEnd + 1.0, 0.45], [gEnd + 0.75, 0.52], [gEnd, 0.52], [gEnd - 0.2, 0.3]], 0.92, { r: 0.14, bevel: 0.06 }));
  if (D) {
    b.add('steel', cyl(0.12, 0.12, 0.4, 10, { u0: gEnd + 0.95 }), { p: [0, gy, 0] });
    b.add('steel', cyl(0.06, 0.06, 1.05, 8, { axis: 'x' }), { p: [0, 0.1, -(gEnd + 0.4)] });
  }
  // exposed barrel between the handguard and gas block: stacked cooling rings
  if (D) for (let u = P.hg[1] + 0.35; u < gEnd - 0.4; u += 0.28) b.add('blued', lathe([[br, u], [br + 0.12, u + 0.04], [br + 0.12, u + 0.12], [br, u + 0.16]], 14));
  frontPost(b, 'steel', P.muzzleU - 3.6, br, 1.12);
  if (P.muzzle === 'cone') flashCone(b, 'blued', P.muzzleU - 1.6, 0.36, 1.6);
  else cageBrake(b, 'blued', P.muzzleU - 2.25, 0.44, 2.25);

  // ---------------- handguard: wood clamshell bound with copper wire ----------------
  const [h0, h1] = P.hg, hb = P.hgBot ?? -1.45;
  if (P.steelGuard) {
    // Ibex: slotted steel tube with wooden belly
    const ring = []; for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; ring.push([Math.cos(a) * 0.95, Math.sin(a) * 0.85 - 0.25, 0.05]); }
    b.add('paint_rust', cross(ring, h1 - h0, { u0: h0, bevel: 0.05 }));
    if (D) for (let i = 0; i < 5; i++) for (const s of [-1, 1]) b.add('dark', box(0.04, 0.3, 0.75, { r: 0.04 }), { p: [s * 0.95, -0.1, -(h0 + 0.8 + i * ((h1 - h0 - 1.4) / 4))] });
    b.add('wood_cedar', side([[h0 + 0.3, -0.75], [h1 - 0.3, -0.75], [h1 - 0.5, hb], [h0 + 0.5, hb]], 1.7, { r: 0.25, bevel: 0.3, bseg: 3 }));
  } else {
    const lower = side([[h0, 0.3], [h1, 0.3], [h1 + 0.05, -0.2], [h1 - 0.25, hb + 0.25], [h1 - 0.6, hb], [h0 + 0.55, hb], [h0 + 0.1, hb + 0.35]], 2.0, { r: 0.2, bevel: 0.34, bseg: 4, cseg: 5 });
    b.add('wood_olive', deform(lower, (v) => {
      const t = Math.min(1, Math.max(0, (0.3 - v.y) / 1.7));
      v.x *= 0.84 + 0.16 * Math.sin(t * Math.PI * 0.85 + 0.2);
      // finger ridges along the bottom flats
      if (v.y < hb + 0.4) v.x *= 1 + 0.03 * Math.sin(-v.z * 5.5);
    }, 55));
    // top: steel heat shield with a row of vent holes
    const arc = []; for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI; arc.push([Math.cos(a) * 0.82, Math.sin(a) * 0.7, 0.02]); }
    const inner = arc.slice().reverse().map((p) => [p[0] * 0.86, p[1] * 0.82, 0.02]);
    b.add('paint_rust', cross([...arc, ...inner], h1 - h0 - 0.4, { u0: h0 + 0.2, bevel: 0.02 }), { p: [0, 0.25, 0] });
    if (D) for (let i = 0; i < 6; i++) b.add('dark', cyl(0.11, 0.11, 0.08, 10, { axis: 'y' }), { p: [0, 0.97, -(h0 + 0.9 + i * ((h1 - h0 - 1.8) / 5))] });
    // copper wire bindings near both ends
    for (const uc of [h0 + 1.0, h1 - 0.9]) coil(b, 'wire', uc - 0.45, uc + 0.45, 1.03, 1.0, -0.42, { pitch: 0.11, r: 0.04 });
  }
  // steel end caps
  b.add('steel', side([[h0 - 0.45, 0.4], [h0, 0.4], [h0, hb + 0.15], [h0 - 0.45, hb + 0.25]], 1.7, { r: 0.12, bevel: 0.06 }));
  b.add('steel', side([[h1, 0.35], [h1 + 0.45, 0.35], [h1 + 0.45, -0.95], [h1, hb + 0.3]], 1.32, { r: 0.12, bevel: 0.06 }));
  swivel(b, 'steel', [-0.75, -0.6, -(h1 + 0.2)]);

  // ---------------- pistol grip: cedar, copper-wire bound ----------------
  grip(b, 'wood_cedar', { ...P.grip, w: 1.12, swell: 0.12, wire: 'wire', wrapFrom: 0.3, wrapTo: 0.72, turns: 18, beaver: 0.2 });
  if (D) b.add('steel', cyl(0.16, 0.16, 0.1, 12, { axis: 'y' }), { p: [0, P.grip.v0 - P.grip.L - 0.02, -(P.grip.u0 - P.grip.L * Math.tan((P.grip.ang ?? 18) * Math.PI / 180) + 0.7)] });
  guard(b, 'steel', P.guardU[0], P.guardU[1], -1.26, 0.42, 1.1, { square: true });
  trigger(b, P.trig[0], P.trig[1], 'blued');

  // ---------------- stock ----------------
  if (P.stock === 'tube') {
    // tube-frame folding stock: triangle of steel tube + a rubber-capped butt plate
    const T = 'paint_rust';
    b.add(T, G.tube([[0, 0.25, 0.1], [0, -0.2, 4.5], [0, -0.75, 9.2]], 0.24, { rs: 10 }));
    b.add(T, G.tube([[0, -1.0, 0.1], [0, -2.6, 5.0], [0, -4.3, 9.2]], 0.24, { rs: 10 }));
    b.add(T, G.tube([[0, -0.75, 9.2], [0, -4.3, 9.2]], 0.26, { rs: 10 }));
    b.add('rubber', box(1.4, 4.4, 0.5, { r: 0.18 }), { p: [0, -2.55, 9.55] });
    b.add('steel', cyl(0.3, 0.3, 1.36, 14, { axis: 'x' }), { p: [0, -0.4, 0.05] });
    coil(b, 'cord', 2.0, 4.6, 0.28, 0.28, 0, { pitch: 0.1, r: 0.05 });   // cord on the upper tube = cheek rest
  } else {
    const stock = side([[0.35, 0.45], [-0.6, 0.42], [-5.0, -0.3], [-9.0, -0.75], [-9.15, -1.0], [-9.15, -5.6], [-8.9, -5.8], [-5.4, -4.4], [-2.6, -2.75], [-1.0, -1.7], [0.35, -1.3]], 1.06, { r: 0.4, bevel: 0.34, bseg: 4, cseg: 5 });
    b.add('wood_olive', deform(stock, (v) => { const t = Math.min(1, Math.max(0, v.z / 9.15)); v.x *= 1 + 0.42 * t; }, 55));
    b.add('rubber', side([[-9.55, -0.85], [-9.1, -0.85], [-9.1, -5.75], [-9.55, -5.65]], 1.55, { r: 0.18, bevel: 0.1 }));
    if (D) {
      // leather cheek wrap laced with cord on the left of the comb + brass tacks on the right
      b.add('leather_tan', side([[-2.4, -0.15], [-7.6, -0.55], [-7.6, -2.6], [-2.4, -1.65]].map((p) => [...p, 0.25]), 0.12, { x: -0.62, bevel: 0.04 }));
      for (let i = 0; i < 6; i++) b.add('cord', box(0.08, 0.1, 0.25, { r: 0.04 }), { p: [-0.7, -0.3 - i * 0.05, 2.7 + i * 0.85], r: [0, 0, 0] });
      tacks(b, 0.62, -6.0, -2.6, 1, 0.7);
      swivel(b, 'steel', [-0.85, -4.6, 7.4]);
    }
  }

  // ---------------- magazine ----------------
  boxMag(b, { ...P.mag, w: 1.12, ribs: [0.2, 0.8], base: 'steel', tab: false });
  b.anchor('muzzle', [0, 0, -P.muzzleU]);
  b.anchor('eject', [0.7, 0.1, -(P.boltU - 0.9)]);
  b.anchor('pivot', [0, -1.2, -P.boltU]);
  if (P.scope) scope(b, P.scope.h, P.scope);
  else b.anchor('sight', [0, 1.48, -(E - 1.4)]);
}

export function buildOryx(b) {
  atlasRifle(b, {
    rec: 'paint_sand', recEnd: 10.4, boltU: 7.6, muzzleU: 26.35,
    grip: { u0: 2.4, u1: 4.05, v0: -1.28, L: 4.05, ang: 13 }, guardU: [4.05, 6.85], trig: [5.1, -1.35],
    mag: { u0: 6.95, u1: 9.3, v0: -1.3, len: 8.1, curve: 1.0, mat: 'paint_rust' },
    hg: [11.05, 17.8], hgBot: -1.45,
  });
  return {
    ...H(RH(2.5, -2.15, 16), { p: [0.10, -1.56, -14.9], across: [0, 0.05, 1], palm: [-0.49, 0.87, 0], pose: 'cradle' },
      { magGrab: MAGG(9.6, -3.6), chargeGrab: { p: [1.4, 0.55, -7.2], across: [0, 0, 1], palm: [-0.4, -0.9, 0], pose: 'pinch' } }),
    magPivot: 'rock', boltTravel: 3.6,
  };
}

export function buildIbex(b) {
  atlasRifle(b, {
    rec: 'paint_teal', recEnd: 10.4, boltU: 7.6, muzzleU: 24.65, muzzle: 'cone', stock: 'tube', steelGuard: true,
    grip: { u0: 2.45, u1: 4.05, v0: -1.28, L: 4.05, ang: 16 }, guardU: [4.05, 6.85], trig: [5.1, -1.35],
    mag: { u0: 6.95, u1: 9.3, v0: -1.3, len: 8.6, curve: 0.35, rake: 0.05, mat: 'paint_sand' },
    hg: [11.0, 17.2], hgBot: -1.55,
  });
  return {
    ...H(RH(3.35, -2.15, 18), LHg(14.6, -1.55, -0.55), { magGrab: MAGG(9.6, -3.6), chargeGrab: { p: [1.4, 0.8, -7.3], across: [0, 0, 1], palm: [-0.4, -0.9, 0], pose: 'pinch' } }),
    magPivot: 'rock', boltTravel: 3.6,
  };
}

export function buildAddax(b) {
  // compact: receiver ends earlier, grip further back, short barrel, scope on a block mount
  atlasRifle(b, {
    rec: 'paint_ochre', recEnd: 8.4, boltU: 7.4, muzzleU: 21.7,
    grip: { u0: 0.9, u1: 2.5, v0: -1.3, L: 3.95, ang: 16 }, guardU: [2.5, 4.7], trig: [3.2, -1.5],
    mag: { u0: 4.6, u1: 7.0, v0: -1.3, len: 7.6, curve: 0.8, mat: 'paint_rust' },
    hg: [9.0, 14.6], hgBot: -1.95,
    scope: { h: 2.3, u0: -0.8, len: 9.5, tube: 0.5, obj: 0.92, oc: 0.8, tr: 0.42, th: 0.7, hex: true, mount: 'block', rings: [1.6, 5.4], mat: 'paint_sand', capMat: 'paint_rust', parallax: false },
  });
  return {
    ...H(RH(1.8, -2.4, 16), LHg(12.5, -2.0, -0.55), { magGrab: MAGG(6.5, -4.0), chargeGrab: { p: [1.4, 0.8, -7.3], across: [0, 0, 1], palm: [-0.4, -0.9, 0], pose: 'pinch' } }),
    magPivot: 'rock', scope: true, boltTravel: 3.0,
  };
}

// ================================= Mouflon (g3sg1): semi-auto DMR ============================
export function buildMouflon(b) {
  const D = b.detail;
  // long slab receiver (sand) with a top rail for the scope block, full-length olive-wood stock
  b.add('paint_sand', side([[-0.2, 0.55], [-0.2, -0.95], [0.3, -1.2], [10.5, -1.2], [11.6, -0.9], [11.6, 0.45], [11.0, 0.72], [0.3, 0.72]], 1.2, { r: 0.08, bevel: 0.07 }));
  rail(b, 'steel', 0.2, 10.6, 0.72, { w: 0.85 });
  rivets(b, [[[0.62, 0.3, -1.2], 1], [[0.62, -0.8, -1.2], 1], [[-0.62, 0.3, -1.2], -1], [[-0.62, -0.8, -1.2], -1], [[0.62, 0.3, -10.6], 1], [[-0.62, 0.3, -10.6], -1]]);
  // left-side charging tube with a folded cocking lever (Raider: cord-wrapped tip)
  b.add('steel', cyl(0.24, 0.24, 9.0, 12, { u0: 4.5 }), { p: [-0.72, 0.35, 0] });
  b.part('bolt', [0, 0.45, -8.2]);
  b.add('bright', side([[5.6, -0.2], [8.6, -0.2], [8.6, 0.32], [5.6, 0.32]], 1.02, { r: 0.08, bevel: 0.04 }));
  b.add('steel', box(0.12, 0.2, 1.4, { r: 0.05 }), { p: [-1.0, 0.35, -12.3], r: [0, 25, 0] });
  b.add('cord_red', cyl(0.16, 0.16, 0.6, 10, { axis: 'x' }), { p: [-1.35, 0.35, -12.65] });
  b.part('body');
  b.add('dark', side([[5.4, -0.25], [8.8, -0.25], [8.8, 0.4], [5.4, 0.4]], 0.02, { x: 0.615, bevel: 0 }));
  // heavy fluted barrel + cage brake, bipod stubs folded under the handguard
  b.add('blued', lathe([[0.6, 11.4], [0.5, 12.0], [0.44, 13], [0.42, 22.0], [0.36, 22.4], [0.36, 24.6]], 24));
  if (D) for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; b.add('dark', box(0.05, 0.08, 6.5, { r: 0.03 }), { p: [Math.cos(a) * 0.42, Math.sin(a) * 0.42, -(18.9)], r: [0, 0, a / G.DEG] }); }
  cageBrake(b, 'blued', 24.5, 0.48, 2.3);
  // wood handguard (olive) with a steel heat plate, wire binding, sling stud
  const lower = side([[11.5, 0.45], [19.0, 0.45], [19.2, -0.2], [18.8, -1.55], [12.0, -1.6], [11.5, -1.1]], 2.05, { r: 0.25, bevel: 0.38, bseg: 4, cseg: 5 });
  b.add('wood_olive', deform(lower, (v) => { const t = Math.min(1, Math.max(0, (0.45 - v.y) / 2)); v.x *= 0.82 + 0.18 * Math.sin(t * Math.PI * 0.9 + 0.2); }, 55));
  coil(b, 'wire', 12.3, 13.2, 1.05, 1.05, -0.55, { pitch: 0.11, r: 0.04 });
  coil(b, 'wire', 17.4, 18.3, 1.05, 1.05, -0.55, { pitch: 0.11, r: 0.04 });
  for (const s of [-1, 1]) b.add('steel', G.tube([[0.35 * s, -1.4, -19.0], [0.42 * s, -1.75, -15.5], [0.42 * s, -1.85, -13.2]], 0.13, { rs: 8 }));
  // grip, guard, trigger
  grip(b, 'wood_cedar', { u0: 0.4, u1: 2.0, v0: -1.2, L: 3.5, ang: 14, w: 1.12, swell: 0.12, wire: 'wire', wrapFrom: 0.3, wrapTo: 0.7, turns: 14 });
  guard(b, 'steel', 2.0, 4.6, -1.2, 0.42, 1.05, { square: true });
  trigger(b, 2.9, -1.25, 'blued');
  // thumbhole-less long stock with a raised cheek riser block (screwed on) + recoil pad
  const stock = side([[0.0, 0.45], [-1.0, 0.45], [-5.5, 0.1], [-10.2, -0.2], [-10.35, -0.4], [-10.35, -5.6], [-10.1, -5.8], [-6.2, -4.6], [-3.4, -3.0], [-1.4, -1.8], [0.0, -1.2]], 1.12, { r: 0.4, bevel: 0.34, bseg: 4, cseg: 5 });
  b.add('wood_olive', deform(stock, (v) => { const t = Math.min(1, Math.max(0, v.z / 10.3)); v.x *= 1 + 0.35 * t; }, 55));
  b.add('wood_cedar', side([[-3.2, 0.25], [-8.4, -0.05], [-8.4, 1.05], [-3.6, 1.15]], 1.0, { r: 0.3, bevel: 0.2, bseg: 3 }));
  if (D) for (const u of [-4.2, -7.6]) G.screw(b, 'steel', [0.52, 0.6, -u], 0.09, 'x');
  b.add('rubber', side([[-10.75, -0.25], [-10.3, -0.25], [-10.3, -5.75], [-10.75, -5.65]], 1.6, { r: 0.2, bevel: 0.1 }));
  tacks(b, 0.66, -6.8, -2.8, 1, 0.8);
  // magazine: short 20-rd steel box (oxide)
  boxMag(b, { u0: 4.65, u1: 6.9, v0: -0.9, len: 5.6, curve: 0.15, mat: 'paint_rust', w: 1.1, base: 'steel', tab: false, pivotFront: true });
  scope(b, 2.4, { u0: -1.6, len: 13.2, tube: 0.59, obj: 1.15, oc: 0.85, mat: 'paint_sand', capMat: 'paint_rust', hex: true, rings: [1.6, 7.0] });
  b.anchor('muzzle', [0, 0, -26.8]);
  b.anchor('eject', [0.65, 0.2, -5]);
  b.anchor('pivot', [0, -1.0, -5.5]);
  return {
    ...H(RH(0.9, -2.2, 16), LHg(14.5, -1.7, -0.55), { magGrab: MAGG(5.8, -3.4), chargeGrab: { p: [-1.5, 1.0, -12.3], across: [0, -0.1, 1], palm: [0.9, -0.3, 0], pose: 'pinch' } }),
    scope: true, magPivot: 'straight', boltTravel: 3.0,
  };
}

// ================================= Boar (negev): belt-fed LMG =================================
export function buildBoar(b) {
  const D = b.detail;
  // boxy receiver (oxide) with a hinged feed cover (part 'cover'), carry bar, fin-cooled barrel
  b.add('paint_rust', side([[0, -0.95], [11.6, -0.95], [11.6, 1.25], [0.5, 1.3], [0, 0.9]], 1.75, { r: 0.12, bevel: 0.08 }));
  rivets(b, [[[0.89, 0.9, -1.0], 1], [[0.89, -0.6, -1.0], 1], [[-0.89, 0.9, -1.0], -1], [[-0.89, -0.6, -1.0], -1], [[0.89, 0.9, -11.0], 1], [[-0.89, 0.9, -11.0], -1]], 0.1);
  b.part('cover', [0, 1.3, -8.5]);
  b.add('paint_sand', side([[1.3, 1.2], [8.6, 1.2], [8.6, 2.0], [2.0, 2.1], [1.3, 1.75]], 1.85, { r: 0.14, bevel: 0.06 }));
  if (D) { b.add('steel', side([[1.1, 1.7], [2.2, 1.7], [2.2, 2.35], [1.1, 2.35]], 0.6, { r: 0.08 })); for (let u = 3; u < 8; u += 0.9) b.add('paint_sand', box(1.9, 0.08, 0.3, { r: 0.04 }), { p: [0, 2.08, -u] }); }
  b.part('body');
  // barrel with stacked cooling fins + cage brake
  b.add('blued', lathe([[0.55, 11.5], [0.5, 12], [0.45, 29.3], [0.4, 29.4]], 18));
  if (D) for (let u = 12.5; u < 19; u += 0.32) b.add('blued', lathe([[0.45, u], [0.72, u + 0.05], [0.72, u + 0.13], [0.45, u + 0.18]], 16));
  cageBrake(b, 'blued', 29.3, 0.5, 2.3);
  // steel carry bar + cord wrap
  b.add('steel', G.tube([[0, 1.3, -12.2], [0, 3.2, -13.2], [0, 3.3, -16.4], [0, 1.0, -17.6]], 0.16, { rs: 10 }));
  coil(b, 'cord', 13.6, 16.0, 0.17, 0.17, 3.3, { pitch: 0.1, r: 0.05 });
  // wood lower handguard (where the support hand goes) bound by two band clamps
  b.add('wood_cedar', side([[12.0, -0.6], [19.0, -0.6], [18.8, -2.1], [12.3, -2.1]], 1.75, { r: 0.3, bevel: 0.34, bseg: 3 }));
  bandClamp(b, 'steel', 12.8, 0.9, 0.85, -1.25);
  bandClamp(b, 'steel', 18.2, 0.9, 0.85, -1.25);
  // folded bipod legs under the barrel
  for (const s of [-1, 1]) b.add('steel', G.tube([[0.32 * s, -0.4, -28.5], [0.36 * s, -0.55, -24.5], [0.36 * s, -0.6, -21.2]], 0.15, { rs: 8 }));
  grip(b, 'wood_cedar', { u0: 1.0, u1: 2.6, v0: -0.85, L: 4.1, ang: 16, w: 1.2, swell: 0.12, wire: 'wire', turns: 16 });
  guard(b, 'steel', 2.6, 4.8, -0.85, 0.55, 0.95, { square: true });
  trigger(b, 3.3, -0.9, 'blued');
  // skeletal steel-tube butt with a canvas cheek sleeve
  b.add('paint_rust', G.tube([[0, 0.5, 0.1], [0, 0.2, 9.0]], 0.3, { rs: 12 }));
  b.add('paint_rust', G.tube([[0, -0.8, 0.1], [0, -3.8, 9.0]], 0.28, { rs: 12 }));
  b.add('rubber', box(1.6, 4.9, 0.6, { r: 0.22 }), { p: [0, -1.75, 9.35] });
  b.add('canvas', lathe([[0.42, -1.2], [0.48, -1.1], [0.48, -6.4], [0.42, -6.5]], 14), { p: [0, 0.38, 0], r: [0, 180, 0] });
  // ammo box (part 'mag'): steel can with canvas sides, belt rising into the feed
  b.part('mag', [0, -0.9, -6.5]);
  b.add('paint_sand', side([[4.6, -1.0], [9.0, -1.0], [9.0, -6.3], [4.6, -6.3]], 3.0, { r: 0.18, bevel: 0.08 }), { p: [-0.6, 0, 0] });
  if (D) {
    for (const s of [-1, 1]) b.add('canvas', side([[5.0, -1.6], [8.6, -1.6], [8.6, -5.8], [5.0, -5.8]].map((p) => [...p, 0.3]), 0.08, { x: -0.6 + s * 1.53, bevel: 0.03 }));
    b.add('steel', side([[6.2, -0.9], [7.4, -0.9], [7.4, -1.1], [6.2, -1.1]], 1.6, { r: 0.05 }), { p: [-0.6, 0, 0] });
    for (let i = 0; i < 5; i++) b.add('brass', cyl(0.18, 0.18, 1.6, 8, { axis: 'x' }), { p: [0.4, -0.75 + i * 0.04, -(5.3 + i * 0.42)] });
  }
  b.part('body');
  // charging handle (part 'bolt'): slot along the right flank + a cord-wrapped T knob
  b.add('dark', side([[6.6, 0.05], [10.9, 0.05], [10.9, 0.35], [6.6, 0.35]], 0.02, { x: 0.885, bevel: 0 }));
  b.part('bolt', [0.9, 0.2, -10.2]);
  b.add('steel', side([[9.8, 0.08], [10.6, 0.08], [10.6, 0.32], [9.8, 0.32]], 0.3, { x: 1.0, r: 0.05, bevel: 0.02 }));
  b.add('steel', cyl(0.08, 0.08, 0.6, 8, { axis: 'x' }), { p: [1.3, 0.2, -10.2] });
  b.add('cord', cyl(0.17, 0.17, 0.55, 10, { axis: 'y' }), { p: [1.6, 0.2, -10.2] });
  b.anchor('charge', [1.6, 0.2, -10.2]);
  b.part('body');
  b.anchor('muzzle', [0, 0, -31.6]);
  b.anchor('eject', [0, -1, -5]);
  b.anchor('pivot', [0, -1.5, -6]);
  return { ...H(RH(1.6, -2.2, 16), LHg(15.5, -2.3, -0.7), { magGrab: MAGG(6.8, -3.5), chargeGrab: { p: [1.75, 0.75, -9.9], across: [0, 0, 1], palm: [-0.4, -0.9, 0], pose: 'pinch' } }), coverGrab: [-0.2, 2.8, -6], boltTravel: 3.4, magPivot: 'straight' };
}

// ================================= Hyena (mac10): welded-box machine pistol =================
export function buildHyena(b) {
  const D = b.detail;
  b.add('paint_teal', side([[0, -0.75], [9.6, -0.75], [9.6, 0.9], [0.4, 1.0], [0, 0.7]], 1.55, { r: 0.08, bevel: 0.06 }));
  if (D) {
    // weld beads along the seams + rivets
    for (const s of [1, -1]) { b.add('steel', G.tube([[0.79 * s, -0.75, -0.3], [0.79 * s, -0.75, -9.4]], 0.05, { rs: 5 }), { c: 0x8a8a8a }); }
    for (const s of [1, -1]) for (const [u, v] of [[0.6, 0.6], [0.6, -0.4], [9.0, 0.6], [9.0, -0.4], [4.5, 0.6]]) G.rivet(b, 'steel', [0.78 * s, v, -u], 0.1, s);
  }
  // barrel with a perforated jacket + cone
  b.add('blued', lathe([[0.36, 9.5], [0.36, 11.0]], 16));
  b.add('steel', lathe([[0.45, 9.6], [0.48, 9.7], [0.48, 10.9], [0.4, 11.0]], 16));
  if (D) for (let i = 0; i < 3; i++) for (let a = 0; a < 6; a++) b.add('dark', cyl(0.08, 0.08, 0.06, 8, { axis: 'y' }), { p: [Math.cos(a) * 0.48, Math.sin(a) * 0.48, -(9.95 + i * 0.35)], r: [0, 0, a * 57.3 - 90] });
  flashCone(b, 'blued', 11.0, 0.32, 0.35);
  // grip (mag well) with a cord wrap, guard, trigger, strap loop
  b.add('paint_teal', side([[3.0, -0.7], [4.7, -0.7], [4.55, -4.5], [4.4, -4.75], [3.05, -4.75], [2.9, -4.5]], 1.35, { r: 0.15, bevel: 0.18 }));
  if (D) for (let i = 0; i < 10; i++) b.add('cord', torus(1, 0.06, { rs: 5, ts: 18 }), { p: [0, -1.4 - i * 0.28, -(3.8 + 0.01 * i)], r: [90, 0, 0], s: [0.72, 0.92, 1] });
  guard(b, 'steel', 4.7, 6.8, -0.7, 0.5, 0.9);
  trigger(b, 5.3, -0.75, 'blued');
  b.add('leather_tan', torus(0.9, 0.12, { rs: 6, ts: 18, arc: Math.PI }), { p: [0, -0.75, -8.8], r: [0, 90, 180] });
  // folded wire stock along the right flank
  b.add('steel', cyl(0.12, 0.12, 8.5, 8, { u0: -1.0 }), { p: [0.55, -0.4, 0] });
  b.add('steel', cyl(0.12, 0.12, 8.5, 8, { u0: -1.0 }), { p: [-0.55, -0.4, 0] });
  b.add('rubber', box(1.45, 0.9, 0.35, { r: 0.12 }), { p: [0, -0.4, 1.1] });
  b.part('bolt', [0, 1.1, -5.5]);
  b.add('steel', side([[5.0, 0.95], [6.0, 0.95], [5.9, 1.4], [5.1, 1.4]], 0.5, { r: 0.12 }));
  b.part('body');
  boxMag(b, { u0: 3.25, u1: 4.4, v0: -4.6, len: 5.2, w: 0.75, mat: 'paint_rust', base: 'steel', ribs: false, lip: false, pivotFront: false });
  b.anchor('muzzle', [0, 0, -11.35]);
  b.anchor('eject', [0, -0.8, -6.5]);
  b.anchor('pivot', [0, -1.5, -5]);
  return { ...H(RH(3.8, -2.0, 4, 1.1), { p: [-0.2, -1.95, -8.8], across: [0, 0.1, 1], palm: [0.3, 0.95, 0], pose: 'wrap' }, { magGrab: MAGG(3.8, -8.5) }), magPivot: 'straight', boltTravel: 2.5, elbowL: [-4, -8, 5] };
}

// ================================= Jackal (tec9): long machine pistol =========================
export function buildJackal(b) {
  const D = b.detail;
  // stamped upper (sand) with a ribbed top, polymer-free steel lower
  b.add('paint_sand', side([[0, -0.55], [6.2, -0.55], [6.2, 0.7], [0.3, 0.75], [0, 0.4]], 1.12, { r: 0.1, bevel: 0.06 }));
  b.add('steel', side([[1.5, -0.55], [6.3, -0.55], [6.3, -1.3], [1.3, -1.3]], 1.2, { r: 0.12, bevel: 0.07 }));
  if (D) for (let u = 0.8; u < 5.8; u += 0.4) b.add('paint_sand', box(0.5, 0.08, 0.2, { r: 0.03 }), { p: [0, 0.78, -u] });
  // perforated jacket: square-section with long slots (original), cone muzzle
  b.add('paint_rust', cross([[-0.55, -0.5], [0.55, -0.5], [0.55, 0.5], [-0.55, 0.5]].map((p) => [...p, 0.14]), 4.1, { u0: 6.1, bevel: 0.05 }));
  if (D) for (let i = 0; i < 4; i++) for (const s of [-1, 1]) b.add('dark', box(0.04, 0.3, 0.6, { r: 0.04 }), { p: [s * 0.56, 0, -(6.6 + i * 0.95)] });
  b.add('blued', lathe([[0.2, 10.2], [0.28, 10.25], [0.28, 10.9], [0.14, 10.92]], 14));
  // grip: cedar, cord bound; guard; trigger
  grip(b, 'wood_cedar', { u0: 0.2, u1: 1.9, v0: -1.2, L: 3.9, ang: 12, w: 1.15, swell: 0.1, cord: 'cord', turns: 8, wrapFrom: 0.25, wrapTo: 0.75 });
  guard(b, 'steel', 1.9, 3.8, -1.2, 0.42, 1.05);
  trigger(b, 2.9, -1.25, 'blued');
  b.part('bolt', [0, 0.72, -1.5]);
  b.add('steel', cyl(0.09, 0.09, 0.8, 10, { axis: 'x' }), { p: [-0.9, 0.3, -1.5] });
  b.add('wood_cedar', sphere(0.2, 10, 8), { p: [-1.35, 0.3, -1.5] });
  b.part('body');
  boxMag(b, { u0: 4.3, u1: 5.6, v0: -1.0, len: 6.2, w: 0.85, mat: 'paint_rust', base: 'steel', ribs: [0.5], lip: false, rake: -0.04, pivotFront: true });
  b.add('steel', side([[4.1, -1.3], [5.8, -1.3], [5.8, -1.9], [4.1, -1.9]], 1.05, { r: 0.08, bevel: 0.04 }));
  b.anchor('muzzle', [0, 0, -10.95]);
  b.anchor('eject', [0.6, 0.3, -3.5]);
  b.anchor('pivot', [0, -1.5, -3]);
  const t = Math.tan(12 * Math.PI / 180);
  const at = (dy) => [1.05 - dy * t, -1.2 - dy];
  const [ru, rv] = at(1.25);
  return {
    hands: {
      R: { p: [0.875, rv, -(ru - 1.2)], across: [0, -Math.cos(12 * Math.PI / 180), t * Math.cos(12 * Math.PI / 180)], palm: [-0.82, 0, -0.57], pose: 'trigger' },
      L: { p: [-0.1, -2.6, -4.9], across: [0, 0.2, 1], palm: [0.5, 0.2, -0.85], pose: 'wrap' },
      magGrab: { p: [-0.7, -4.8, -4.9], across: [0, 0, 1], palm: [0.95, 0.1, 0], pose: 'cup' },
    },
    slideTravel: 0, boltTravel: 2.2,
  };
}
