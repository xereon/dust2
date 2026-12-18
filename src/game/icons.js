// SIROCCO icon set: original SVG silhouettes for the fictional weapons, gear and HUD glyphs.
// Weapons face right (muzzle on the right) on a 64-unit-high canvas; width varies per gun
// so every icon can be rendered at a fixed height (kill feed, buy menu, inventory).
//
// Shapes: poly(...xy) filled body, hole(...xy) cut-out, circ/chole circles, line(w, ...xy)
// stroked polyline, rr(x,y,w,h,r) rounded rect, raw(d) path. Bodies are normalised to one
// winding and holes to the other, so one nonzero-filled <path> unions bodies minus holes.

const poly = (...p) => ({ t: 'p', p });
const hole = (...p) => ({ t: 'h', p });
const circ = (x, y, r) => ({ t: 'c', x, y, r });
const chole = (x, y, r) => ({ t: 'ch', x, y, r });
const line = (w, ...p) => ({ t: 'l', w, p });
const raw = (d) => ({ t: 'r', d });
const rect = (x, y, w, h) => poly(x, y, x + w, y, x + w, y + h, x, y + h);
const rhole = (x, y, w, h) => hole(x, y, x + w, y, x + w, y + h, x, y + h);
const rr = (x, y, w, h, r) => ({ t: 'rr', x, y, w, h, r });
const group = (opacity, shapes, dx = 0, dy = 0) => ({ t: 'g', o: opacity, s: shapes, dx, dy });

// ---- SIROCCO weapon silhouettes ------------------------------------------------------------
// One design language for every fictional gun: hard 45° chamfers instead of rounded corners,
// a single machined "cut line" through each receiver, and a per-maker detail motif:
//   Kestrel (Warden issue)  slanted parallelogram vents, skeleton stocks, flat-top rails
//   Atlas   (Raider workshop) round drill holes, slab stocks with a slot, curved magazines
//   Ferro   (shotguns, fine pistols) long swept lines, tube magazines, scalloped grips
//   Ondra   (precision steel) square ports, thumbhole stocks, boxy magazines
// Specs are assembled left (butt) to right (muzzle); y runs 0..64 with the bore near y 23.
const I = {};

/** Polygon rectangle with 45° chamfers; c = [tl, tr, br, bl] chamfer sizes. */
const chamf = (x, y, w, h, c = [3, 3, 3, 3]) => {
  const [a, b, d, e] = typeof c === 'number' ? [c, c, c, c] : c;
  return poly(x + a, y, x + w - b, y, x + w, y + b, x + w, y + h - d, x + w - d, y + h, x + e, y + h, x, y + h - e, x, y + a);
};
const vents = (maker, x0, x1, y, h) => {
  const out = [];
  const n = Math.max(1, Math.floor((x1 - x0) / (maker === 'Atlas' ? 11 : 12)));
  const step = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const cx = x0 + step * (i + 0.5);
    if (maker === 'Atlas') out.push(chole(cx, y + h / 2, Math.min(2.4, h / 2.2)));
    else if (maker === 'Ondra') out.push(rhole(cx - 2.2, y, 4.4, h));
    else out.push(hole(cx - 3, y + h, cx + 1, y, cx + 4, y, cx, y + h)); // Kestrel / Ferro: slanted slot
  }
  return out;
};
const trigger = (x, y, w = 15) => line(3, x, y, x + 1, y + 8, x + w - 2, y + 8, x + w, y + 1);
const rakedGrip = (x, y, w = 13, h = 22, rake = 6) => poly(x, y, x + w, y, x + w - rake, y + h, x - rake + 2, y + h, x - rake, y + h - 3);

