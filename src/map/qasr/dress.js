// Qasr set dressing: landmarks (watchtower, water tower, shade tree, fountain), gameplay cover,
// market clutter, vegetation, the souk interior, the dye works and the rooftops. Everything is
// placed in SOURCE coordinates. Kit-built pieces (fountain, columns, planters, the tower)
// collide; props bring their own colliders (CONTRACT §6a).
import { rng } from '../../core/mathx.js';
import { Z, wadiZ } from './layout.js';
import { ngon, orient, clipWall } from './util.js';
import { window_ } from './decor.js';

/** yaw (deg) that turns a wall prop's local +z toward Source direction (mx, my). */
const face = (mx, my) => Math.atan2(mx, -my) * 180 / Math.PI;
const N = face(0, 1), Sd = face(0, -1), E = face(1, 0), W = face(-1, 0);

function P(K, name, args, x, y, z, yaw = 0) { return K.prop(name, args, [x, y, z], yaw); }

/** Octagonal column with base and capital, collides. */
function column(K, x, y, z0, z1, r = 12, mat = 'stone_block') {
  K.prismSolid(ngon([x, y], r + 5, 8), z0, z0 + 10, mat, { color: 0.9 });
  K.prismSolid(ngon([x, y], r, 8), z0 + 10, z1 - 14, mat, { color: 0.95 });
  K.prismSolid(ngon([x, y], r + 7, 8), z1 - 14, z1, mat, { color: 0.92, col: false });
}
/** Irregular puddle of standing water over a floor (no collision). */
function puddle(K, mat, [cx, cy], z, r, seed = 1, n = 16) {
  const R = rng(seed);
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, k = 0.62 + 0.38 * R() + 0.15 * Math.sin(a * 3 + seed);
    pts.push([cx + Math.cos(a) * r * k * 1.25, cy + Math.sin(a) * r * k * 0.85, z + 0.35]);
  }
  for (let i = 0; i < n; i++) K.poly(mat, orient([[cx, cy, z + 0.35], pts[i], pts[(i + 1) % n]], [0, 0, 1]), { col: 1, normal: [0, 0, 1] });
}
/** Painted floor decal polygon. */
function decal(K, P3, col) { K.poly('plaster_white#decal', orient(P3, [0, 0, 1]), { col, normal: [0, 0, 1] }); }
/** Objective marker: a hand-painted wind-rose ring with the letter, flat on the floor. */
function objectiveMark(K, [cx, cy], z, letter, r = 46) {
  const col = [0.95, 0.42, 0.12], zz = z + 0.2, w = 5, n = 36;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2;
    if (i % 9 === 8) continue; // stencil gaps
    decal(K, [[cx + (r - w) * Math.cos(a), cy + (r - w) * Math.sin(a), zz], [cx + r * Math.cos(a), cy + r * Math.sin(a), zz],
      [cx + r * Math.cos(b), cy + r * Math.sin(b), zz], [cx + (r - w) * Math.cos(b), cy + (r - w) * Math.sin(b), zz]], col);
  }
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + Math.PI / 4, ux = Math.cos(a), uy = Math.sin(a);
    decal(K, [[cx + ux * (r + 2) + uy * 6, cy + uy * (r + 2) - ux * 6, zz], [cx + ux * (r + 18), cy + uy * (r + 18), zz], [cx + ux * (r + 2) - uy * 6, cy + uy * (r + 2) + ux * 6, zz]], col);
  }
  const h = r * 0.95, t = 6, s = (x0, y0, x1, y1) => {
    const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy), nx = -dy / l * t / 2, ny = dx / l * t / 2;
    decal(K, [[cx + x0 + nx, cy + y0 + ny, zz + 0.05], [cx + x0 - nx, cy + y0 - ny, zz + 0.05], [cx + x1 - nx, cy + y1 - ny, zz + 0.05], [cx + x1 + nx, cy + y1 + ny, zz + 0.05]], col);
  };
  if (letter === 'A') { s(-h * 0.3, -h / 2, 0, h / 2); s(0, h / 2, h * 0.3, -h / 2); s(-h * 0.16, -h * 0.05, h * 0.16, -h * 0.05); }
  else {
    s(-h * 0.24, -h / 2, -h * 0.24, h / 2);
    s(-h * 0.24, h / 2, h * 0.12, h / 2); s(h * 0.12, h / 2, h * 0.24, h * 0.3); s(h * 0.24, h * 0.3, h * 0.12, h * 0.02); s(h * 0.12, h * 0.02, -h * 0.24, h * 0.02);
    s(h * 0.12, h * 0.02, h * 0.28, -h * 0.22); s(h * 0.28, -h * 0.22, h * 0.14, -h / 2); s(h * 0.14, -h / 2, -h * 0.24, -h / 2);
  }
}
/** Shade canvas stretched across a street along x (two-sided, sagging, no collision). */
function canopy(K, x0, x1, y0, y1, z, mat, sag = 10) {
  const n = 6;
  for (let i = 0; i < n; i++) {
    const a = i / n, b = (i + 1) / n;
    const za = z - sag * 4 * a * (1 - a), zb = z - sag * 4 * b * (1 - b);
    const xa = x0 + (x1 - x0) * a, xb = x0 + (x1 - x0) * b;
    const Q = [[xa, y0, za], [xb, y0, zb], [xb, y1, zb], [xa, y1, za]];
    K.poly(mat, orient(Q, [0, 0, -1]), { col: 0.85, normal: [0, 0, -1] });
    K.poly(mat, orient(Q, [0, 0, 1]), { col: 1, normal: [0, 0, 1] });
  }
}
/** Low rendered planter / parapet wall with coping (collides). */
function lowWall(K, a, b, z, h, t = 14, mat = 'plaster_white') {
  K.slab(a, b, z, z + h, t, mat, { color: 0.95 });
  K.slab(a, b, z + h, z + h + 3, t + 4, 'stone_block', { color: 0.95, col: false });
}

