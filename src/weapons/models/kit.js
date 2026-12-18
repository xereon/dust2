// Shared parametric parts for the SIROCCO weapon lines (atlas.js, kestrel.js, ferro.js,
// ondra.js). Gun space per geo.js: inches, +Y up, muzzle toward -Z; profiles in (u, v) with u
// from the receiver rear toward the muzzle and v up from the bore.
import * as G from './geo.js';

const { side, cross, lathe, cyl, box, sphere, torus, deform, tube } = G;
const DEG = Math.PI / 180;

// ---- hand anchors (same conventions as the viewmodel: p = wrist, across = knuckle line) ------
export const H = (R, L, extra = {}) => ({ hands: { R, L, ...extra } });
export const RH = (u, v, ang = 16, x = 0.98) => ({ p: [x, v, -u], across: [0, -Math.cos(ang * DEG), Math.sin(ang * DEG)], palm: [-0.9, 0, 0.45], pose: 'trigger' });
/** support hand cradling a handguard from below (u along the bore, v = hand height). */
export const LHg = (u, v, x = -0.55) => ({ p: [x + 0.6, v - 0.06, -u], across: [0, 0.05, 1], palm: [-0.49, 0.87, 0], pose: 'cradle' });
/** support hand on a vertical foregrip. */
export const LHv = (u, v) => ({ p: [-0.95, v, -u], across: [0, -1, 0.15], palm: [1, 0, -0.1], pose: 'grip' });
export const MAGG = (u, v) => ({ p: [-0.65, v, -u], across: [0, 0, 1], palm: [0.95, 0.1, -0.2], pose: 'cup' });

// ---- grips / guards / triggers -----------------------------------------------------------------
/**
 * Pistol grip. o: { u0, u1 (top back/front), v0 (top), L (length), ang (rake deg), w (width),
 * swell (palm swell), grooves (finger grooves on the front strap), beaver (tang bump),
 * wire: mat (wire wrap over the middle), cord: mat (cord wrap), panel: mat (inset side panels) }.
 */
export function grip(b, mat, o) {
  const { u0, u1, v0, L } = o;
  const t = Math.tan((o.ang ?? 18) * DEG), w = o.w ?? 1.1;
  const back = (y) => u0 - (v0 - y) * t, front = (y) => u1 - (v0 - y) * t;
  const yb = v0 - L;
  const pts = [[u0, v0], [u1, v0]];
  if (o.grooves) {
    const n = o.grooves;
    for (let i = 1; i <= n * 2; i++) { const y = v0 - 0.5 - (i / (n * 2)) * (L - 0.9); pts.push([front(y) + (i % 2 ? -0.1 : 0.07), y, 0.22]); }
  } else pts.push([front(v0 - L * 0.4) + (o.belly ?? 0.06), v0 - L * 0.4, 0.5]);
  pts.push([front(yb) + (o.toe ?? 0.05), yb, 0.2], [back(yb) - 0.12, yb - (o.heel ?? 0), 0.25]);
  pts.push([back(v0 - L * 0.55) - (o.palm ?? 0.14), v0 - L * 0.55, 0.6]);
  if (o.beaver) pts.push([u0 - o.beaver, v0 + 0.05, 0.2]);
  const sw = o.swell ?? 0.1;
  const g = deform(side(pts, w, { r: 0.16, bevel: o.bevel ?? 0.22, bseg: 3, cseg: 4 }), (v) => {
    const k = Math.min(1, Math.max(0, (v0 - v.y) / L));
    v.x *= 1 + sw * Math.sin(k * Math.PI);
  }, 50);
  // wood grips: grain runs down the grip (blank cut along the grip axis), not along the bore
  b.add(mat, g, { uvRot: /^wood|^bakelite/.test(mat) });
  const mid = (y) => (back(y) + front(y)) / 2, dep = (u1 - u0);
  if (o.panel) {
    for (const s of [-1, 1]) {
      const pp = [[back(v0 - 0.7) + 0.25, v0 - 0.7], [front(v0 - 0.7) - 0.3, v0 - 0.7], [front(yb + 0.5) - 0.25, yb + 0.5], [back(yb + 0.5) + 0.2, yb + 0.5]];
      b.add(o.panel, side(pp.map((p) => [...p, 0.15]), 0.08, { x: s * (w / 2 + 0.01), bevel: 0.025, r: 0.1 }));
    }
  }
  const wrap = o.wire || o.cord;
  if (wrap && b.detail) {
    // coil wound around the grip between y0 and y1, following its rake
    const y0 = v0 - L * (o.wrapFrom ?? 0.22), y1 = v0 - L * (o.wrapTo ?? 0.78);
    const turns = o.turns ?? (o.wire ? 16 : 9);
    const r = o.wire ? 0.045 : 0.085;
    for (let i = 0; i < turns; i++) {
      const y = y0 + (y1 - y0) * (i / (turns - 1));
      b.add(wrap, torus(1, r, { rs: 5, ts: 20 }), { p: [0, y, -mid(y)], r: [90 - (o.ang ?? 18), 0, 0], s: [w / 2 * (1 + sw) + 0.05, (dep / 2 + 0.14) / Math.cos((o.ang ?? 18) * DEG), 1] });
    }
  }
  return { back, front, mid };
}