function stock(t, x, len, maker) {
  const e = x + len;
  switch (t) {
    case 'skeleton': return [poly(x, 17, e, 17, e, 30, x + 10, 44, x, 44), hole(x + 7, 22, e - 5, 22, e - 5, 26, x + 9, 37, x + 7, 37)];
    case 'slab': return [poly(x, 20, x + 6, 18, e, 17, e, 33, x + 8, 45, x, 46), rhole(x + 9, 25, len - 22, 4)];
    case 'thumb': return [poly(x, 15, e, 16, e, 33, e - 12, 33, e - 18, 46, x, 47), hole(x + len * 0.45, 26, e - 8, 25, e - 13, 33, x + len * 0.45 + 2, 36)];
    case 'wood': return [poly(x, 22, x + 4, 19, e, 17, e, 33, x + 14, 44, x + 2, 46, x, 44)];
    case 'fold': return [rect(x + len - 24, 18, 24, 4), rect(x + len - 26, 18, 4, 18), rect(x + len - 26, 32, 12, 4)];
    case 'stub': return [chamf(x, 18, len, 14, [2, 0, 0, 4])];
    default: return [];
  }
}
function mag(t, x, y) {
  switch (t) {
    case 'curved': return [poly(x, y, x + 15, y, x + 20, y + 12, x + 26, y + 25, x + 13, y + 30, x + 7, y + 15)];
    case 'straight': return [poly(x, y, x + 14, y, x + 16, y + 25, x + 3, y + 26)];
    case 'short': return [poly(x, y, x + 12, y, x + 12, y + 18, x + 1, y + 18)];
    case 'box': return [chamf(x, y, 34, 24, [0, 0, 4, 4]), rhole(x + 5, y + 6, 24, 3)];
    case 'drum': return [circ(x + 12, y + 13, 13), chole(x + 12, y + 13, 4)];
    case 'pan': return [chamf(x, y - 26, 40, 9, 3)];
    default: return [];
  }
}
function muzzle(t, x) {
  switch (t) {
    case 'brake': return [chamf(x, 18.5, 13, 10, 2), rhole(x + 4, 20.5, 2, 6)];
    case 'flash': return [chamf(x, 20, 9, 7, 1.5)];
    case 'can': return [chamf(x, 16, 44, 15, 4)];
    case 'shot': return [chamf(x, 19, 6, 8, 1.5)];
    default: return [];
  }
}
function optic(t, x, w) {
  switch (t) {
    case 'scope': return [chamf(x, 4, 14, 11, [3, 0, 0, 3]), rect(x + 13, 6.5, w - 30, 6), chamf(x + w - 18, 2, 18, 13, [0, 4, 4, 0]), rect(x + 16, 12, 5, 4), rect(x + w - 24, 12, 5, 4)];
    case 'dot': return [chamf(x, 5, 20, 10, [3, 3, 0, 0]), rhole(x + 6, 7, 8, 4)];
    case 'prism': return [poly(x, 15, x + 4, 5, x + 26, 5, x + 30, 15)];
    case 'rail': return [rect(x, 12, w, 4), ...Array.from({ length: Math.floor(w / 8) }, (_, i) => rhole(x + 3 + i * 8, 12, 3, 1.6))];
    default: return [];
  }
}

/** Long gun from a spec. Returns { w, s }. */
function longGun(o) {
  const m = o.maker;
  const S = [];
  let x = 3;
  const st = o.stock || 'skeleton', sl = o.stockLen ?? 52;
  if (o.bullpup) {
    // bullpup: receiver starts at the butt, grip forward, mag behind the grip
    const rl = o.rec;
    S.push(chamf(x, 16, rl, 22, [4, 0, 0, 8]), rhole(x + 6, 21, rl * 0.32, 2.4));
    S.push(...mag(o.mag || 'straight', x + rl * 0.3, 37));
    S.push(rakedGrip(x + rl * 0.62, 37, 13, 20, 5), trigger(x + rl * 0.62 + 12, 37, 13));
    x += rl;
  } else {
    S.push(...stock(st, x, sl, m));
    x += sl;
    const rl = o.rec;
    S.push(chamf(x, 15, rl, 18, [2, 2, 0, 0]));
    S.push(rhole(x + 6, 23, rl - 30, 1.6)); // the machined cut line
    S.push(rakedGrip(x + 10, 33, 13, 22, 6), trigger(x + 23, 33, 15));
    S.push(...mag(o.mag || 'straight', x + rl - 30, 33));
    x += rl;
  }
  const hl = o.hg ?? 52;
  if (o.hgStyle === 'tube') {
    S.push(rect(x, 17, hl, 6), rect(x, 25, hl - 8, 6), chamf(x + 6, 23, hl * 0.45, 12, 3));
  } else if (hl > 0) {
    S.push(chamf(x, 16, hl, 16, [0, 3, 4, 0]), ...vents(m, x + 5, x + hl - 6, 21, 5));
  }
  const top = o.optic ? x - (o.opticBack ?? 60) : 0;
  x += hl;
  if (o.bipod) S.push(line(3, x - 10, 31, x - 16, 47), line(3, x - 6, 31, x, 47));
  const bl = o.bar ?? 30;
  S.push(rect(x - 1, 21, bl + 1, 5));
  if (o.frontPost) S.push(poly(x + bl - 10, 21, x + bl - 9, 12, x + bl - 4, 12, x + bl - 3, 21));
  x += bl;
  S.push(...muzzle(o.muz, x));
  x += o.muz === 'can' ? 44 : o.muz === 'brake' ? 13 : o.muz === 'flash' ? 9 : o.muz === 'shot' ? 6 : 0;
  if (o.optic) S.push(...optic(o.optic, top, o.opticLen ?? 62));
  if (o.rearPost) S.push(poly(top + 4, 15, top + 6, 9, top + 12, 9, top + 14, 15));
  if (o.carry) S.push(line(4, o.carry[0], 15, o.carry[0] + 4, 6, o.carry[1] - 4, 6, o.carry[1], 15));
  if (o.pump) S.push(chamf(o.pump[0], 26, o.pump[1], 12, 3), ...vents(m, o.pump[0] + 4, o.pump[0] + o.pump[1] - 4, 29.5, 5));
  return { w: Math.ceil(x + 3), s: S };
}