export function build(K) {
  // facade pieces that poses frame: placed exactly by decor (never planned away or suppressed)
  K.heroDecor = (K.heroDecor || []).concat([
    { kind: 'window', x: -1500, y: -1769, z: 56, ww: 40, wh: 58, bars: true },          // Potters' Row, big barred ground-floor window
    { kind: 'window', x: 1100, y: -1719, z: 150, ww: 38, wh: 56, bars: true },          // Awnings, first-storey barred window
    { kind: 'drift', x: 620, y: -620, drift: [-60, 62, 40, 26] },                      // Dyers' Lane, sand banked under the recessed window
  ]);
  paving(K);
  wadi(K);
  westLane(K);
  objectiveA(K);
  rooftops(K);
  mid(K);
  souk(K);
  dyeWorks(K);
  eastLane(K);
  citadel(K);
}

// ============================================================================ WADI (Raider spawn)
function wadi(K) {
  const R = rng(0x3ad1);
  // ---- the dry channel: river stones, boulders, reeds on the slopes, a washed-out cart
  for (let i = 0; i < 46; i++) {
    const x = -2700 + R() * 5400, y = -2190 + R() * 120;
    P(K, 'rubble', [12 + R() * 26], x, y, wadiZ(y), R() * 360);
  }
  for (const [x, y, s] of [[-470, -2140, 46], [-560, -2105, 30], [520, -2160, 52], [610, -2120, 34], [-1150, -2100, 44], [1020, -2150, 48], [-650, -2330, 38], [160, -2470, 30]]) {
    P(K, 'boulder', [s, (x * 7 + y) | 0], x, y, wadiZ(y) - s * 0.12, R() * 360);
  }
  for (let i = 0; i < 34; i++) {
    const side = R() < 0.5, x = -2700 + R() * 5400, y = side ? -2245 + R() * 50 : -2075 + R() * 55;
    if (Math.abs(x - 380) < 80) continue;
    P(K, 'reeds', [14 + R() * 14, 40 + R() * 30, i], x, y, wadiZ(y) - 1, R() * 360);
  }
  for (let i = 0; i < 10; i++) P(K, 'reeds', [16, 40 + R() * 20, 50 + i], -650 + R() * 1300, -2535 + R() * 25, 0, R() * 360);
  P(K, 'handCart', [2], 170, -2135, -32, 32);
  for (let i = 0; i < 8; i++) P(K, 'rubble', [14 + R() * 16], -650 + R() * 1300, -2520 + R() * 70, 0, R() * 360);
  // stepping stones across the channel
  for (let i = 0; i < 5; i++) K.obox([60 + (i % 2) * 14, -2172 + i * 22, -33], [30, 20, 8], 10 * i, 'stone_block', { col: false, color: 0.85 });
  // ---- the footbridge: a stone arch over the channel on two abutments (walk under it in the bed)
  {
    const x0 = 330, x1 = 430, ya = -2300, yb = -1960, za = 96;
    K.box([x0, ya, 0], [x1, ya + 50, za], 'stone_block', { color: 0.9 });
    K.box([x0, yb - 50, 0], [x1, yb, za], 'stone_block', { color: 0.9 });
    const n = 12, y0 = ya + 50, y1 = yb - 50;
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, s0 = Math.sin(t0 * Math.PI), s1 = Math.sin(t1 * Math.PI);
      const yA = y0 + (y1 - y0) * t0, yB = y0 + (y1 - y0) * t1;
      const top = za + 14 * Math.max(s0, s1), bot = 52 + 52 * Math.min(s0, s1);
      K.box([x0, yA, bot], [x1, yB, top], 'arch_stone', { color: 0.92 });
      for (const xx of [x0, x1 - 6]) K.box([xx, yA, top], [xx + 6, yB, top + 30], 'stone_block', { col: false, color: 0.9 });
    }
    for (const yy of [ya, yb - 50]) for (const xx of [x0, x1 - 6]) K.box([xx, yy, za], [xx + 6, yy + 50, za + 30], 'stone_block', { col: false, color: 0.9 });
    // stairs up to the deck from the south bank (dressing, not walkable: clipped)
    K.clip([x0, ya - 4, za], [x1, yb + 4, 420]);
  }
  // ---- retaining walls: buttressed rubble-stone south bank, a coped quay wall with drains on the north
  for (let x = -660; x <= 660; x += 165) {
    K.box([x - 20, -2550, 0], [x + 20, -2522, 126], 'stone_wall', { color: 0.9 });
    K.box([x - 16, -2522, 0], [x + 16, -2508, 64], 'stone_wall', { color: 0.88 });
  }
  for (const [xa, xb] of [[-700, -140], [140, 700], [-1500, -1180], [-1140, -700], [700, 1080], [1420, 1400]]) {
    if (xb <= xa) continue;
    K.box([xa, -2012, -2], [xb, -2002, 12], 'stone_block', { col: false, color: 0.9 });
  }
  for (const x of [-600, -380, 220, 470, -1320, 900, 1200]) {
    K.box([x - 7, -2008, 2], [x + 7, -2001, 9], 'window_frame', { col: false, color: 0.1 });
    K.poly('wet_stone', orient([[x - 9, -2001, 0.4], [x + 9, -2001, 0.4], [x + 12, -2030, -9], [x - 12, -2030, -9]], [0, 0, 1]), { col: 1, normal: [0, 0, 1] });
  }
  // ---- the quay frontage (north bank): shops, a wall fountain, an outside stair to an upper door
  const yw = -1850;
  for (const [x, c, sg] of [[-520, 'teal', 'quincaillerie'], [-300, 'grey', 'cafe'], [300, 'teal', 'epices'], [520, 'grey', 'boulangerie']]) {
    P(K, 'shopShutter', [96, 100, x === -300 ? 0.4 : 0, c], x, yw, 0, Sd);
    P(K, 'awning', [126, 42, { color: 'stripe', stripe: x < 0 ? 'madder' : 'indigo' }], x, yw, 132, Sd);
    P(K, 'shopSign', [sg, 76], x, yw, 142, Sd);
  }
  P(K, 'stall', [90, 50, 'saffron', 'produce'], -300, -1900, 0, Sd);
  P(K, 'sacks', [4, true, 17], -420, -1880, 0, 0);
  P(K, 'basket', [12, 10, 'lemon'], -200, -1890, 0, 0);
  // wall fountain: carved niche, spout, a shallow trough
  K.box([150, yw - 14, 0], [230, yw, 30], 'stone_block', { color: 0.9 });
  K.box([170, yw - 4, 30], [210, yw, 110], 'zellige', { col: false, color: 0.95 });
  K.box([160, yw - 8, 110], [220, yw, 120], 'stone_block', { col: false, color: 0.9 });
  P(K, 'pipe', [[190, 70, 1850], [190, 66, 1862]], 0, 0, 0, 0);
  // outside stair to an upper door (east end of the quay)
  for (let i = 0; i < 7; i++) K.box([570 + i * 16, yw - 40, 0], [586 + i * 16, yw, 16 + i * 16], 'stone_block', { color: 0.92 });
  K.box([682, yw - 40, 0], [700, yw, 112], 'stone_block', { color: 0.92 });
  P(K, 'doubleDoor', [44, 90, 0, { depth: 10, paint: 'shutterblue', seed: 3 }], 650, yw + 3, 112, Sd);
  P(K, 'plant', [0], 600, -1880, 0, 0);
  P(K, 'plant', [2], -660, -1880, 0, 0);
  // washing hung across the channel on timber posts
  for (const [x, ph] of [[-260, 5], [240, 6], [-1200, 7]]) {
    for (const y of [-2215, -2045]) K.box([x - 2, y - 2, wadiZ(y)], [x + 2, y + 2, wadiZ(y) + 120], 'wood_planks', { col: true, color: 0.6 });
    P(K, 'clothLine', [170, 'laundry', 14, ph], x, -2130, 112, 90);
  }
  // spawn clutter: pallets, sacks, tyres
  P(K, 'pallet', [48, 40], 520, -2400, 0, 12);
  P(K, 'pallet', [48, 40], 530, -2398, 6, 40);
  P(K, 'sacks', [4, false, 3], 560, -2470, 0, 0);
  P(K, 'tyreStack', [3], -600, -2480, 0, 0);
  // palms and agave along the top of the south bank (z 150), seen against the sky
  for (const [x, y, h, v] of [[-560, -2620, 300, 0], [-180, -2640, 340, 2], [260, -2610, 280, 1], [620, -2650, 320, 0], [-1100, -2340, 290, 2], [1000, -2330, 310, 0], [-2000, -2330, 330, 1], [1900, -2330, 300, 2]]) {
    P(K, 'palm', [h, v], x, y, 150, R() * 360);
  }
  for (const [x, y] of [[-360, -2600], [80, -2590], [480, -2600]]) P(K, 'plant', [0], x, y, 150, R() * 360);
  // the old footbridge far to the west (seen down the West Ford)
  const bx = -2250, deck = 210;
  K.box([bx - 60, -2252, deck - 26], [bx + 60, -1948, deck], 'stone_block', { col: false, color: 0.92 });
  for (const s of [-1, 1]) K.box([bx + s * 60 - 6, -2252, deck], [bx + s * 60 + 6, -1948, deck + 30], 'stone_block', { col: false, color: 0.9 });
  K.box([bx - 46, -2135, -32], [bx + 46, -2065, deck - 26], 'stone_block', { col: false, color: 0.88 });
  K.emitter('amb_wind', [0, -2300, 120], 900);
}

