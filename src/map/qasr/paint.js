// Qasr surface paint: the per-vertex `paint` attribute (vec4) TextureLib reads when a material
// has opts.paint. R = reveal the layer material (plaster worn through to brick, sand into
// paving joints), G = dust / sand drift, B = grime / soot, A = wetness. Every channel fills
// a surface's joints and low spots first, so smooth per-vertex gradients still break up
// convincingly. Floor heights come from a coarse raster of the region footprints, so wall
// paint knows how high above its own street a vertex is.
import { noise } from '../kit.js';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Material options for the kit (TextureLib.material extras), per base key. */
export const MAT_OPTS = {
  plaster_white: { paint: true, grime: true, layer: 'brick_tan' },
  plaster_wall: { paint: true, grime: true, layer: 'stone_wall' },
  limewash: { paint: true, grime: true, layer: 'brick_tan' },
  ochre_plaster: { paint: true, grime: true, layer: 'adobe' },
  adobe: { paint: true, grime: true },
  stone_block: { paint: true, grime: true },
  stone_wall: { paint: true, grime: true },
  paving_setts: { paint: true, grime: true, layer: { key: 'cobblestone', soft: 0.42 } },   // feathered reveal, never a hard-edged patch
  cobblestone: { paint: true, grime: true, layer: { key: 'paving_setts', soft: 0.42 } },   // feathered reveal, never a hard-edged patch
  flagstone: { paint: true, grime: true, layer: { key: 'cobblestone', soft: 0.42 } },   // feathered reveal, never a hard-edged patch
  gravel: { paint: true, layer: 'sand_floor' },
  concrete_floor: { paint: true, grime: true },
  polished_stone: { paint: true },
};

// doorways of the covered spaces (sand gets tracked in from the street)
const DOORS = [[1600, -220], [1550, 520], [1125, 125], [-1125, 850], [-1250, 975]];

// worn lanes: where traffic runs, the stone is swept clean (less dust and grime in the joints)
const LANES = [
  [[-1610, -100], [-1560, 60], [-1500, 200], [-1575, 420], [-1575, 480]], [[-1000, 60], [-1200, 120], [-1300, 200]],
  [[0, 1450], [-205, 1200], [-205, 1100]], [[0, 1450], [-450, 1380], [-560, 1375]], [[0, 1450], [420, 1270], [560, 1250]],
  [[-1330, -950], [-1480, -720], [-1600, -450], [-1610, -260]],
  [[220, -850], [100, -500], [-100, -100], [-200, 250]], [[1600, -950], [1600, -240]], [[-1330, -1950], [-1330, -1100]], [[1250, -1950], [1250, -1250]],
];
function laneDist(x, y) {
  let best = Infinity;
  for (const L of LANES) for (let i = 0; i < L.length - 1; i++) {
    const [ax, ay] = L[i], [bx, by] = L[i + 1], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
    best = Math.min(best, Math.hypot(x - ax - dx * t, y - ay - dy * t));
  }
  return best;
}