/** Handgun from a spec. */
function handgun(o) {
  const m = o.maker, L = o.len ?? 92, S = [];
  const top = o.round
    ? raw(`M6 ${13} L${L - 12} 11 C${L - 4} 11 ${L} 14 ${L} 18 L${L} 26 L6 26 L4 22 L4 16 Z`)
    : chamf(4, 11, L, 15, [3, 6, 0, 2]);
  S.push(top);
  // slide serrations: maker motif
  for (let i = 0; i < 3; i++) {
    const x = 11 + i * 6;
    if (m === 'Atlas') S.push(chole(x + 1.5, 18.5, 1.8));
    else if (m === 'Ondra') S.push(rhole(x, 15, 3, 7));
    else S.push(hole(x - 1, 22, x + 2, 15, x + 4.5, 15, x + 1.5, 22));
  }
  S.push(rhole(30, 20, L - 44, 1.4));
  S.push(poly(8, 26, 36, 26, 34, 33, 31, 60, 29, 62, 7, 62, 4, 58, 9, 34)); // grip
  if (m === 'Ferro') for (let i = 0; i < 3; i++) S.push(chole(19 - i * 0.8, 38 + i * 8, 2));
  S.push(poly(34, 26, L - 4, 26, L - 4, 31, 48, 32), trigger(38, 31, 17));
  if (o.can) S.push(chamf(L + 3, 12.5, o.can, 12, 3));
  if (o.cyl) S.push(chamf(40, 8, 30, 8, 3)); // top rib
  if (o.ext) S.push(poly(16, 62, 30, 62, 30, 66, 15, 66));
  return { w: Math.ceil(L + 8 + (o.can || 0)), s: S };
}