// ============================================================================ WEST LANE
function westLane(K) {
  const R = rng(0x77e1);
  const zP = (y) => 48 * Math.min(1, Math.max(0, (y + 1950) / 850));
  // Potters' Row: displays along the west wall, a cart, a sign
  P(K, 'stall', [96, 56, 'ochre', 'pottery'], -1470, -1700, zP(-1700), E);
  P(K, 'stall', [96, 56, 'madder', 'pottery'], -1470, -1520, zP(-1520), E);
  for (let i = 0; i < 9; i++) {
    const y = -1890 + i * 30 + R() * 8, x = -1480 + R() * 16;
    P(K, 'urn', [i % 3], x, y, zP(y), R() * 360);
  }
  for (let i = 0; i < 6; i++) { const y = -1350 + i * 30; P(K, 'urn', [(i + 1) % 3], -1182 - R() * 8, y, zP(y), R() * 360); }
  P(K, 'handCart', [1], -1230, -1580, zP(-1580), 100);
  P(K, 'shopSign', ['poterie', 80], -1500, -1610, zP(-1610) + 128, E);
  P(K, 'crate', [[48, 40, 48], 1], -1200, -1250, zP(-1250), 10);
  // Olive Yard: the olive tree in a round stone planter, benches, potted agave
  const oc = [-1380, -620];
  K.prismSolid(ngon(oc, 62, 12), Z.a, Z.a + 18, 'stone_block', { color: 0.92 });
  K.prismSolid(ngon(oc, 54, 12), Z.a + 18, Z.a + 20, 'sand_floor', { col: false, color: 0.8 });
  P(K, 'oliveTree', [210, 2], oc[0], oc[1], Z.a + 18, 40);
  P(K, 'stoneBench', [64], -1630, -600, Z.a, 90);
  P(K, 'stoneBench', [56], -1160, -760, Z.a, 90);
  for (const [x, y] of [[-1660, -290], [-1560, -290], [-1140, -290], [-1140, -910]]) P(K, 'plant', [0], x, y, Z.a, R() * 360);
  P(K, 'bougainvillea', [150, 190, 1], -1350, -250, Z.a, Sd);
  P(K, 'bougainvillea', [120, 160, 2], -1700, -760, Z.a, E);
  // cover at the gate mouth: stacked crates offset so the choke has an angle, not a wall
  P(K, 'crate', [[56, 56, 56], 0], -1460, -420, Z.a, 8);
  P(K, 'crate', [[40, 40, 40], 3], -1468, -418, Z.a + 56, 30);
  P(K, 'sacks', [3, false, 7], -1210, -460, Z.a, 0);
}

