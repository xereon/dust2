// Knives, grenades, the breach charge and the disarm kit (original SIROCCO designs). Gun space
// per geo.js: the held item's handle/body sits around the origin.
//   knife_t  Raider recurve chopper: broad hand-forged blade with a hammered flat, brass bolster,
//            cord-wrapped tang with a ring pommel
//   knife_ct Warden utility knife: blackened sheepsfoot blade with a long swedge, slate
//            polymer handle with a finger choil and a glass-breaker pommel
//   frag     faceted 10-sided body with a ribbed fragmentation sleeve
//   flash    hexagonal aluminium can with slot ports and a white band
//   smoke    squat can with a domed vent cap; incendiary: slim ribbed can with a red band
//   molotov  flat-sided flask, cord-bound neck, rag wick; decoy: puck with a speaker grille
//   c4       Breach Charge: wedge housing, foam stand-off pad, rotary arming dial + amber screen
//   defusekit Disarm Kit: slate roll-up tool case with cutters and a probe
import * as G from './geo.js';

const { side, lathe, cyl, box, sphere, torus, deform, tube } = G;

// Blade from a side profile, ground to an edge: x thickness tapers from the spine to the edge.
function blade(pts, spineV, edgeV, t, mat, b, o = {}) {
  const g = side(pts, t, { r: 0.02, bevel: 0.015, bseg: 1, cseg: 4 });
  b.add(mat, deform(g, (v) => {
    const k = Math.min(1, Math.max(0, (v.y - edgeV) / (spineV - edgeV)));
    const grind = o.flat ? Math.max(0.12, Math.min(1, (k - 0.05) / 0.45)) : Math.max(0.1, Math.pow(k, 0.7));
    v.x *= grind;
  }, 30), o.opt || {});
}

export function buildKnife(b, variant = 'ct') {
  const D = b.detail;
  if (variant === 't') {
    blade([[0, -0.4], [2.6, -0.55], [5.2, -0.75], [6.9, -0.55], [7.6, 0.0], [7.4, 0.35], [5.6, 0.5], [3.0, 0.62], [0, 0.62]], 0.62, -0.75, 0.24, 'satin', b, { flat: true });
    if (D) {
      b.add('blued', side([[0.4, 0.2], [5.4, 0.25], [5.4, 0.5], [0.4, 0.55]].map((p) => [...p, 0.1]), 0.25, { bevel: 0.01 }), { c: 0x9a9a9a });
      b.add('dark', box(0.03, 0.08, 3.6, { r: 0.01 }), { p: [0.1, 0.05, -2.6] });
    }
    b.add('brass', side([[-0.5, -0.85], [0.08, -0.85], [0.08, 0.95], [-0.5, 0.95]], 0.7, { r: 0.18, bevel: 0.08 }));
    b.add('wood_cedar', side([[-0.5, 0.58], [-0.5, -0.5], [-2.6, -0.62], [-4.6, -0.55], [-5.0, -0.3], [-5.0, 0.4], [-4.6, 0.62]], 0.88, { r: 0.18, bevel: 0.28, bseg: 3 }));
    if (D) for (let i = 0; i < 12; i++) b.add('cord', torus(0.55, 0.07, { rs: 5, ts: 16 }), { p: [0, 0.03, 0.85 + i * 0.32], s: [0.92, 1.15, 1] });
    b.add('brass', lathe([[0.001, 5.0], [0.46, 5.02], [0.5, 5.3], [0.36, 5.55], [0.001, 5.6]], 16), { r: [0, 180, 0], p: [0, 0.05, 0] });
    if (D) b.add('brass', torus(0.28, 0.07, { rs: 6, ts: 16 }), { p: [0, 0.05, 5.85], r: [0, 90, 0] });
    b.anchor('muzzle', [0, 0.1, -7.5]);
    b.anchor('pivot', [0, 0, 2]);
    return knifeCfg(0.05);
  }
  blade([[0, -0.45], [6.3, -0.45], [6.9, -0.3], [6.8, 0.05], [6.0, 0.4], [4.0, 0.56], [0, 0.56]], 0.56, -0.45, 0.22, 'paint_black', b);
  if (D) {
    b.add('stainless', deform(side([[0.2, -0.47], [6.3, -0.47], [6.85, -0.3], [6.6, -0.18], [6.1, -0.3], [0.2, -0.3]], 0.06, { bevel: 0.01, r: 0.02 }), (v) => { v.x *= 0.6; }, 30));
    b.add('stainless', box(0.03, 0.06, 2.4, { r: 0.01 }), { p: [0.08, 0.36, -4.9], r: [-8, 0, 0] });
    for (let i = 0; i < 7; i++) b.add('dark', box(0.24, 0.05, 0.05, { r: 0.01 }), { p: [0, 0.58, -(0.3 + i * 0.16)] });
  }
  b.add('anod_dark', side([[-0.4, -0.7], [0.05, -0.7], [0.05, 0.8], [-0.4, 0.8]], 0.5, { r: 0.12, bevel: 0.05 }));
  b.add('poly_slate', side([[-0.4, 0.58], [-0.4, -0.45], [-0.9, -0.75], [-1.4, -0.5], [-4.2, -0.58], [-4.9, -0.5], [-5.0, 0.1], [-4.8, 0.62]], 0.94, { r: 0.18, bevel: 0.3, bseg: 3 }));
  if (D) for (const s of [-1, 1]) b.add('stipple_slate', side([[-1.6, 0.35], [-4.3, 0.35], [-4.3, -0.35], [-1.6, -0.35]].map((p) => [...p, 0.25]), 0.06, { x: s * 0.48, bevel: 0.02 }));
  b.add('anod_dark', lathe([[0.001, 4.85], [0.4, 4.9], [0.46, 5.1], [0.22, 5.6], [0.001, 5.65]], 8, { crease: 30 }), { r: [0, 180, 0], p: [0, 0.05, 0] });
  b.anchor('muzzle', [0, 0.1, -6.9]);
  b.anchor('pivot', [0, 0, 2]);
  return knifeCfg(0.05);
}
function knifeCfg(y) {
  return { hands: { R: { p: [-0.5, y - 0.38, 2.35], across: [0, 0, 1], palm: [0.8, 0.6, 0], pose: 'fist' } }, family: 'knife' };
}