// ---- rifles ----------------------------------------------------------------------------------
I.ak47 = longGun({ maker: 'Atlas', stock: 'wood', stockLen: 58, rec: 76, mag: 'curved', hg: 50, bar: 34, muz: 'brake', frontPost: true, rearPost: false });
I.galil = longGun({ maker: 'Atlas', stock: 'slab', stockLen: 54, rec: 72, mag: 'curved', hg: 46, bar: 30, muz: 'flash', carry: [150, 176] });
I.sg553 = longGun({ maker: 'Atlas', stock: 'slab', stockLen: 52, rec: 74, mag: 'curved', hg: 44, bar: 28, muz: 'brake', optic: 'dot', opticBack: 70, opticLen: 20 });
I.m4a4 = longGun({ maker: 'Kestrel', stock: 'skeleton', stockLen: 50, rec: 72, mag: 'straight', hg: 54, bar: 32, muz: 'flash', optic: 'rail', opticBack: 120, opticLen: 116, frontPost: true });
I.m4a1s = longGun({ maker: 'Kestrel', stock: 'skeleton', stockLen: 50, rec: 72, mag: 'straight', hg: 50, bar: 10, muz: 'can', optic: 'rail', opticBack: 120, opticLen: 112 });
I.famas = longGun({ maker: 'Kestrel', bullpup: true, rec: 96, mag: 'straight', hg: 46, bar: 30, muz: 'flash', carry: [40, 120] });
I.aug = longGun({ maker: 'Kestrel', bullpup: true, rec: 92, mag: 'straight', hg: 44, bar: 32, muz: 'flash', optic: 'dot', opticBack: 52, opticLen: 20 });
// ---- precision ------------------------------------------------------------------------------
I.ssg08 = longGun({ maker: 'Ferro', stock: 'wood', stockLen: 62, rec: 64, mag: 'short', hg: 34, bar: 74, muz: 'shot', optic: 'scope', opticBack: 92, opticLen: 76 });
I.awp = longGun({ maker: 'Ondra', stock: 'thumb', stockLen: 66, rec: 70, mag: 'short', hg: 44, bar: 72, muz: 'brake', optic: 'scope', opticBack: 108, opticLen: 86, bipod: true });
I.g3sg1 = longGun({ maker: 'Atlas', stock: 'slab', stockLen: 58, rec: 80, mag: 'straight', hg: 50, bar: 34, muz: 'flash', optic: 'scope', opticBack: 120, opticLen: 70 });
I.scar20 = longGun({ maker: 'Kestrel', stock: 'skeleton', stockLen: 56, rec: 80, mag: 'straight', hg: 56, bar: 30, muz: 'brake', optic: 'scope', opticBack: 124, opticLen: 72 });
// ---- SMGs -----------------------------------------------------------------------------------
I.mp9 = longGun({ maker: 'Kestrel', stock: 'fold', stockLen: 34, rec: 58, mag: 'straight', hg: 22, bar: 14, muz: 'flash', optic: 'rail', opticBack: 78, opticLen: 70 });
I.mac10 = longGun({ maker: 'Atlas', stock: 'fold', stockLen: 30, rec: 62, mag: 'short', hg: 0, bar: 16, muz: 'brake' });
I.mp5sd = longGun({ maker: 'Ondra', stock: 'stub', stockLen: 36, rec: 60, mag: 'curved', hg: 0, bar: 4, muz: 'can' });
I.mp7 = longGun({ maker: 'Kestrel', stock: 'fold', stockLen: 30, rec: 56, mag: 'short', hg: 26, bar: 14, muz: 'flash', optic: 'dot', opticBack: 60, opticLen: 20 });
I.ump45 = longGun({ maker: 'Ondra', stock: 'skeleton', stockLen: 44, rec: 60, mag: 'straight', hg: 34, bar: 16, muz: 'flash' });
I.p90 = longGun({ maker: 'Kestrel', bullpup: true, rec: 84, mag: 'pan', hg: 26, bar: 12, muz: 'flash' });
// ---- heavy ----------------------------------------------------------------------------------
I.nova = longGun({ maker: 'Ferro', stock: 'wood', stockLen: 58, rec: 54, mag: 'none', hg: 92, hgStyle: 'tube', bar: 16, muz: 'shot', pump: [118, 46] });
I.xm1014 = longGun({ maker: 'Ferro', stock: 'skeleton', stockLen: 50, rec: 60, mag: 'none', hg: 92, hgStyle: 'tube', bar: 14, muz: 'shot' });
I.mag7 = longGun({ maker: 'Ferro', stock: 'stub', stockLen: 30, rec: 54, mag: 'short', hg: 40, bar: 14, muz: 'shot', pump: [90, 40] });
I.negev = longGun({ maker: 'Atlas', stock: 'slab', stockLen: 52, rec: 82, mag: 'box', hg: 52, bar: 34, muz: 'brake', bipod: true, carry: [170, 194] });
I.m249 = longGun({ maker: 'Ondra', stock: 'thumb', stockLen: 54, rec: 84, mag: 'drum', hg: 50, bar: 36, muz: 'flash', bipod: true, optic: 'rail', opticBack: 134, opticLen: 80 });

// ---- pistols --------------------------------------------------------------------------------
I.glock = handgun({ maker: 'Atlas', len: 90, ext: true });
I.usp = handgun({ maker: 'Kestrel', len: 86, can: 46 });
I.hkp2000 = handgun({ maker: 'Kestrel', len: 88 });
I.p250 = handgun({ maker: 'Ondra', len: 88 });
I.cz75 = handgun({ maker: 'Ondra', len: 92, ext: true });
I.fiveseven = handgun({ maker: 'Kestrel', len: 96 });
I.deagle = handgun({ maker: 'Ferro', len: 112, round: true, cyl: true });
I.tec9 = { w: 136, s: [
  chamf(20, 11, 92, 15, [2, 5, 0, 0]), rhole(28, 15, 3, 7), rhole(34, 15, 3, 7), rhole(40, 15, 3, 7), chole(70, 18.5, 2), chole(80, 18.5, 2),
  poly(20, 26, 40, 26, 36, 56, 18, 56, 16, 50), trigger(40, 26, 17),
  poly(62, 26, 78, 26, 82, 64, 68, 64), chamf(112, 13, 20, 11, 2),
] };
const pair = handgun({ maker: 'Ferro', len: 90, round: true });
I.dualberettas = { w: pair.w + 30, s: [group(0.5, pair.s, 0, -7), group(1, pair.s, 30, 4)] };
I.taser = { w: 104, s: [
  chamf(5, 12, 86, 16, [6, 2, 0, 6]), chamf(90, 10, 10, 20, [0, 3, 3, 0]), rhole(93, 14, 4, 3), rhole(93, 23, 4, 3),
  rhole(22, 18, 40, 2), poly(12, 28, 34, 28, 30, 60, 10, 60, 8, 56), trigger(36, 28, 15),
] };
I.zeus = I.taser;