// ============================================================================ OBJECTIVE A
function objectiveA(K) {
  const R = rng(0xa001);
  const z = Z.a;
  // ---- the dry fountain: octagonal basin, glazed tile band, central pillar with a dish
  const fc = [-1390, 250];
  const rimR = 96, rimH = 30;
  const outer = ngon(fc, rimR, 8), inner = ngon(fc, rimR - 12, 8), lip = ngon(fc, rimR + 3, 8), lipIn = ngon(fc, rimR - 14, 8);
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8;
    K.prismSolid([outer[i], outer[j], inner[j], inner[i]], z, z + rimH, 'stone_block', { color: 0.95 });
    K.prismSolid([lip[i], lip[j], lipIn[j], lipIn[i]], z + rimH, z + rimH + 4, 'stone_block', { col: false, color: 1 });
    const a = ngon(fc, rimR + 0.6, 8)[i], b = ngon(fc, rimR + 0.6, 8)[j];
    const mx = (a[0] + b[0]) / 2 - fc[0], my = (a[1] + b[1]) / 2 - fc[1];
    K.poly('zellige', orient([[a[0], a[1], z + 8], [b[0], b[1], z + 8], [b[0], b[1], z + 24], [a[0], a[1], z + 24]], [mx, my, 0]), { col: 1, normal: [mx / 96, my / 96, 0] });
  }
  K.prismSolid(inner, z, z + 3, 'tile_floor', { col: false, color: 0.8 });
  K.prismSolid(ngon(fc, 20, 8), z, z + 70, 'stone_block', { color: 0.95 });
  K.prismSolid(ngon(fc, 44, 8), z + 70, z + 78, 'stone_block', { color: 0.95 });
  K.prismSolid(ngon(fc, 10, 8), z + 78, z + 100, 'stone_block', { col: false, color: 0.95 });
  K.prismSolid(ngon(fc, 5, 8), z + 100, z + 110, 'metal_beam', { col: false, color: 0.6 });
  // ---- the shade tree in a raised round planter (west half of the court)
  const tc = [-1760, 120];
  K.prismSolid(ngon(tc, 70, 14), z, z + 22, 'stone_block', { color: 0.92 });
  K.prismSolid(ngon(tc, 62, 14), z + 22, z + 24, 'sand_floor', { col: false, color: 0.7 });
  P(K, 'shadeTree', [360, 230, 3], tc[0], tc[1], z + 22, 15);
  // ---- court cover: crate stack facing the roof drop, a cart by the gate, benches
  P(K, 'crate', [[64, 60, 64], 4], -1210, 0, z, 5);
  P(K, 'crate', [[48, 44, 48], 4], -1150, 20, z, -10);
  P(K, 'crate', [[48, 44, 48], 5], -1200, 2, z + 60, 18);
  P(K, 'handCart', [1], -1560, -30, z, 160);
  P(K, 'stoneBench', [64], -1650, 330, z, 0);
  P(K, 'stoneBench', [64], -1840, -40, z, 90);
  for (const [x, y] of [[-1880, 570], [-1030, 570], [-1030, -80], [-1880, -80]]) P(K, 'urn', [R() * 3 | 0], x, y, z, R() * 360);
  objectiveMark(K, [-1300, 450], z, 'A', 48);
  // ---- terrace edges: planter walls on the ledges
  lowWall(K, [-1900, 860], [-1570, 860], Z.a2, 20, 14, 'plaster_white');
  lowWall(K, [-1260, 865], [-1260, 1090], Z.a2, 20, 14, 'plaster_white');
  for (const x of [-1860, -1780, -1700, -1580]) P(K, 'plant', [x === -1780 ? 2 : 0], x, 880, Z.a2 + 23, R() * 360);
  lowWall(K, [-1014, 612], [-1240, 612], Z.a1, 18, 14, 'plaster_white');
  for (const x of [-1820, -1750]) P(K, 'urn', [1], x, 640, Z.a1, R() * 360);
  P(K, 'bougainvillea', [200, 230, 4], -1700, 1100, Z.a2, Sd);
  P(K, 'bougainvillea', [160, 200, 5], -1900, 760, Z.a1, E);
  P(K, 'bougainvillea', [140, 220, 6], -1000, 420, z, W);
  // loggia: colonnade along its open sides, a lantern, a rug on the back wall
  for (const x of [-1185, -1065]) column(K, x, 862, Z.a1, Z.a1 + 150, 9, 'stone_block');
  column(K, -1238, 980, Z.a1, Z.a1 + 150, 9, 'stone_block');
  K.box([-1250, 852, Z.a1 + 136], [-1000, 870, Z.a1 + 150], 'wood_planks', { col: false, color: 0.7 });
  K.box([-1250, 852, Z.a1 + 136], [-1232, 1100, Z.a1 + 150], 'wood_planks', { col: false, color: 0.7 });
  P(K, 'lantern', [26], -1125, 975, Z.a1 + 150, 0);
  P(K, 'rug', [64, 100, 0], -1125, 1100, Z.a1 + 136, Sd);
  P(K, 'bench', [64], -1020, 990, Z.a1, 90);
  K.emitter('amb_birds', [-1450, 250, 300], 900);
}

// ============================================================================ ROOFTOPS
function rooftops(K) {
  const z = Z.roof;
  // keep players on the walkable roof: invisible clip above the low south parapet
  clipWall(K, [-1000, -100], [-650, -100], z + 40, z + 420, 12);
  P(K, 'waterTank', [1], -760, 160, z, 0);
  P(K, 'waterTank', [2], -700, 120, z, 0);
  P(K, 'antenna', [130], -820, 180, z, 30);
  P(K, 'satelliteDish', [{ roof: true }], -900, 180, z, 200);
  P(K, 'acUnit', [], -870, -88, z + 2, 0);
  P(K, 'clothLine', [260, 'laundry', 8, 2], -820, 40, z + 78, 90);
  for (const y of [-80, 180]) K.box([-822, y - 2, z], [-818, y + 2, z + 82], 'metal_beam', { col: false, color: 0.5 });
  P(K, 'crate', [[40, 36, 40], 3], -690, -50, z, 12);
  P(K, 'sacks', [2, false, 9], -960, 150, z, 0);
  K.box([-650, 60, z], [-560, 90, z + 110], 'plaster_white', { color: 0.95 });
}