/** Trigger guard; o.square: squared front for a two-hand hold; o.angular: faceted modern guard. */
export function guard(b, mat, u0, u1, v0, w = 0.45, depth = 0.85, o = {}) {
  const vb = v0 - depth;
  const outer = o.angular
    ? [[u0, v0], [u1, v0], [u1 + 0.15, vb + 0.4], [u1 - 0.15, vb], [u0 + 0.4, vb], [u0, vb + 0.5]]
    : o.square
      ? [[u0, v0], [u1, v0], [u1, vb + 0.15], [u1 - 0.12, vb], [u0 + 0.35, vb], [u0, vb + 0.45]]
      : [[u0, v0], [u1, v0], [u1, vb + 0.25], [u1 - 0.3, vb], [u0 + 0.3, vb], [u0, vb + 0.4]];
  const t = 0.2;
  const inner = [[u0 + t, v0 - 0.08], [u1 - t, v0 - 0.08], [u1 - t, vb + t + 0.05], [u1 - t - 0.2, vb + t], [u0 + t + 0.25, vb + t], [u0 + t, vb + t + 0.3]];
  b.add(mat, side(outer, w, { r: 0.12, bevel: 0.04, holes: [inner] }));
}
export function trigger(b, u, v, mat = 'steel', o = {}) {
  b.part('trigger', [0, v, -u]);
  if (o.flat) b.add(mat, side([[u - 0.14, v + 0.05], [u + 0.14, v + 0.05], [u + 0.12, v - 0.55], [u - 0.14, v - 0.6], [u - 0.12, v - 0.2]], 0.24, { r: 0.04, bevel: 0.03 }));
  else b.add(mat, side([[u - 0.15, v + 0.05], [u + 0.15, v + 0.05], [u + 0.1, v - 0.3], [u - 0.05, v - 0.58], [u - 0.2, v - 0.6], [u - 0.12, v - 0.28]], 0.2, { r: 0.06 }));
  b.part('body');
}

// ---- magazines ---------------------------------------------------------------------------------
/**
 * Box magazine into part 'mag'. o: { u0, u1 (rear/front at the top), v0 (top), len, w, mat,
 * curve (forward sweep at the bottom), rake (constant forward lean per inch), ribs (side ribs),
 * window (round-count slots), base (floorplate mat), pivotFront (pivot at the front lug), lip }.
 */