I.knife = { w: 150, s: [
  chamf(3, 27, 52, 13, [3, 0, 0, 5]), rhole(12, 31, 30, 2), poly(55, 22, 62, 22, 62, 45, 55, 45),
  poly(62, 27, 112, 25, 146, 29, 128, 36, 104, 40, 62, 39), hole(70, 31, 106, 29, 106, 31.5, 70, 33.5),
] };

// ---- grenades / gear (64-unit canvas) --------------------------------------------------------
const spoon = (x, y, h) => poly(x, y, x + 9, y + 2, x + 9, y + h, x + 5, y + h + 3, x + 5, y + 7, x - 2, y + 6);
const ring = (x, y) => [circ(x, y, 6.5), chole(x, y, 3.6)];
I.hegrenade = { w: 64, s: [poly(18, 22, 42, 22, 50, 34, 50, 50, 42, 62, 18, 62, 10, 50, 10, 34), rect(24, 13, 14, 10), spoon(38, 12, 30), ...ring(17, 15), rhole(12, 40, 36, 2.5), rhole(14, 50, 32, 2.5)] };
I.flashbang = { w: 64, s: [chamf(16, 20, 28, 42, 5), rect(22, 12, 16, 8), spoon(38, 11, 34), ...ring(15, 14), rhole(16, 34, 28, 6)] };
I.smokegrenade = { w: 64, s: [chamf(14, 19, 32, 43, 3), rect(21, 11, 18, 8), spoon(39, 10, 36), ...ring(13, 13), chole(24, 28, 2.2), chole(36, 28, 2.2), chole(30, 36, 2.2), rhole(14, 52, 32, 3)] };
I.incgrenade = { w: 64, s: [chamf(16, 20, 28, 42, [8, 8, 2, 2]), rect(23, 12, 14, 8), spoon(37, 11, 34), ...ring(15, 14), hole(24, 54, 30, 38, 33, 46, 36, 42, 36, 54)] };
I.molotov = { w: 64, s: [
  poly(18, 62, 18, 38, 26, 30, 27, 18, 37, 18, 38, 30, 46, 38, 46, 62), rhole(18, 46, 28, 3),
  poly(27, 19, 24, 10, 29, 3, 31, 9, 36, 4, 40, 11, 37, 19),
] };
I.decoy = { w: 64, s: [chamf(20, 28, 24, 34, 4), rect(25, 20, 14, 8), spoon(38, 19, 26), ...ring(18, 22), line(2.5, 32, 20, 32, 6), rhole(24, 40, 16, 2.5)] };
I.kevlar = { w: 64, s: [
  poly(12, 6, 22, 6, 32, 14, 42, 6, 52, 6, 58, 14, 56, 30, 58, 60, 6, 60, 8, 30, 6, 14),
  rhole(14, 34, 36, 3), rhole(14, 46, 36, 3),
] };
I.helmet = { w: 64, s: [raw('M6 46 L10 24 L20 12 L44 12 L56 24 L60 46 L44 46 L40 40 L24 40 L20 46 Z')] };
I.kevlarhelmet = { w: 96, s: [
  poly(8, 14, 18, 14, 27, 22, 36, 14, 46, 14, 52, 22, 50, 36, 52, 62, 2, 62, 4, 36, 2, 22),
  rhole(8, 40, 38, 3), raw('M50 38 L54 18 L62 8 L84 8 L92 18 L95 38 L82 38 L79 33 L64 33 L60 38 Z'),
] };
// disarm kit: a pair of angled wire cutters over a small roll pouch
I.defusekit = { w: 72, s: [
  chamf(6, 40, 60, 20, 4), rhole(12, 46, 48, 2.5),
  poly(18, 38, 44, 10, 52, 8, 48, 16, 24, 40), poly(30, 40, 50, 16, 58, 16, 54, 22, 36, 42),
  circ(46, 16, 4.5),
] };
// breach charge: the hex canister in side view (matches the world model)
I.c4 = { w: 72, s: [
  poly(10, 26, 62, 26, 64, 56, 8, 56), rhole(10, 34, 52, 3.5), rhole(9, 48, 54, 3.5),
  chamf(20, 18, 32, 8, 2), line(2.5, 22, 18, 16, 4), poly(4, 56, 68, 56, 66, 60, 6, 60),
] };
I.bomb = I.c4;