// ============================================================================ MID
function mid(K) {
  const z = Z.mid;
  // Steps landing: plants, a bench, a corner café
  P(K, 'plant', [0], -80, -1570, 64, 0);
  P(K, 'plant', [2], 300, -1410, 64, 0);
  P(K, 'bench', [56], -80, -1460, 64, 90);
  P(K, 'shopSign', ['cafe', 84], 330, -1500, 64 + 122, W);
  P(K, 'awning', [150, 44, { color: 'stripe', stripe: 'shuttergreen' }], 330, -1490, 64 + 112, W);
  P(K, 'stall', [80, 50, 'saffron', 'produce'], 298, -1520, 64, W);
  P(K, 'lantern', [40], 220, -950, Z.mid + 240, 0);
  // the Steps' own walls (decor skips stair walls): windows, a lamp, a downpipe and a meter
  // box on the east wall; a climber, a window, an AC unit and an iron handrail on the west
  {
    const zS = (y) => Math.max(0, Math.min(64, (y + 1850) / 250 * 64));
    const pm = { mat: 'plaster_white' };
    window_(K, pm, [110, -1735], 0, 1, -1, 0, 182, 40, 58, W, 'shuttergreen', null, false);
    window_(K, pm, [110, -1640], 0, 1, -1, 0, 70, 36, 46, W, null, null, true);
    P(K, 'lamp', [], 110, -1790, zS(-1790) + 150, W);
    P(K, 'meterBox', [], 110, -1805, zS(-1805) + 44, W);
    K.box([106, -1611, 30], [110, -1607, 352], 'metal_beam', { col: false, color: 0.62 });
    for (let zz = 80; zz < 340; zz += 90) K.box([105, -1612, zz], [110, -1606, zz + 2], 'metal_beam', { col: false, color: 0.45 });
    K.box([107, -1850, 318], [110, -1600, 319.2], 'metal_beam', { col: false, color: 0.25 });
    window_(K, pm, [-110, -1780], 0, -1, 1, 0, 196, 38, 56, E, 'rust', null, false);
    P(K, 'bougainvillea', [120, 210, 5], -110, -1690, zS(-1690), E);
    P(K, 'acUnit', [], -110, -1625, 250, E);
    // handrail along the west wall: iron posts and a sloped rail, no collision
    for (let y = -1840; y <= -1610; y += 46) K.box([-104, y - 1, zS(y)], [-102, y + 1, zS(y) + 36], 'metal_beam', { col: false, color: 0.35 });
    const zr = (y) => zS(y) + 36;
    K.poly('metal_beam', orient([[-102, -1840, zr(-1840)], [-102, -1610, zr(-1610)], [-102, -1610, zr(-1610) + 2.5], [-102, -1840, zr(-1840) + 2.5]], [1, 0, 0]), { col: 0.35, normal: [1, 0, 0] });
    K.poly('metal_beam', orient([[-104, -1840, zr(-1840) + 2.5], [-102, -1840, zr(-1840) + 2.5], [-102, -1610, zr(-1610) + 2.5], [-104, -1610, zr(-1610) + 2.5]], [0, 0, 1]), { col: 0.4, normal: [0, 0, 1] });
  }
  // Plaza: a well with a timber frame (central cover), stalls, a palm, crate cover
  const wc = [-150, -300];
  K.prismSolid(ngon(wc, 40, 10), z, z + 34, 'stone_block', { color: 0.92 });
  K.prismSolid(ngon(wc, 30, 10), z + 34, z + 35, 'window_frame', { col: false, color: 0.1 });
  for (const s of [-1, 1]) K.box([wc[0] + s * 34 - 3, wc[1] - 3, z + 34], [wc[0] + s * 34 + 3, wc[1] + 3, z + 100], 'wood_planks', { col: false, color: 0.7 });
  K.box([wc[0] - 40, wc[1] - 3, z + 96], [wc[0] + 40, wc[1] + 3, z + 102], 'wood_planks', { col: false, color: 0.7 });
  P(K, 'stall', [96, 56, 'indigo', 'spice'], -418, -500, z, E);
  P(K, 'stall', [96, 56, 'madder', 'cloth'], -418, -360, z, E);
  P(K, 'palm', [300, 1], -360, 170, z, 30);
  P(K, 'crate', [[64, 64, 64], 1], 120, -620, z, 15);
  P(K, 'crate', [[48, 48, 48], 0], 70, -650, z, -5);
  P(K, 'sacks', [4, true, 11], -300, -770, z, 0);
  P(K, 'handCart', [1], 120, 110, z, 200);
  P(K, 'tarpCrate', [[64, 56, 64], 'olive', 4], -40, 40, z, 30);
  P(K, 'bougainvillea', [130, 200, 7], -450, -650, z, E);
  P(K, 'shopSign', ['boulangerie', 96], 120, 250, z + 150, Sd);
  // Tower Ledge: a chest-high parapet along its plaza face (crouch = hidden, stand = peek)
  lowWall(K, [307, -270], [307, 45], Z.ledge, 38, 14, 'stone_block');
  P(K, 'crate', [[40, 40, 40], 2], 420, -60, Z.ledge, 0);
  // ---- the watchtower: landmark seen from all over the town (east of the ledge)
  const tx0 = 470, tx1 = 640, ty0 = -330, ty1 = -160, zt = 1060;
  K.box([tx0, ty0, z], [tx1, ty1, zt], 'stone_block', { color: 0.95 });
  K.box([tx0 - 8, ty0 - 8, zt], [tx1 + 8, ty1 + 8, zt + 12], 'stone_block', { col: false, color: 0.92 });
  for (const [x, y] of [[tx0 - 6, ty0 - 6], [tx1 - 18, ty0 - 6], [tx1 - 18, ty1 - 18], [tx0 - 6, ty1 - 18]]) K.box([x, y, zt + 12], [x + 24, y + 24, zt + 120], 'stone_block', { col: false, color: 0.95 });
  K.box([tx0 - 14, ty0 - 14, zt + 120], [tx1 + 14, ty1 + 14, zt + 138], 'stone_block', { col: false, color: 0.92 });
  for (let i = 0; i < 6; i++) {
    const x = tx0 - 14 + i * (tx1 - tx0 + 28) / 5;
    K.box([x - 7, ty0 - 14, zt + 138], [x + 7, ty0 - 4, zt + 158], 'stone_block', { col: false });
    K.box([x - 7, ty1 + 4, zt + 138], [x + 7, ty1 + 14, zt + 158], 'stone_block', { col: false });
  }
  for (let i = 1; i < 5; i++) {
    const y = ty0 - 14 + i * (ty1 - ty0 + 28) / 5;
    K.box([tx0 - 14, y - 7, zt + 138], [tx0 - 4, y + 7, zt + 158], 'stone_block', { col: false });
    K.box([tx1 + 4, y - 7, zt + 138], [tx1 + 14, y + 7, zt + 158], 'stone_block', { col: false });
  }
  for (let zz = z + 400; zz < zt - 60; zz += 150) {
    K.poly('window_frame#glass', orient([[tx0 - 0.5, -240, zz], [tx0 - 0.5, -256, zz], [tx0 - 0.5, -256, zz + 54], [tx0 - 0.5, -240, zz + 54]], [-1, 0, 0]), { col: 0.9, normal: [-1, 0, 0] });
    K.poly('window_frame#glass', orient([[548, ty0 - 0.5, zz], [564, ty0 - 0.5, zz], [564, ty0 - 0.5, zz + 54], [548, ty0 - 0.5, zz + 54]], [0, -1, 0]), { col: 0.9, normal: [0, -1, 0] });
    K.box([tx0 - 4, ty0 - 4, zz - 30], [tx1 + 4, ty1 + 4, zz - 24], 'stone_block', { col: false, color: 0.9 });
  }
  P(K, 'antenna', [160], (tx0 + tx1) / 2, (ty0 + ty1) / 2, zt + 138, 0);
  K.emitter('amb_wind', [550, -250, zt], 1400);
}