export function boxMag(b, o) {
  const { u0, u1, v0, len } = o;
  const w = o.w ?? 0.9, mat = o.mat ?? 'steel', curve = o.curve ?? 0, rake = o.rake ?? 0;
  b.part('mag', [0, v0, -(o.pivotFront === false ? u0 : u1)]);
  const n = 10, back = [], front = [];
  for (let i = 0; i <= n; i++) {
    const s = i / n, y = v0 - s * len;
    const off = curve * s * s + rake * s * len;
    back.push([u0 + off, y]); front.push([u1 + off * 1.12 + (o.flare ?? 0) * s, y]);
  }
  const pts = [...back, ...front.slice().reverse()];
  b.add(mat, side(pts.map((p, i) => [p[0], p[1], i === 0 || i === pts.length - 1 ? 0.03 : 0.12]), w, { bevel: 0.05, r: 0.1 }), { c: o.tint ?? 0xffffff });
  if (b.detail) {
    if (o.ribs !== false) for (const f of o.ribs || [0.22, 0.78]) {
      const rp = [];
      for (let i = 1; i < n; i++) { const p = back[i], q = front[i]; rp.push([p[0] + (q[0] - p[0]) * f, p[1]]); }
      const rib = [...rp.map((p) => [p[0] - 0.06, p[1]]), ...rp.slice().reverse().map((p) => [p[0] + 0.06, p[1]])];
      b.add(mat, side(rib.map((p) => [p[0], p[1], 0.04]), w + 0.06, { bevel: 0.025, cseg: 2 }), { c: o.tint ?? 0xffffff });
    }
    if (o.window) {
      // vertical slot of round-count holes on the left side
      for (let i = 0; i < o.window; i++) {
        const s = 0.18 + (i / o.window) * 0.62, y = v0 - s * len;
        const uu = u0 + (u1 - u0) * 0.5 + curve * s * s + rake * s * len;
        b.add('dark', cyl(0.07, 0.07, 0.04, 8, { axis: 'x' }), { p: [-(w / 2 + 0.01), y, -uu] });
      }
    }
    if (o.lip !== false) {
      b.add('brass', lathe([[0.001, 0], [0.17, 0.02], [0.18, 1.3], [0.13, 1.5], [0.11, 1.65]], 10), { p: [0, v0 + 0.2, -(u0 + 0.12)], r: [-3, 0, 0] });
      b.add('copper', lathe([[0.11, 0], [0.11, 0.1], [0.06, 0.5], [0.001, 0.62]], 10), { p: [0, v0 + 0.12, -(u0 + 1.7)], r: [-3, 0, 0] });
    }
  }
  // floorplate with a pull tab
  const fb = back[n], ff = front[n];
  b.add(o.base ?? 'polymer', box(w + 0.16, 0.26, ff[0] - fb[0] + 0.3, { r: 0.08 }), { p: [0, fb[1] - 0.1, -(fb[0] + ff[0]) / 2], r: [-(curve > 0.3 ? 10 : 2), 0, 0] });
  if (b.detail && o.tab !== false) b.add(o.base ?? 'polymer', box(0.5, 0.18, 0.35, { r: 0.05 }), { p: [0, fb[1] - 0.16, -(ff[0] + 0.3)] });
  b.part('body');
  return { back, front };
}

// ---- wraps, bands, clamps (Raider field repairs) -----------------------------------------------
/** Helical wire/cord wrap around an elliptical section (rx, ry) centred at (0, yc), u0..u1. */
export function coil(b, mat, u0, u1, rx, ry, yc, o = {}) {
  if (!b.detail && !o.always) return;
  const turns = o.turns ?? Math.round((u1 - u0) / (o.pitch ?? 0.16));
  const r = o.r ?? 0.05;
  for (let i = 0; i < turns; i++) {
    const u = u0 + (u1 - u0) * ((i + 0.5) / turns);
    b.add(mat, torus(1, r / Math.max(rx, ry), { rs: 5, ts: o.ts ?? 18 }), { p: [0, yc, -u], s: [rx + r, ry + r, 1], r: [0, 0, 0] });
  }
}
/** Steel band clamp with a screw boss on the right. */
export function bandClamp(b, mat, u, rx, ry, yc, w = 0.35) {
  b.add(mat, deform(torus(1, 0.08, { rs: 4, ts: 24 }), (v) => { v.z *= w / 0.16; }, 60), { p: [0, yc, -u], s: [rx + 0.06, ry + 0.06, 1] });
  if (b.detail) {
    b.add(mat, box(0.25, 0.35, w + 0.05, { r: 0.05 }), { p: [rx + 0.14, yc, -u] });
    G.screw(b, 'steel', [rx + 0.28, yc, -u], 0.08, 'x');
  }
}