// ---- HUD glyphs (64x64) -------------------------------------------------------------------
const G = {};
G.health = { w: 64, s: [poly(20, 3, 44, 3, 61, 20, 61, 44, 44, 61, 20, 61, 3, 44, 3, 20), hole(27, 14, 37, 14, 37, 27, 50, 27, 50, 37, 37, 37, 37, 50, 27, 50, 27, 37, 14, 37, 14, 27, 27, 27)] };
G.armor = { w: 64, s: [poly(14, 4, 50, 4, 58, 12, 58, 38, 32, 61, 6, 38, 6, 12)] };
G.armorhelmet = { w: 64, s: [
  poly(14, 4, 50, 4, 58, 12, 58, 38, 32, 61, 6, 38, 6, 12),
  hole(16, 41, 16, 30, 19, 23, 25, 18.5, 32, 17, 39, 18.5, 45, 23, 48, 30, 48, 37, 39, 37, 37, 41),
] };
G.headshot = { w: 64, s: [
  raw('M32 5 C46 5 55 15 55 28 C55 36 51 41 47 44 L47 54 C47 57 45 59 42 59 L22 59 C19 59 17 57 17 54 L17 44 C13 41 9 36 9 28 C9 15 18 5 32 5 Z'),
  chole(22, 30, 6.5), chole(42, 30, 6.5), hole(32, 38, 36, 46, 28, 46),
  rhole(25, 51, 3, 8), rhole(31, 51, 3, 8), rhole(37, 51, 3, 8),
] };
G.skull = G.headshot;
G.wallbang = { w: 64, s: [
  rect(26, 4, 12, 56), rhole(26, 18, 12, 2.5), rhole(26, 34, 12, 2.5), rhole(26, 48, 12, 2.5),
  poly(2, 30, 18, 30, 18, 26, 24, 32, 18, 38, 18, 34, 2, 34), poly(40, 30, 54, 30, 54, 25, 62, 32, 54, 39, 54, 34, 40, 34),
] };
G.smoke = { w: 64, s: [circ(20, 38, 13), circ(34, 28, 16), circ(46, 40, 12), circ(30, 46, 12), rect(14, 44, 36, 12)] };
G.noscope = { w: 64, s: [circ(32, 32, 26), chole(32, 32, 21), rect(30, 8, 4, 48), rect(8, 30, 48, 4), poly(8, 52, 52, 8, 56, 12, 12, 56)] };
G.blind = { w: 64, s: [
  raw('M2 32 C12 16 22 10 32 10 C42 10 52 16 62 32 C52 48 42 54 32 54 C22 54 12 48 2 32 Z'),
  chole(32, 32, 14), circ(32, 32, 7), poly(8, 56, 54, 6, 58, 10, 12, 60),
] };
G.bomb = { w: 64, s: [
  poly(8, 26, 56, 26, 58, 56, 6, 56), rhole(8, 34, 48, 3.5), rhole(7, 47, 50, 3.5),
  chamf(18, 18, 28, 8, 2), line(2.5, 20, 18, 14, 4), poly(3, 56, 61, 56, 59, 61, 5, 61),
] };
G.defuse = { w: 64, s: [
  poly(8, 46, 38, 14, 46, 10, 42, 20, 14, 52), poly(20, 54, 44, 26, 52, 26, 48, 33, 26, 58),
  circ(44, 22, 5), rect(4, 52, 22, 8),
] };
G.clock = { w: 64, s: [circ(32, 32, 27), chole(32, 32, 22), rect(30, 14, 4, 20), poly(30, 30, 46, 40, 44, 44, 30, 36)] };
G.star = { w: 64, s: [poly(32, 2, 37, 22, 53, 11, 42, 27, 62, 32, 42, 37, 53, 53, 37, 42, 32, 62, 27, 42, 11, 53, 22, 37, 2, 32, 22, 27, 11, 11, 27, 22)] };
G.cart = { w: 64, s: [
  poly(2, 8, 14, 8, 18, 18, 60, 18, 54, 42, 22, 42, 24, 48, 56, 48, 56, 53, 20, 53, 10, 13, 2, 13),
  circ(24, 58, 5), circ(50, 58, 5), rhole(22, 24, 32, 3), rhole(24, 32, 28, 3),
] };
G.person = { w: 64, s: [circ(32, 20, 13), raw('M8 62 C8 44 18 36 32 36 C46 36 56 44 56 62 Z')] };
// team emblems: Raiders = crescent and dagger, Wardens = crenellated tower shield
function crescent(cx, cy, R, ix, iy, r, n = 64) {
  const inside = (x, y, ox, oy, rr) => (x - ox) ** 2 + (y - oy) ** 2 < rr * rr;
  const outer = [], inner = [];
  for (let k = 0; k < n; k++) {
    const t = (k / n) * Math.PI * 2;
    outer.push([cx + Math.cos(t) * R, cy + Math.sin(t) * R]);
    inner.push([ix + Math.cos(t) * r, iy + Math.sin(t) * r]);
  }
  const run = (pts, test) => {
    const ok = pts.map(([x, y]) => test(x, y));
    let s0 = ok.findIndex((v, i) => v && !ok[(i - 1 + n) % n]);
    if (s0 < 0) s0 = 0;
    const out = [];
    for (let k = 0; k < n; k++) { const i = (s0 + k) % n; if (!ok[i]) break; out.push(pts[i]); }
    return out;
  };
  const o = run(outer, (x, y) => !inside(x, y, ix, iy, r));
  const i = run(inner, (x, y) => inside(x, y, cx, cy, R)).reverse();
  return poly(...[...o, ...i].flat());
}
G.emRaiders = { w: 64, s: [
  group(1, [crescent(30, 34, 27, 41, 25, 22)]),
  group(1, [poly(43, 12, 47, 5, 51, 12, 51, 36, 43, 36), rect(37, 36, 20, 4), rect(45, 40, 4, 12), circ(47, 55, 3.5)]),
] };
G.emWardens = { w: 64, s: [
  poly(6, 4, 16, 4, 16, 11, 26, 11, 26, 4, 38, 4, 38, 11, 48, 11, 48, 4, 58, 4, 58, 32, 54, 45, 44, 55, 32, 62, 20, 55, 10, 45, 6, 32),
  hole(26, 50, 26, 33, 29, 27, 35, 27, 38, 33, 38, 50),
] };
G.headT = G.emRaiders;
G.headCT = G.emWardens;
G.sun = { w: 64, s: [circ(32, 32, 13), ...Array.from({ length: 8 }, (_, k) => {
  const t = (k / 8) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), px = -s, py = c;
  return poly(32 + c * 17 + px * 4, 32 + s * 17 + py * 4, 32 + c * 30, 32 + s * 30, 32 + c * 17 - px * 4, 32 + s * 17 - py * 4);
})] };
G.x = { w: 64, s: [poly(12, 6, 32, 26, 52, 6, 58, 12, 38, 32, 58, 52, 52, 58, 32, 38, 12, 58, 6, 52, 26, 32, 6, 12)] };
G.gear = { w: 64, s: [
  raw('M28 2 L36 2 L38 10 L44 13 L51 8 L57 14 L52 21 L55 27 L62 29 L62 36 L55 38 L52 44 L57 51 L51 57 L44 52 L38 55 L36 62 L28 62 L26 55 L20 52 L13 57 L7 51 L12 44 L9 38 L2 36 L2 29 L9 27 L12 21 L7 14 L13 8 L20 13 L26 10 Z'),
  chole(32, 32, 10),
] };
G.bullets = { w: 64, s: [
  raw('M10 22 C10 12 14 6 18 4 C22 6 26 12 26 22 L26 60 L10 60 Z'), rhole(10, 50, 16, 3),
  raw('M38 22 C38 12 42 6 46 4 C50 6 54 12 54 22 L54 60 L38 60 Z'), rhole(38, 50, 16, 3),
] };
G.elim = G.headshot;
G.time = G.clock;
G.exploded = { w: 64, s: [poly(32, 2, 38, 20, 56, 8, 46, 26, 62, 32, 46, 38, 56, 56, 38, 44, 32, 62, 26, 44, 8, 56, 18, 38, 2, 32, 18, 26, 8, 8, 26, 20)] };
G.defused = G.defuse;
G.chevron = { w: 64, s: [poly(20, 8, 46, 32, 20, 56, 14, 50, 34, 32, 14, 14)] };
G.volume = { w: 64, s: [poly(4, 24, 16, 24, 32, 10, 32, 54, 16, 40, 4, 40), line(4, 42, 22, 46, 32, 42, 42), line(4, 50, 14, 56, 32, 50, 50)] };
G.mouse = { w: 64, s: [rr(16, 4, 32, 56, 16), rhole(30, 10, 4, 12)] };
G.play = { w: 64, s: [poly(16, 8, 56, 32, 16, 56)] };