// ---------------- grenades ----------------
function fuze(b, top, bodyR, spoonLen, mat = 'anod_dark') {
  b.add(mat, lathe([[0.36, top - 0.05], [0.42, top], [0.42, top + 0.45], [0.32, top + 0.6], [0.001, top + 0.63]], 8, { crease: 30 }), { r: [90, 0, 0] });
  const pts = [[0, top + 0.55, -0.1], [0, top + 0.6, 0.35], [0, top + 0.3, 0.55], [0, top - 0.3, bodyR + 0.12], [0, top - spoonLen, bodyR + 0.05]];
  b.add('steel', tube(pts, 0.1, { rs: 4, seg: 20 }), { s: [3.2, 1, 0.4] });
  b.part('pin', [0.45, top + 0.35, 0]);
  b.add('steel', torus(0.42, 0.045, { rs: 6, ts: 20 }), { p: [0.95, top + 0.25, 0], r: [0, 90, 0] });
  b.add('steel', cyl(0.04, 0.04, 0.6, 6, { axis: 'x' }), { p: [0.45, top + 0.35, 0] });
  b.part('body');
}
const band = (b, mat, r, y0, y1, segs = 24, o = {}) => b.add(mat, lathe([[r, y0], [r + 0.02, y0 + 0.02], [r + 0.02, y1 - 0.02], [r, y1]], segs, o), { r: [90, 0, 0], c: o.c });