// ---- muzzle devices ------------------------------------------------------------------------------
/** Raider cage brake: round body, three long side windows each side, open crown. */
export function cageBrake(b, mat, u, r = 0.42, len = 2.2) {
  b.add(mat, lathe([[r * 0.55, u], [r, u + 0.08], [r, u + len - 0.08], [r * 0.92, u + len], [r * 0.6, u + len], [r * 0.6, u + len - 0.15]], 22, { crease: 50 }));
  if (b.detail) for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    b.add('dark', box(0.06, r * 0.7, len * 0.2, { r: 0.03 }), { p: [s * (r - 0.02), 0, -(u + len * (0.22 + i * 0.26))] });
  }
  b.add('dark', cyl(r * 0.58, r * 0.58, 0.05, 16, { u0: u + len - 0.12 }));
}
/** Warden linear compensator: faceted can with four long ports and a flat crown. */
export function linearComp(b, mat, u, r = 0.4, len = 1.8) {
  b.add(mat, lathe([[r * 0.7, u], [r, u + 0.1], [r, u + len - 0.06], [r * 0.85, u + len]], 8, { crease: 30, phi0: Math.PI / 8 }));
  if (b.detail) for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    b.add('dark', box(0.08, 0.05, len * 0.55, { r: 0.02 }), { p: [Math.cos(a) * r * 0.93, Math.sin(a) * r * 0.93, -(u + len * 0.45)], r: [0, 0, a / DEG + 90] });
  }
  b.add('dark', cyl(r * 0.42, r * 0.42, 0.05, 12, { u0: u + len - 0.04 }));
}
/** Tapered flash cone (Ondra / Ferro). */
export function flashCone(b, mat, u, r = 0.36, len = 1.4) {
  b.add(mat, lathe([[r * 0.7, u], [r * 0.9, u + 0.15], [r * 1.12, u + len - 0.1], [r * 1.1, u + len], [r * 0.75, u + len]], 20, { crease: 50 }));
  b.add('dark', cyl(r * 0.74, r * 0.74, 0.05, 14, { u0: u + len - 0.1 }));
}

// ---- sights / optics ----------------------------------------------------------------------------
/** Hooded front post on a block clamped round the barrel (Raider / Ondra iron sights). */
export function frontPost(b, mat, u, br, h = 1.0, o = {}) {
  b.add(mat, lathe([[br + 0.08, u], [br + 0.12, u + 0.08], [br + 0.12, u + 0.8], [br + 0.08, u + 0.88]], 16));
  b.add(mat, side([[u + 0.05, br], [u + 0.85, br], [u + 0.75, h - 0.2], [u + 0.2, h - 0.2]], 0.5, { r: 0.08, bevel: 0.04 }));
  // protective wings either side of the post (swept back), post with a flat blade tip
  for (const s of [-1, 1]) b.add(mat, side([[u + 0.15, h - 0.25], [u + 0.75, h - 0.25], [u + 0.62, h + 0.32], [u + 0.32, h + 0.36]], 0.1, { x: s * 0.24, r: 0.05, bevel: 0.025 }));
  b.add('steel', cyl(0.045, 0.06, 0.5, 8, { axis: 'y' }), { p: [0, h - 0.02, -(u + 0.45)] });
  if (o.tritium) b.add('tritium', sphere(0.035, 6, 4), { p: [0, h + 0.2, -(u + 0.43)] });
}
/** Kestrel compact reflex sight: wedge body, sloped hood, angled window, rail clamp. */
export function reflexSight(b, mat, u, y, o = {}) {
  const L = o.len ?? 2.2;
  b.push([0, y, 0]);
  // base + clamp bar
  b.add(mat, side([[u, 0], [u + L, 0], [u + L, 0.28], [u, 0.28]], 1.0, { r: 0.06, bevel: 0.04 }));
  // sloped hood: two side cheeks joined by a roof, open front/back
  for (const s of [-1, 1]) b.add(mat, side([[u + 0.15, 0.2], [u + L - 0.1, 0.2], [u + L - 0.35, 1.05], [u + 0.5, 1.2]], 0.14, { x: s * 0.45, r: 0.1, bevel: 0.04 }));
  b.add(mat, cross([[-0.52, 0], [0.52, 0], [0.4, 0.14], [-0.4, 0.14]], L - 0.65, { u0: u + 0.45, bevel: 0.03 }), { p: [0, 1.08, 0], r: [-4, 0, 0] });
  b.add('lens', box(0.78, 0.72, 0.03, { r: 0.04 }), { p: [0, 0.66, -(u + L * 0.55)], r: [-14, 0, 0] });
  if (b.detail) {
    b.add('led_red', sphere(0.025, 6, 4), { p: [0, 0.66, -(u + L * 0.56)] });
    b.add('knurl_steel', cyl(0.16, 0.16, 0.16, 12, { axis: 'x' }), { p: [0.58, 0.55, -(u + 0.9)] });
    G.screw(b, 'steel', [0.52, 0.14, -(u + 0.5)], 0.08, 'x');
    G.screw(b, 'steel', [0.52, 0.14, -(u + L - 0.5)], 0.08, 'x');
  }
  b.pop();
  b.anchor('sight', [0, y + 0.66, -(u - 0.6)]);
}
/**
 * Riflescope along the bore at height h. o: { u0 (ocular end), len, tube, obj, oc, mat, hex
 * (hexagonal objective sunshade), rings: [u...], mount: 'rings' | 'block' }.
 */