// ---- rendering ------------------------------------------------------------------------------
const f = (n) => (Math.round(n * 10) / 10).toString();
function polyPath(p, wantPositive) {
  let a = 0;
  for (let i = 0; i < p.length; i += 2) {
    const j = (i + 2) % p.length;
    a += p[i] * p[j + 1] - p[j] * p[i + 1];
  }
  const pts = [];
  for (let i = 0; i < p.length; i += 2) pts.push([p[i], p[i + 1]]);
  if ((a > 0) !== wantPositive) pts.reverse();
  return 'M' + pts.map(([x, y]) => f(x) + ' ' + f(y)).join('L') + 'Z';
}
const circPath = (x, y, r, positive) =>
  `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 ${positive ? 1 : 0} ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 ${positive ? 1 : 0} ${f(-2 * r)} 0Z`;
function rrPath(x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  return `M${f(x + r)} ${f(y)}H${f(x + w - r)}A${f(r)} ${f(r)} 0 0 1 ${f(x + w)} ${f(y + r)}V${f(y + h - r)}A${f(r)} ${f(r)} 0 0 1 ${f(x + w - r)} ${f(y + h)}H${f(x + r)}A${f(r)} ${f(r)} 0 0 1 ${f(x)} ${f(y + h - r)}V${f(y + r)}A${f(r)} ${f(r)} 0 0 1 ${f(x + r)} ${f(y)}Z`;
}