export function buildGrenade(b, key) {
  const D = b.detail;
  let top = 2.0;
  if (key === 'hegrenade') {
    b.add('paint_od', lathe([[0.001, -1.9], [0.7, -1.85], [1.15, -1.4], [1.22, -0.6], [1.22, 0.8], [1.05, 1.45], [0.5, 1.7], [0.42, 1.75]], 10, { crease: 25 }), { r: [90, 0, 0] });
    if (D) for (let k = 0; k < 5; k++) band(b, 'paint_od', 1.22, -0.5 + k * 0.28, -0.32 + k * 0.28, 10, { crease: 25, c: 0xcccccc });
    if (D) band(b, 'paint_ochre', 1.06, 1.2, 1.4, 10, { crease: 25 });
    top = 1.72; fuze(b, top, 1.2, 2.4);
  } else if (key === 'decoy') {
    b.add('poly_slate', lathe([[0.001, -0.6], [1.15, -0.55], [1.25, -0.3], [1.25, 0.35], [1.1, 0.6], [0.4, 0.66]], 24), { r: [90, 0, 0] });
    if (D) for (let i = 0; i < 18; i++) { const a = i * 2.39996, r = 0.18 * Math.sqrt(i + 0.5); b.add('dark', cyl(0.06, 0.06, 0.04, 6, { axis: 'y' }), { p: [Math.cos(a) * r, 0.64, Math.sin(a) * r] }); }
    top = 0.66; fuze(b, top, 1.25, 1.1);
  } else if (key === 'flashbang') {
    b.add('anod_slate', lathe([[0.001, -2.2], [0.8, -2.15], [0.84, -2.0], [0.84, 1.6], [0.72, 1.75], [0.38, 1.8]], 6, { crease: 25, phi0: Math.PI / 6 }), { r: [90, 0, 0] });
    if (D) for (let k = 0; k < 3; k++) for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      b.add('dark', box(0.08, 0.7, 0.24, { r: 0.04 }), { p: [Math.cos(a) * 0.79, -1.25 + k * 1.0, Math.sin(a) * 0.79], r: [0, -a * 57.3, 0] });
    }
    if (D) band(b, 'paint_white', 0.84, 1.05, 1.32, 6, { crease: 25, phi0: Math.PI / 6 });
    top = 1.8; fuze(b, top, 0.84, 2.8);
  } else if (key === 'smokegrenade') {
    b.add('paint_grey', lathe([[0.001, -1.8], [1.3, -1.75], [1.38, -1.6], [1.38, 0.9], [1.2, 1.35], [0.45, 1.55]], 28), { r: [90, 0, 0] });
    if (D) {
      band(b, 'paint_sand', 1.38, -0.6, 0.22, 28);
      for (let i = 0; i < 6; i++) b.add('dark', cyl(0.11, 0.11, 0.2, 8, { axis: 'y' }), { p: [Math.cos(i * 1.047) * 0.8, 1.32, Math.sin(i * 1.047) * 0.8] });
    }
    top = 1.55; fuze(b, top, 1.38, 2.4);
  } else if (key === 'incgrenade') {
    b.add('paint_grey', lathe([[0.001, -2.4], [0.95, -2.35], [1.0, -2.2], [1.0, 1.9], [0.88, 2.05], [0.4, 2.1]], 24), { r: [90, 0, 0] });
    if (D) {
      for (let k = 0; k < 8; k++) band(b, 'paint_grey', 1.0, -1.8 + k * 0.42, -1.6 + k * 0.42, 24, { c: 0xbbbbbb });
      band(b, 'paint_red', 1.05, 1.2, 1.77, 24);
    }
    top = 2.1; fuze(b, top, 1.0, 3.0);
  } else if (key === 'molotov') {
    const flat = (v) => { v.x *= 1.15; v.z *= 0.62; };
    b.add('glass_green', deform(lathe([[0.001, -3.6], [1.1, -3.55], [1.2, -3.3], [1.2, 0.4], [1.0, 1.2], [0.45, 2.1], [0.4, 3.3], [0.46, 3.4], [0.44, 3.6]], 24, { crease: 50 }), flat, 50), { r: [90, 0, 0] });
    if (D) for (let i = 0; i < 6; i++) b.add('cord', torus(0.44, 0.06, { rs: 5, ts: 14 }), { p: [0, 2.3 + i * 0.16, 0], r: [90, 0, 0] });
    if (D) b.add('wrapper', deform(lathe([[1.21, -1.4], [1.22, -1.35], [1.22, -0.1], [1.21, -0.05]], 24), flat, 50), { r: [90, 0, 0], c: 0xd8c898 });
    b.add('cloth_rag', deform(tube([[0, 3.2, 0], [0, 3.9, 0.05], [0.1, 4.5, 0.3], [0.35, 4.9, 0.1], [0.6, 5.0, -0.3]], 0.34, { rs: 8, seg: 16 }), (v) => { v.x += Math.sin(v.y * 7) * 0.06; v.z += Math.cos(v.y * 5) * 0.05; }, 70));
    if (D) b.add('cloth_rag', deform(tube([[0, 4.2, 0], [-0.5, 4.5, 0.4], [-0.9, 4.2, 0.7]], 0.12, { rs: 6, seg: 10 }), (v) => { v.y += Math.sin(v.x * 9) * 0.04; }, 70));
    b.anchor('muzzle', [0.6, 5.0, -0.3]);
    b.anchor('pivot', [0, 0, 0]);
    return nadeCfg(0, true);
  }
  b.anchor('muzzle', [0, top + 0.6, 0]);
  b.anchor('pivot', [0, 0, 0]);
  return nadeCfg(top, false);
}
function nadeCfg(top, bottle) {
  return {
    hands: {
      R: bottle ? { p: [0.95, -0.5, 0.4], across: [0, -1, 0.1], palm: [-1, 0, -0.2], pose: 'wrap' }
        : { p: [1.1, -0.2, 0.4], across: [0, -0.95, 0.2], palm: [-0.95, 0, -0.3], pose: 'cup' },
      L: { p: [-2.5, -2.0, 1.0], across: [0, -0.9, 0.3], palm: [0.9, 0.2, -0.3], pose: 'relaxed' },
    },
    family: 'grenade',
  };
}