// ============================================================================ OBJECTIVE B: the souk
function souk(K) {
  const z = Z.b, zc = Z.b + 248;
  for (const x of [1420, 1680]) for (const y of [60, 240]) column(K, x, y, z, zc, 14, 'stone_block');
  for (const x of [1420, 1680]) {
    K.box([x - 16, -200, z], [x + 16, -186, zc], 'stone_block', { color: 0.9 });
    K.box([x - 16, 486, z], [x + 16, 500, zc], 'stone_block', { color: 0.9 });
  }
  // stalls against the walls (customers face the hall)
  const cols = ['madder', 'indigo', 'saffron', 'mint', 'rose', 'shuttergreen'];
  let k = 0;
  const st = (x, y, yaw, goods, w = 96) => P(K, 'stall', [w, 56, cols[k++ % cols.length], goods], x, y, z, yaw);
  st(1180, -110, E, 'spice'); st(1180, 330, E, 'cloth'); st(1180, 440, E, 'pottery', 80);
  st(1920, -110, W, 'produce'); st(1920, 40, W, 'spice'); st(1920, 200, W, 'cloth'); st(1920, 380, W, 'pottery');
  st(1250, 470, Sd, 'spice'); st(1350, 470, Sd, 'produce', 90); st(1760, 470, Sd, 'cloth'); st(1865, 470, Sd, 'spice', 90);
  st(1260, -170, N, 'pottery'); st(1370, -170, N, 'cloth', 90); st(1820, -170, N, 'spice');
  // island cover in the hall: sack piles and crates by the columns, a floor rug under the light well
  P(K, 'sacks', [5, true, 21], 1470, 10, z, 0);
  P(K, 'sacks', [4, false, 22], 1640, 290, z, 0);
  P(K, 'crate', [[56, 52, 56], 1], 1360, 150, z, 10);
  P(K, 'crate', [[48, 44, 48], 2], 1745, 150, z, -12);
  P(K, 'crate', [[40, 36, 40], 3], 1740, 150, z + 44, 20);
  P(K, 'basket', [12, 10, 'olive'], 1500, 262, z, 0);
  P(K, 'basket', [10, 9, 'lemon'], 1526, 250, z, 0);
  P(K, 'basket', [14, 8, 'bread'], 1610, 40, z, 0);
  P(K, 'rug', [80, 120, 1, 'floor'], 1550, 150, z, 15);
  // goods spilled onto the floor in front of a few stalls
  P(K, 'spill', ['spice', 1], 1225, -110, z, 0);
  P(K, 'spill', ['produce', 2], 1875, -110, z, 180);
  P(K, 'spill', ['grain', 3], 1350, 430, z, 270);
  P(K, 'spill', ['spice', 4], 1820, -125, z, 90);
  for (const [x, y, yaw, p] of [[1150, 120, E, 2], [1950, 300, W, 3], [1300, 500, Sd, 0], [1800, 500, Sd, 1], [1300, -200, N, 3]]) P(K, 'rug', [60, 100, p], x, y, z + 240, yaw);
  P(K, 'rug', [56, 120, 2, 'rail'], 1550, 240, z + 150, 0);
  K.box([1420 + 14, 238, z + 148], [1680 - 14, 242, z + 152], 'wood_planks', { col: false, color: 0.6 });
  // lanterns: the souk's only artificial light (the renderer pools these as point lights)
  for (const [x, y] of [[1300, 150], [1550, 20], [1550, 300], [1800, 150], [1450, 420], [1650, -100]]) P(K, 'lantern', [44], x, y, zc, 0);
  P(K, 'shopSign', ['tissus', 96], 1600, -240, z + 160, Sd);
  P(K, 'shopSign', ['epices', 96], 1550, 540, z + 160, N);
  objectiveMark(K, [1550, 380], z, 'B', 44);
  K.emitter('amb_market', [1550, 150, z + 100], 800);
}