function renderShapes(shapes) {
  let fill = '', out = '';
  const strokes = [];
  for (const s of shapes) {
    switch (s.t) {
      case 'p': fill += polyPath(s.p, true); break;
      case 'h': fill += polyPath(s.p, false); break;
      case 'c': fill += circPath(s.x, s.y, s.r, true); break;
      case 'ch': fill += circPath(s.x, s.y, s.r, false); break;
      case 'rr': fill += rrPath(s.x, s.y, s.w, s.h, s.r); break;
      case 'r': fill += s.d; break; // raw paths are authored clockwise (= body winding)
      case 'l': strokes.push(s); break;
      case 'g': out += `<g opacity="${s.o}" transform="translate(${s.dx} ${s.dy})">${renderShapes(s.s)}</g>`; break;
    }
  }
  if (fill) out = `<path d="${fill}"/>` + out;
  for (const s of strokes) {
    let d = '';
    for (let i = 0; i < s.p.length; i += 2) d += (i ? 'L' : 'M') + f(s.p[i]) + ' ' + f(s.p[i + 1]);
    out += `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${s.w}" stroke-linejoin="round" stroke-linecap="round"/>`;
  }
  return out;
}

const cache = new Map();
/**
 * SVG markup for an icon, sized to `h` em tall (width follows the aspect ratio).
 * Unknown keys fall back to a neutral bullet glyph so the UI never shows a hole.
 */
export function icon(key, cls = '', h = 1) {
  const ck = key + '|' + cls + '|' + h;
  const hit = cache.get(ck);
  if (hit) return hit;
  const def = I[key] || G[key] || G.bullets;
  const w = def.w;
  const svg = `<svg class="ic ${cls}" viewBox="0 0 ${w} 64" width="${f((w / 64) * h)}em" height="${h}em" fill="currentColor" aria-hidden="true">${renderShapes(def.s)}</svg>`;
  cache.set(ck, svg);
  return svg;
}
export const hasIcon = (key) => !!(I[key] || G[key]);
export const iconAspect = (key) => ((I[key] || G[key] || G.bullets).w / 64);
export const WEAPON_ICON_KEYS = Object.keys(I);
export const GLYPH_KEYS = Object.keys(G);