export function scope(b, h, o = {}) {
  const u0 = o.u0 ?? -1.5, L = o.len ?? 13.5, t = o.tube ?? 0.59, ob = o.obj ?? 1.15, oc = o.oc ?? 0.88;
  const mat = o.mat || 'anod_dark';
  const u1 = u0 + L;
  b.push([0, h, 0]);
  b.add(mat, lathe([
    [oc * 0.82, u0], [oc, u0 + 0.1], [oc, u0 + 1.5], [oc * 0.92, u0 + 2.0], [t * 1.08, u0 + 2.9], [t, u0 + 3.1],
    [t, u1 - 4.1], [t * 1.05, u1 - 3.9], [ob * 0.95, u1 - 1.9], [ob, u1 - 1.6], [ob, u1 - 0.1], [ob * 0.9, u1],
  ], 32, { crease: 35 }));
  if (o.hex) b.add(mat, lathe([[ob * 1.02, u1 - 0.1], [ob * 1.12, u1], [ob * 1.12, u1 + 1.4], [ob * 1.06, u1 + 1.5]], 6, { crease: 30, phi0: Math.PI / 6 }));
  b.add('rubber', lathe([[oc * 0.8, u0 - 0.35], [oc * 0.98, u0 - 0.3], [oc * 1.02, u0 + 0.05], [oc * 0.86, u0 + 0.1]], 28));
  if (b.detail) for (const [a, w, r] of [[u0 + 0.35, 0.8, oc * 1.02], [u1 - 1.3, 0.7, ob * 1.02]]) b.add('knurl', lathe([[r * 0.97, a], [r, a + 0.05], [r, a + w - 0.05], [r * 0.97, a + w]], 28));
  b.add('lens', cyl(ob * 0.86, ob * 0.86, 0.04, 28, { u0: u1 - 0.25 }));
  b.add('lens', lathe([[0.001, u0 - 0.12], [oc * 0.4, u0 - 0.1], [oc * 0.7, u0 - 0.05], [oc * 0.78, u0]], 24));
  b.add('dark', lathe([[oc * 0.78, u0 + 0.02], [oc * 0.8, u0 - 0.3]], 24));
  b.add('dark', cyl(ob * 0.9, ob * 0.9, 0.3, 24, { u0: u1 - 0.6 }));
  // turret saddle: squared, chamfered block (original shape) + capped turrets
  const tc = u0 + L * 0.42;
  b.add(mat, side([[tc - 1.25, -0.7], [tc + 1.25, -0.7], [tc + 1.25, 0.7, 0.3], [tc - 1.25, 0.7, 0.3]], 1.4, { r: 0.18, bevel: 0.16, bseg: 3 }));
  const turret = (p, r, rad, hgt) => {
    b.push(p, r);
    b.add(mat, cyl(rad * 0.85, rad * 0.85, hgt * 0.4, 20, { axis: 'y' }), { p: [0, hgt * 0.2, 0] });
    b.add('knurl_steel', cyl(rad, rad, hgt * 0.5, 24, { axis: 'y' }), { p: [0, hgt * 0.62, 0] });
    b.add(o.capMat || mat, cyl(rad * 0.92, rad * 0.86, 0.1, 20, { axis: 'y' }), { p: [0, hgt * 0.92, 0] });
    if (b.detail) for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; b.add('paint_white', box(0.03, 0.12, 0.012, { r: 0.004 }), { p: [Math.cos(a) * rad * 0.87, hgt * 0.4, Math.sin(a) * rad * 0.87], r: [0, -a * 57.3 + 90, 0] }); }
    b.pop();
  };
  turret([0, 0.6, -tc], [0, 0, 0], o.tr ?? 0.5, o.th ?? 0.9);
  turret([0.6, 0, -tc], [0, 0, -90], o.tr ?? 0.5, o.th ?? 0.8);
  if (o.parallax !== false) turret([-0.6, 0, -(tc + 0.2)], [0, 0, 90], (o.tr ?? 0.5) * 0.9, 0.6);
  b.pop();
  // mounts
  if (o.mount === 'block') {
    const ua = o.rings?.[0] ?? u0 + 3.4, ub = o.rings?.[1] ?? u1 - 4.4;
    b.add(mat, side([[ua, 0.75], [ub + 0.8, 0.75], [ub + 0.6, h - 0.35], [ua + 0.2, h - 0.35]], 0.85, { r: 0.12, bevel: 0.06, holes: [[[ua + 1.0, 0.95, 0.2], [ub - 0.2, 0.95, 0.2], [ub - 0.35, h - 0.55, 0.2], [ua + 1.15, h - 0.55, 0.2]]] }));
    for (const u of [ua, ub]) b.add(mat, lathe([[t * 1.02, u], [t * 1.22, u + 0.05], [t * 1.22, u + 0.75], [t * 1.02, u + 0.8]], 24), { p: [0, h, 0] });
  } else {
    for (const u of o.rings || [u0 + 3.6, u1 - 4.6]) {
      b.add(mat, lathe([[t * 1.02, u], [t * 1.2, u + 0.05], [t * 1.2, u + 0.75], [t * 1.02, u + 0.8]], 24), { p: [0, h, 0] });
      b.add(mat, side([[u + 0.05, 0.9], [u + 0.75, 0.9], [u + 0.75, h - 0.3], [u + 0.05, h - 0.3]], 0.9, { r: 0.08, bevel: 0.04 }));
      if (b.detail) { G.screw(b, 'steel', [0.47, h - 0.1, -(u + 0.4)], 0.08, 'x'); G.screw(b, 'steel', [0.47, 1.2, -(u + 0.4)], 0.1, 'x'); }
    }
  }
  b.anchor('sight', [0, h, -(u0 - 0.5)]);
}