// ---------------- Breach Charge (c4) ----------------
export function buildC4(b) {
  const D = b.detail;
  const outline = [[-3.4, -3.0, 0.6], [3.4, -3.0, 0.6], [2.6, 3.4, 0.9], [-2.6, 3.4, 0.9]];
  b.add('paint_sand', G.top(outline, 1.25, { bevel: 0.3, bseg: 3, cseg: 4, y: -0.35 }));
  b.add('rubber', G.top(outline.map((p) => [p[0] * 0.96, p[1] * 0.96, p[2]]), 0.5, { bevel: 0.15, bseg: 2, y: -1.2 }));
  b.add('paint_rust', G.top([[-0.6, -3.1, 0.2], [0.6, -3.1, 0.2], [0.5, 3.3, 0.2], [-0.5, 3.3, 0.2]], 0.35, { bevel: 0.1, y: 0.4 }));
  for (const s of [-1, 1]) b.add('canvas', box(0.45, 0.9, 1.6, { r: 0.12 }), { p: [s * 3.25, -0.4, 0.6], r: [0, s * 7, 0] });
  b.add('anod_dark', box(3.0, 0.4, 2.6, { r: 0.12 }), { p: [0, 0.48, -0.6] });
  b.add('lcd', box(1.5, 0.06, 0.7, { r: 0.04 }), { p: [0.55, 0.7, -1.3] });
  b.add('anod_slate', cyl(0.5, 0.5, 0.25, 20, { axis: 'y' }), { p: [-0.75, 0.78, -0.3] });
  if (D) {
    b.add('knurl_steel', cyl(0.52, 0.52, 0.12, 24, { axis: 'y' }), { p: [-0.75, 0.82, -0.3] });
    b.add('paint_white', box(0.08, 0.04, 0.4, { r: 0.02 }), { p: [-0.75, 0.93, -0.5] });
    for (let i = 0; i < 4; i++) b.add('polymer', box(0.38, 0.12, 0.3, { r: 0.05 }), { p: [0.15 + i * 0.42, 0.72, -0.2] });
    b.add('led_red', sphere(0.09, 8, 6), { p: [1.25, 0.72, -1.85] });
    // flip guard over the arming toggle
    b.add('anod_slate', box(0.7, 0.35, 0.9, { r: 0.1 }), { p: [1.0, 0.85, 0.35] });
    b.add('paint_red', box(0.2, 0.5, 0.2, { r: 0.06 }), { p: [1.0, 1.15, 0.35], r: [-30, 0, 0] });
    b.add('wire_yellow', tube([[1.3, 0.5, 0.7], [1.9, 0.9, 1.4], [1.6, 0.3, 2.4], [1.2, 0.1, 2.9]], 0.07, { rs: 6 }));
    b.add('rubber', tube([[-1.3, 0.6, 0.6], [-1.5, 1.8, 0.9], [-1.6, 3.0, 1.4]], 0.07, { rs: 6 }));
    for (const x of [-2.0, 2.0]) G.screw(b, 'steel', [x, 0.42, -2.2], 0.1, 'y');
  }
  b.anchor('muzzle', [0, 0.8, -3]);
  b.anchor('pivot', [0, 0, 0]);
  return {
    hands: {
      R: { p: [3.55, -0.7, 0.8], across: [0, 0, 1], palm: [-1, 0.1, 0], pose: 'cup' },
      L: { p: [-3.55, -0.7, 0.8], across: [0, 0, 1], palm: [1, 0.1, 0], pose: 'cup' },
    },
    family: 'c4',
  };
}

// ---------------- Disarm Kit ----------------
export function buildDefuseKit(b) {
  b.add('canvas', box(3.2, 1.1, 5.2, { r: 0.4 }), { c: 0x7a8794 });
  b.add('poly_black', box(3.3, 0.25, 0.7, { r: 0.1 }), { p: [0, 0.5, 1.3] });
  b.add('anod_slate', box(0.7, 0.3, 0.5, { r: 0.08 }), { p: [0, 0.6, 1.3] });
  b.add('paint_yellow', box(0.45, 0.32, 2.4, { r: 0.14 }), { p: [-0.6, 0.65, -2.6], r: [0, 8, 0] });
  b.add('paint_yellow', box(0.45, 0.32, 2.4, { r: 0.14 }), { p: [0.15, 0.65, -2.6], r: [0, -8, 0] });
  b.add('anod_dark', box(0.55, 0.22, 1.4, { r: 0.08 }), { p: [-0.22, 0.72, -4.2] });
  b.add('stainless', cyl(0.06, 0.03, 2.2, 8), { p: [0.95, 0.75, -2.6] });
  b.add('poly_slate', cyl(0.16, 0.16, 1.0, 10), { p: [0.95, 0.75, -1.2] });
  b.anchor('muzzle', [0, 0, -5]);
  b.anchor('pivot', [0, 0, 0]);
  return { hands: {}, family: 'c4' };
}