// ============================================================================ DYE WORKS (connector)
function dyeWorks(K) {
  const R = rng(0xd7e5);
  const z = Z.b;
  for (const [x, ph] of [[560, 1], [700, 2], [820, 3]]) P(K, 'clothLine', [180, 'dye', 10, ph], x, -710, Z.mid + 190, 90);
  P(K, 'shopSign', ['teinturerie', 90], 650, -620, Z.mid + 140, Sd);
  P(K, 'stall', [80, 50, 'indigo', 'cloth'], 760, -646, Z.mid, Sd);
  // Dye Alley: vats along the west wall, cloth drying overhead, the broken water main + puddles
  for (const [y, c] of [[-720, 'indigo'], [-640, 'madder'], [-150, 'saffron'], [-70, 'indigo']]) P(K, 'dyeVat', [c], 988, y, z, 0);
  for (const y of [-560, -380, -200, 0, 140]) P(K, 'clothLine', [150, 'dye', 8, Math.abs(y)], 1030, y, z + 175 + R() * 20, 0);
  // pipe (Three-space endpoints: x, height, -y), cracked open at y ≈ -330
  P(K, 'pipe', [[1094, z + 92, 700], [1094, z + 92, 336]], 0, 0, 0, 0);
  P(K, 'pipe', [[1094, z + 92, 318], [1094, z + 92, -150]], 0, 0, 0, 0);
  P(K, 'pipe', [[1094, z + 92, 336], [1090, z + 84, 330]], 0, 0, 0, 0);
  for (const y of [-650, -480, -120, 60]) K.box([1093, y - 3, z + 86], [1100, y + 3, z + 98], 'metal_beam', { col: false, color: 0.5 });
  const WET = 'wet_stone';
  K.puddles = K.puddles || [];
  for (const [c, r, sd] of [[[1060, -330], 34, 3], [[1010, -400], 26, 4], [[1040, -250], 22, 5], [[1000, -520], 18, 6], [[1050, -110], 16, 7]]) {
    puddle(K, WET, c, z, r, sd);
    K.puddles.push({ pos: [c[0], c[1], z], radius: r * 1.15 });
  }
  K.poly('wet_stone', orient([[1099.4, -345, z], [1099.4, -315, z], [1099.4, -318, z + 88], [1099.4, -340, z + 88]], [-1, 0, 0]), { col: 1, normal: [-1, 0, 0] });
  P(K, 'jerrycan', [1], 1070, -760, z, 30);
  P(K, 'barrel', [3], 1075, 170, z, 0);
  // the dyer's teal roller shutter, with the climber growing up beside it
  P(K, 'shopShutter', [104, 100, 0, 'teal'], 1100, -655, z, W);
  P(K, 'bougainvillea', [90, 170, 9], 1100, -552, z, W);
  K.emitter('amb_drip', [1080, -330, z + 40], 500);
}

// ============================================================================ EAST LANE
function eastLane(K) {
  const R = rng(0xea57);
  const zA = (y) => 48 * Math.min(1, Math.max(0, (y + 1950) / 700));
  // the Awnings: striped canopies on both walls and shade cloths across the street
  const awn = ['madder', 'indigo', 'saffron', 'shuttergreen', 'rose', 'mint'];
  for (let i = 0; i < 6; i++) {
    const y = -1890 + i * 110;
    P(K, 'awning', [96, 46, { color: 'stripe', stripe: awn[i % 6] }], 1100, y, zA(y) + 128, E);
    P(K, 'awning', [96, 46, { color: 'stripe', stripe: awn[(i + 3) % 6] }], 1400, y + 50, zA(y + 50) + 128, W);
  }
  const canv = ['cloth_awning#red#shade', 'canvas_stripe#shade', 'cloth_awning#blue#shade', 'cloth_awning#ochre#shade'];
  for (let i = 0; i < 7; i++) {
    const y0 = -1920 + i * 100, y1 = y0 + 58;
    canopy(K, 1100, 1400, y0, y1, zA(y0) + 232 + (i % 2) * 14, canv[i % 4], 16);
  }
  for (const [y, g] of [[-1800, 'spice'], [-1560, 'cloth']]) P(K, 'stall', [90, 50, awn[R() * 6 | 0], g], 1128, y, zA(y), E);
  P(K, 'stall', [90, 50, 'saffron', 'produce'], 1372, -1680, zA(-1680), W);
  P(K, 'shopSign', ['epices', 80], 1100, -1720, zA(-1720) + 180, E);
  P(K, 'shopSign', ['quincaillerie', 90], 1400, -1440, zA(-1440) + 180, W);
  P(K, 'sacks', [3, true, 31], 1370, -1380, zA(-1380), 0);
  // Spice Corner
  P(K, 'sacks', [5, true, 32], 1180, -1180, 48, 0);
  P(K, 'sacks', [4, true, 33], 1300, -1010, 48, 0);
  P(K, 'stall', [96, 56, 'madder', 'spice'], 1720, -1150, 48, W);
  P(K, 'handCart', [1], 1560, -1190, 48, 170);
  P(K, 'palm', [290, 0], 1700, -990, 48, 0);
  P(K, 'shopSign', ['coiffeur', 80], 1440, -1250, 48 + 140, N);
  for (const [x, y] of [[1240, -1230], [1265, -1215], [1620, -980]]) P(K, 'basket', [11, 10, R() < 0.5 ? 'lemon' : 'olive'], x, y, 48, 0);
  // Souk Porch: crates against the walls (cover for the push), a lantern at the door
  const zp = (y) => 48 + 16 * Math.min(1, Math.max(0, (y + 950) / 710));
  P(K, 'crate', [[56, 56, 56], 4], 1490, -700, zp(-700), 6);
  P(K, 'crate', [[48, 44, 48], 5], 1710, -520, zp(-520), -8);
  P(K, 'crate', [[40, 40, 40], 3], 1712, -522, zp(-520) + 48, 22);
  P(K, 'tarpCrate', [[60, 50, 60], 'bluegrey', 4], 1495, -380, zp(-380), 0);
  P(K, 'bougainvillea', [140, 200, 11], 1750, -800, zp(-800), W);
}