// ---- rails / handguards --------------------------------------------------------------------------
export const rail = G.picatinny;
/**
 * Kestrel handguard: octagonal machined tube from u0 to u0+len around the barrel (outer radius
 * r, centred at yc) with long trapezoid lightening slots on the side facets and a top rail.
 */
export function octGuard(b, mat, u0, len, r, yc = 0, o = {}) {
  const oct = [];
  for (let i = 0; i < 8; i++) { const a = (i + 0.5) * Math.PI / 4; oct.push([Math.cos(a) * r, Math.sin(a) * r * (o.sy ?? 1.0), 0.06]); }
  const inner = oct.map((p) => [p[0] * 0.84, p[1] * 0.84, 0.04]);
  b.add(mat, cross(oct, len, { u0, bevel: 0.05, holes: [inner] }), { p: [0, yc, 0] });
  if (b.detail) {
    // slots on the 4 diagonal facets + the two sides: staggered trapezoids
    const n = Math.floor((len - 1.0) / 1.45);
    for (let i = 0; i < n; i++) {
      const u = u0 + 0.8 + i * 1.45;
      for (const fa of [0, 1, 3, 4, 5, 7]) {
        const a = fa * Math.PI / 4;
        const rr = r * Math.cos(Math.PI / 8) + 0.005;
        b.add('dark', box(0.04, r * 0.36, (fa % 2 ? 0.7 : 0.95), { r: 0.04 }), { p: [Math.cos(a) * rr, yc + Math.sin(a) * rr * (o.sy ?? 1.0), -(u + (i % 2) * 0.12)], r: [0, 0, a / DEG] });
      }
    }
  }
  if (o.rail !== false) rail(b, mat, u0 + 0.1, len - 0.2, yc + r * (o.sy ?? 1.0) * Math.cos(Math.PI / 8) - 0.02, { w: 0.8 });
}