export function makePainter(K) {
  // ---- floor raster: lowest walkable floor per 32u cell (+ whether it is roofed)
  const G = 32;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const R of K.regions) { x0 = Math.min(x0, R.minx); y0 = Math.min(y0, R.miny); x1 = Math.max(x1, R.maxx); y1 = Math.max(y1, R.maxy); }
  x0 -= 2 * G; y0 -= 2 * G;
  const nx = Math.ceil((x1 - x0) / G) + 4, ny = Math.ceil((y1 - y0) / G) + 4;
  const fz = new Float32Array(nx * ny).fill(NaN), roof = new Uint8Array(nx * ny);
  for (const R of K.regions) {
    const P = R.pts;
    // plane through the region (exact for flat and single-slope regions)
    let ax = 0, ay = 0, az = 0;
    for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; ax += (a.y - b.y) * (a.z + b.z); ay += (a.z - b.z) * (a.x + b.x); az += (a.x - b.x) * (a.y + b.y); }
    const zAt = Math.abs(az) > 1e-6 ? (x, y) => P[0].z - (ax * (x - P[0].x) + ay * (y - P[0].y)) / az : () => R.zmin;
    const i0 = Math.floor((R.minx - x0) / G), i1 = Math.ceil((R.maxx - x0) / G), j0 = Math.floor((R.miny - y0) / G), j1 = Math.ceil((R.maxy - y0) / G);
    for (let j = Math.max(0, j0); j <= Math.min(ny - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(nx - 1, i1); i++) {
      const x = x0 + (i + 0.5) * G, y = y0 + (j + 0.5) * G;
      let inside = false;
      for (let k = 0, m = P.length - 1; k < P.length; m = k++) {
        const a = P[k], b = P[m];
        if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) inside = !inside;
      }
      if (!inside) continue;
      const c = j * nx + i, z = zAt(x, y);
      if (Number.isNaN(fz[c]) || z < fz[c]) fz[c] = z;
      if (R.ceil != null) roof[c] = 1;
    }
  }
  /** Highest floor at or below z within ~2 cells of (x, y); NaN if none. */
  const floorNear = (x, y, z) => {
    const ci = Math.floor((x - x0) / G), cj = Math.floor((y - y0) / G);
    let best = NaN, ind = 0;
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
      const i = ci + di, j = cj + dj;
      if (i < 0 || j < 0 || i >= nx || j >= ny) continue;
      const v = fz[j * nx + i];
      if (Number.isNaN(v) || v > z + 2) continue;
      if (Number.isNaN(best) || v > best) { best = v; ind = roof[j * nx + i]; }
    }
    return [best, ind];
  };
  // the broken water main in Dye Alley wets the floor around it
  const wetAt = (x, y, z) => {
    if (x < 950 || x > 1110 || y < -620 || y > -40 || z > 90) return 0;
    const d = Math.hypot((x - 1050) / 70, (y - 330 * -1) / 190);
    return clamp01(1.05 - d) * (0.6 + 0.4 * noise(x / 60, y / 60, 2.2));
  };

  return (x, y, z, nx_, ny_, nz_, spec) => {
    // roofs and wall copings: clean limewash with a little dust (they fill the elevated views)
    if (nz_ > 0.55 && /^(plaster|limewash|ochre)/.test(spec)) return [0, 0.25 * noise(x / 300, y / 300, 4), 0.04, 0];
    const n1 = noise(x / 150 + 7, y / 150, z / 110), n2 = noise(x / 47 + 3, y / 47, z / 41 + 5);
    if (nz_ > 0.55) {
      const [, inRoof] = floorNear(x, y, z + 1);
      if (inRoof) {
        // covered floors (souk, loggia): grime packed into the joints, sand tracked in at the
        // doors, a damp streak on the side toward the burst pipe
        let dd = Infinity;
        for (const [dx, dy] of DOORS) dd = Math.min(dd, Math.hypot(x - dx, y - dy));
        const dust = clamp01(smooth(260, 30, dd) * 0.85 + 0.12 * n2);
        const grime = clamp01(0.38 + 0.35 * (n1 - 0.5) + 0.25 * smooth(0.55, 0.8, n2));
        const wet = x > 1140 && x < 1330 && y > -200 && y < 500 ? smooth(1330, 1160, x) * (0.35 + 0.5 * noise(x / 70, y / 70, 9)) : 0;
        return [smooth(0.62, 0.85, n1) * 0.4, dust, grime, clamp01(wet)];
      }
      // open floors: patchy dust, sand into the joints, a little grime
      // sand settles in every joint (G fills the low areas first), heavier in drifts
      const worn = smooth(70, 20, laneDist(x, y));
      const dust = clamp01((0.4 + 1.1 * (noise(x / 380, y / 380, 1.3) - 0.45) + 0.25 * (n2 - 0.5)) * (1 - 0.75 * worn));
      const reveal = smooth(0.5, 0.78, n1) * 0.85 * (1 - 0.6 * worn);
      return [reveal, dust, 0.12 * n2 * (1 - worn), wetAt(x, y, z)];
    }
    if (nz_ < -0.55) return [0, 0, 0.25 * n2, 0];
    // walls: worn plaster patches (more near the feet), sand banked at the foot, grime above it
    const [f] = floorNear(x - nx_ * 40, y - ny_ * 40, z);
    const h = Number.isNaN(f) ? 200 : z - f;
    const reveal = smooth(0.58, 0.8, n1) * (0.45 + 0.55 * smooth(140, 0, h)) + smooth(0.75, 0.9, n2) * 0.25;
    const dust = smooth(34, 0, h) * 0.9 + 0.08 * n2;
    // the bottom metre (~40u) is splashed and scuffed, fading out by ~90u
    const grime = smooth(44, 0, h) * 0.55 + smooth(90, 0, h) * 0.25 + smooth(0.62, 0.86, n2) * 0.25;
    return [clamp01(reveal), clamp01(dust), clamp01(grime), wetAt(x, y, z) * smooth(60, 0, h)];
  };
}