// ============================================================================ CITADEL (Warden spawn)
function citadel(K) {
  const z = Z.cit, top = 720;
  // ---- curtain walls: deep crenellations on a corbelled machicolation course, buttresses
  const run = (a, b, inward, gaps = []) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
    const [nx, ny] = inward;
    const P2 = (s, o) => [a[0] + ux * s + nx * o, a[1] + uy * s + ny * o];
    // projecting course just under the wall top + corbels below it
    K.slab(P2(0, 7), P2(len, 7), top - 40, top - 24, 14, 'stone_block', { col: false, color: 0.9 });
    for (let s = 20; s < len - 10; s += 44) { const p = P2(s, 6); K.box([p[0] - 5, p[1] - 5, top - 70], [p[0] + 5, p[1] + 5, top - 40], 'stone_block', { col: false, color: 0.85 }); }
    // buttresses: stepped piers every ~180u
    for (let s = 90; s < len - 60; s += 180) {
      const p = P2(s, 0);
      if (gaps.some(([g0, g1]) => s > g0 - 40 && s < g1 + 40)) continue;
      const q1 = [p[0] - ux * 22, p[1] - uy * 22], q2 = [p[0] + ux * 22, p[1] + uy * 22];
      K.slab(q1, q2, z, z + 150, 34, 'stone_block', { color: 0.9, side: nx * -uy + ny * ux > 0 ? 'right' : 'left' });
      K.slab([p[0] - ux * 16, p[1] - uy * 16], [p[0] + ux * 16, p[1] + uy * 16], z + 150, z + 300, 18, 'stone_block', { col: false, color: 0.88, side: nx * -uy + ny * ux > 0 ? 'right' : 'left' });
    }
  };
  run([-550, 1650], [550, 1650], [0, -1]);
  run([-550, 1100], [-550, 1650], [1, 0], [[150, 400]]);
  run([550, 1650], [550, 1100], [-1, 0], [[300, 500]]);
  // ---- Warden banners on the keep wall and over the south gate
  // each hangs centred in its bay between two buttress piers (piers at x = -280/-100 and 80/260)
  for (const x of [-190, 170]) P(K, 'banner', [80, 230, 'wardens', 'indigo'], x, 1650, z + 400, Sd);
  // keep facade dressing off the banners (decor reads K.noDecor: [x, y, halfWidth]; blockers only)
  K.noDecor = (K.noDecor || []).concat([[-190, 1650, 70], [170, 1650, 70], [-420, 1100, 60], [10, 1100, 60]]);
  // the facade plan's own reservations, frozen where the banners first hung so the keep's
  // window layout does not reshuffle when a banner moves
  K.planReserve = (K.planReserve || []).concat([[-250, 1650, 70], [250, 1650, 70], [-420, 1100, 60], [10, 1100, 60]]);
  P(K, 'banner', [70, 170, 'wardens', 'madder'], -420, 1100, z + 330, N);
  P(K, 'banner', [70, 170, 'wardens', 'indigo'], 10, 1100, z + 330, N);
  // ---- the well: octagonal kerb, timber frame, rope and bucket
  const wc = [-200, 1600];
  K.prismSolid(ngon(wc, 34, 10), z, z + 32, 'stone_block', { color: 0.92 });
  K.prismSolid(ngon(wc, 26, 10), z + 32, z + 33, 'window_frame', { col: false, color: 0.1 });
  for (const s of [-1, 1]) K.box([wc[0] + s * 30 - 3, wc[1] - 3, z + 32], [wc[0] + s * 30 + 3, wc[1] + 3, z + 104], 'cedar', { col: false, color: 0.7 });
  K.box([wc[0] - 36, wc[1] - 3, z + 98], [wc[0] + 36, wc[1] + 3, z + 104], 'cedar', { col: false, color: 0.7 });
  P(K, 'hangingRope', [36], wc[0], wc[1] - 3, z + 98, 0);
  P(K, 'jerrycan', [0], -160, 1585, z, 20);
  // ---- supplies along the walls
  P(K, 'crate', [[64, 64, 64], 2], 430, 1590, z, 0);
  P(K, 'crate', [[48, 48, 48], 2], 370, 1600, z, 15);
  P(K, 'crate', [[40, 40, 40], 4], 432, 1592, z + 64, 8);
  P(K, 'metalCrate', [[80, 56, 56], 1], -430, 1600, z, 0);
  P(K, 'barrel', [0], -500, 1560, z, 0);
  P(K, 'barrel', [1], -470, 1595, z, 0);
  P(K, 'sacks', [4, false, 51], 480, 1600, z, 0);
  P(K, 'bench', [64], -470, 1180, z, 90);
  P(K, 'urn', [1], -510, 1450, z, 0);
  P(K, 'plant', [2], 500, 1450, z, 0);
  // ---- Rampart / Tank Lane / Caravan Yard
  P(K, 'crate', [[48, 48, 48], 3], -1460, 1460, z, 5);
  P(K, 'palm', [260, 2], -1000, 1470, z, 0);
  P(K, 'waterTank', [0], 920, 1030, 600, 20);
  P(K, 'stall', [90, 50, 'rose', 'produce'], 1000, 1322, z, Sd);
  P(K, 'shopSign', ['boulangerie', 96], 800, 1350, z + 130, Sd);
  P(K, 'bougainvillea', [140, 220, 12], 1100, 1150, z, N);
  P(K, 'palm', [320, 2], 1720, 740, Z.b, 0);
  K.box([1330, 600, Z.b], [1450, 630, Z.b + 26], 'stone_block', { color: 0.9 });
  P(K, 'handCart', [1], 1700, 600, Z.b, 250);
  P(K, 'sacks', [4, false, 41], 1360, 760, Z.b, 0);
  P(K, 'bougainvillea', [160, 200, 13], 1800, 650, Z.b, W);
}

// ============================================================================ PAVING VARIETY
function paving(K) {
  // Stone variants and worn lanes are now blended into the floor material through the paint
  // channels (qasr/paint.js: R reveals a second stone in feathered noise patches, lanes sweep
  // the joints clean), instead of separate hard-edged overlay geometry.
}