// ---- moulded lettering + maker marks ------------------------------------------------------------
// 3x5 block font (rows top->bottom, '#' = raised). Original lettering for moulded / stamped text.
const FONT = {
  A: ['.#.', '#.#', '###', '#.#', '#.#'], C: ['###', '#..', '#..', '#..', '###'], D: ['##.', '#.#', '#.#', '#.#', '##.'],
  E: ['###', '#..', '##.', '#..', '###'], K: ['#.#', '#.#', '##.', '#.#', '#.#'], L: ['#..', '#..', '#..', '#..', '###'],
  P: ['##.', '#.#', '##.', '#..', '#..'], R: ['##.', '#.#', '##.', '#.#', '#.#'], S: ['###', '#..', '###', '..#', '###'],
  T: ['###', '.#.', '.#.', '.#.', '.#.'], W: ['#.#', '#.#', '#.#', '###', '#.#'], '-': ['...', '...', '###', '...', '...'],
  3: ['###', '..#', '.##', '..#', '###'], 6: ['###', '#..', '###', '#.#', '###'], 7: ['###', '..#', '.#.', '.#.', '.#.'], 9: ['###', '#.#', '###', '..#', '###'],
  ' ': ['...', '...', '...', '...', '...'],
};
/**
 * Raised moulded text on a flank facing +X (s = 1) or -X (s = -1). u0 = start (text reads toward
 * the muzzle on the left flank), v = baseline, px = pixel size. Horizontal runs are merged.
 */
export function moulded(b, mat, text, x, u0, v, px = 0.06, s = -1, depth = 0.035) {
  if (!b.detail) return;
  // seen from -X the muzzle is on the viewer's left, so left-flank text advances toward -u
  const dir = s < 0 ? -1 : 1;
  let u = u0;
  for (const ch of String(text).toUpperCase()) {
    const g = FONT[ch] || FONT[' '];
    for (let r = 0; r < 5; r++) {
      let c = 0;
      while (c < 3) {
        if (g[r][c] !== '#') { c++; continue; }
        let e = c; while (e < 3 && g[r][e] === '#') e++;
        const len = (e - c) * px;
        // left flank: text reads toward -Z (muzzle), so columns advance in +u
        const uc = u + dir * (c * px + len / 2);
        b.add(mat, box(depth, px * 0.92, len - px * 0.08, { r: 0, cseg: 1 }), { p: [x + s * depth / 2, v + (4 - r) * px, -uc] });
        c = e;
      }
    }
    u += dir * 4 * px;
  }
}
/** Kestrel maker's mark: a stylised falcon head (beak toward the muzzle) in a raised hexagon. */
export function kestrelMark(b, mat, x, u, v, size = 0.45, s = -1) {
  if (!b.detail) return;
  const P = (pts) => pts.map((p) => [u + p[0] * size, v + p[1] * size]);
  const hex = [], inner = [];
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + Math.PI / 6; hex.push([Math.cos(a), Math.sin(a)]); inner.push([Math.cos(a) * 0.8, Math.sin(a) * 0.8]); }
  const o = { x: x + s * 0.015, bevel: 0.008 };
  b.add(mat, side(P(hex), 0.03, { ...o, holes: [P(inner)] }));
  b.add(mat, side(P([[-0.55, -0.2], [0.15, 0.45], [0.6, 0.12], [0.22, -0.02], [0.05, -0.5]]), 0.03, { ...o, r: 0.02 }));
  b.add(mat, side(P([[0.0, -0.1], [0.12, -0.1], [0.02, -0.6], [-0.1, -0.6]]), 0.03, o));
}

// ---- small hardware -------------------------------------------------------------------------------
export function screws(b, list, r = 0.08, mat = 'steel') { if (b.detail) for (const [p, dir] of list) G.screw(b, mat, p, r, dir); }
export function rivets(b, list, r = 0.09, mat = 'steel') { if (b.detail) for (const [p, d] of list) G.rivet(b, mat, p, r, d); }
/** Sling loop / QD swivel. */
export function swivel(b, mat, p, r = [0, 90, 0], size = 0.32) { if (b.detail) G.slingLoop(b, mat, p, r, size); }
/** Cylinder bolt knob with a stem on the right side (Raider / Ondra). */
export function knob(b, mat, p, r = 0.22, stem = 0.5) {
  b.add(mat, cyl(0.07, 0.07, stem, 8, { axis: 'x' }), { p: [p[0] - stem / 2, p[1], p[2]] });
  b.add(mat, lathe([[0.001, 0], [r * 0.8, 0.02], [r, 0.15], [r, 0.38], [r * 0.7, 0.48], [0.001, 0.5]], 12), { p: [p[0], p[1], p[2]], r: [0, -90, 0] });
}

export { DEG };
