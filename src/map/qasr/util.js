// Qasr layout helpers. Everything is authored in SOURCE units (x east, y north, z up); the kit
// converts to Three space (x, z, -y) when it emits geometry.
import * as THREE from 'three';

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
/** z by linear ramp along y between (ya, za) and (yb, zb), clamped. */
export const zy = (pts, ya, za, yb, zb) => pts.map(([x, y]) => [x, y, za + (zb - za) * clamp((y - ya) / (yb - ya), 0, 1)]);
/** z by linear ramp along x between (xa, za) and (xb, zb), clamped. */
export const zx = (pts, xa, za, xb, zb) => pts.map(([x, y]) => [x, y, za + (zb - za) * clamp((x - xa) / (xb - xa), 0, 1)]);
export const zc = (pts, z) => pts.map(([x, y]) => [x, y, z]);
/** Source point -> Three vector. */
export const S = (x, y, z) => new THREE.Vector3(x, z, -y);
/** Zone (CONTRACT §6) from a Source-space box. */
export const zone = (name, x0, y0, z0, x1, y1, z1) => ({
  name,
  min: new THREE.Vector3(Math.min(x0, x1), Math.min(z0, z1), -Math.max(y0, y1)),
  max: new THREE.Vector3(Math.max(x0, x1), Math.max(z0, z1), -Math.min(y0, y1)),
});
/** Regular n-gon (Source xy) around c, radius r, first vertex at angle a0 (deg). */
export const ngon = (c, r, n = 8, a0 = 22.5) => {
  const P = [];
  for (let i = 0; i < n; i++) { const a = (a0 + i * 360 / n) * Math.PI / 180; P.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]); }
  return P;
};
/** Reverse a polygon if its Newell normal points away from n (so it is front-facing along n). */
export const orient = (P, n) => {
  let nx = 0, ny = 0, nz = 0;
  for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); }
  return nx * n[0] + ny * n[1] + nz * n[2] < 0 ? P.slice().reverse() : P;
};
/** Invisible player-clip wall standing on segment a->b from z0 to z1 (keeps players off parapets/roofs). */
export function clipWall(K, a, b, z0, z1, t = 8) {
  const x0 = Math.min(a[0], b[0]) - t / 2, x1 = Math.max(a[0], b[0]) + t / 2;
  const y0 = Math.min(a[1], b[1]) - t / 2, y1 = Math.max(a[1], b[1]) + t / 2;
  K.clip([x0, y0, z0], [x1, y1, z1]);
}

/** A far / small window pane (already wound to face its street): never a black slot. Picks,
 *  from a hash of its position (no RNG stream is touched), reflective glass with a dim room
 *  behind it (~70%) or closed painted shutters (~30%). `kit` may be a Kit or anything with poly(). */
const SHUT = [[0.34, 0.56, 0.82], [0.36, 0.64, 0.46], [0.82, 0.42, 0.28], [0.32, 0.68, 0.66], [0.95, 0.78, 0.46]];
export function winPane(kit, P, normal) {
  const h = Math.abs(Math.sin(P[0][0] * 12.9898 + P[0][1] * 78.233 + P[0][2] * 37.719) * 43758.5453) % 1;
  if (h < 0.3) return kit.poly('window_frame', P, { col: SHUT[Math.floor(h / 0.3 * SHUT.length) % SHUT.length], normal });
  return kit.poly('window_frame#glass', P, { col: 0.8 + (h - 0.3) * 0.7, normal });
}
