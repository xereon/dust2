// Qasr facade dressing: windows with frames/sills/painted shutters (blue / green / rust),
// iron balconies, street doors, shop shutters with awnings and invented shop signs, meter
// boxes, AC units, cables, climbing bougainvillea, laundry and the web of overhead wires.
// Runs after the kit has resolved every wall, walks them deterministically and places detail
// on the street faces.
import * as THREE from 'three';
import { rng } from '../../core/mathx.js';
import { winPane } from './util.js';
import { CALLOUTS } from './layout.js';
import { WEAR } from '../props/tex.js';

// where the fights happen: walls here carry more scars
const HOT = CALLOUTS.filter((c) => ['fountain_gate', 'a_court', 'loggia', 'gatehouse', 'plaza', 'tower', 'dyers', 'dye_alley', 'porch', 'spice', 'cit_steps', 'steps', 'caravan'].includes(c[0])).map((c) => [c[1], c[2], c[4], c[5]]);

const SHUTTER = ['shutterblue', 'shuttergreen', 'rust', 'shutterblue', 'teal', 'shuttergreen'];
const DOORPAINT = [null, 'shutterblue', 'teal', null, 'shuttergreen', 'rust'];
const SIGN_NAMES = ['epices', 'boulangerie', 'tissus', 'cafe', 'quincaillerie', 'poterie', 'coiffeur'];

/** True when any Source-space [x,y] point at height z lies inside a solid brush (props placed so far). */
function blocked(K, pts, z) {
  const B = K.col?.brushes; if (!B) return false;
  for (const [x, y] of pts) {
    const tx = x, ty = z, tz = -y; // Source -> Three
    for (const b of B) {
      if (!(b.contents & 1) || tx < b.min.x || tx > b.max.x || ty < b.min.y || ty > b.max.y || tz < b.min.z || tz > b.max.z) continue;
      if (b.planes.every((pl) => pl.n.x * tx + pl.n.y * ty + pl.n.z * tz <= pl.dist)) return true;
    }
  }
  return false;
}

export function decorate(K, walls) {
  const R = rng(0xd257);
  // bounds of the props placed so far (set dressing), Three space
  const propBoxes = [];
  for (const o of K.propRoot.children) {
    const n = o.userData?.prop;
    if (!n || n === 'wireSpan' || n === 'pipe' || n === 'clothLine') continue;
    const b = new THREE.Box3().setFromObject(o);
    if (b.isEmpty() || b.max.y - b.min.y > 900) continue;
    propBoxes.push(b);
  }
  const LOG = Array.isArray(globalThis.__decorLog) ? globalThis.__decorLog : null;
  if (LOG) globalThis.__walls = walls;
  const heroes = (K.heroDecor || []).map((h) => ({ ...h, done: false }));
  let nWear = 0, nScar = 0;
  const outdoorMat = (w) => w.R.ceil == null && !/^(polished|zellige|tile)/.test(w.R.o.mat || '');
  const wires = [];
  let nWin = 0, nDoor = 0, nLamp = 0;
  for (const w of walls) {
    if (w.header || !w.e || w.R.ceil != null || w.R.o.decor === false || w.R.o.stairOf || w.R.o.nav === false) continue;
    if ((w.thick ?? 64) < 40) continue;                         // low/thin walls: ledges, rails, parapets
    const L = Math.hypot(w.B.x - w.A.x, w.B.y - w.A.y);
    const zf = Math.max(w.zfA, w.zfB);
    const H = w.top - zf;
    if (L < 90 || H < 120) continue;
    const ux = (w.B.x - w.A.x) / L, uy = (w.B.y - w.A.y) / L;
    const mx = -w.nx, my = -w.ny;                              // into the street
    const yaw = Math.atan2(-w.nx, w.ny) * 180 / Math.PI;       // prop local +Z -> into the street
    const at = (d, off = 0) => [w.A.x + ux * d + mx * off, w.A.y + uy * d + my * off];
    const floorAt = (d) => w.zfA + (w.zfB - w.zfA) * (d / L);
    // FROZEN PLAN: the facade layout is a pure function of the wall and its seed. The plan
    // (occupancy `used` / `upper`) never sees the set dressing; props, climbers, shop shutters
    // and hero pieces only SUPPRESS the planned items they overlap (blk), at emission time.
    // Adding a prop, a curtain pass or a glass change therefore never reshuffles which windows
    // appear elsewhere on the facade.
    const seed = Math.abs(Math.round(w.A.x * 7 + w.A.y * 13 + w.top));
    const r = rng(seed);
    const style = SHUTTER[seed % SHUTTER.length];
    const used = [];
    const free = (d, half) => used.every(([a, b]) => d + half < a || d - half > b);
    const take = (d, half) => used.push([d - half, d + half]);
    const nd = K.noDecor || [];
    // upper-wall plan occupancy, separate from the street level: [d0, d1, z0, z1]
    const upper = [];
    const freeUp = (d, half, z0, z1) => upper.every(([a, b, c, e]) => d + half < a || d - half > b || z1 < c || z0 > e);
    const takeUp = (d, half, z0, z1) => upper.push([d - half, d + half, z0, z1]);
    // blockers (suppress only): [d0, d1, z0, z1]
    const blk = [];
    const block = (d, half, z0, z1) => blk.push([d - half, d + half, z0, z1]);
    const hit = (bx) => blk.some(([a, b, c, e]) => !(bx[1] < a || bx[0] > b || bx[3] < c || bx[2] > e));
    const emit = [], doorSpans = [];
    const later = (box, fn) => emit.push({ box, fn });
    for (const b of propBoxes) {
      const cx = (b.min.x + b.max.x) / 2, cy = -(b.min.z + b.max.z) / 2;
      const off = (cx - w.A.x) * mx + (cy - w.A.y) * my;
      if (off < -20 || off > 70) continue;
      const t = (cx - w.A.x) * ux + (cy - w.A.y) * uy;
      const half = Math.max(Math.abs(ux) * (b.max.x - b.min.x), Math.abs(uy) * (b.max.z - b.min.z)) / 2 + 8;
      if (t + half < 0 || t - half > L) continue;
      block(t, half, b.min.y - 10, b.max.y + 10);
    }
    for (const [bx, by, bw] of nd) {
      const t = (bx - w.A.x) * ux + (by - w.A.y) * uy, off = Math.abs((bx - w.A.x) * -uy + (by - w.A.y) * ux);
      if (off < 20 && t > -bw && t < L + bw) block(t, bw, -1e4, 1e4);
    }
    for (const [bx, by, bw] of K.planReserve || []) {
      const t = (bx - w.A.x) * ux + (by - w.A.y) * uy, off = Math.abs((bx - w.A.x) * -uy + (by - w.A.y) * ux);
      if (off < 20 && t > -bw && t < L + bw) takeUp(t, bw, -1e4, 1e4);
    }
    // hero pieces framed by poses: placed exactly, never planned away; they block the plan
    for (const h of heroes) {
      if (h.done) continue;
      const t = (h.x - w.A.x) * ux + (h.y - w.A.y) * uy, off = (h.x - w.A.x) * mx + (h.y - w.A.y) * my;
      if (Math.abs(off) > 12 || t < 20 || t > L - 20) continue;
      h.done = true;
      const z = floorAt(t) + (h.z ?? 56);
      const hw = (h.ww ?? 40) / 2;
      if (h.kind === 'drift') { drift(K, at, t + h.drift[0], t + h.drift[1], h.drift[2], h.drift[3], floorAt, mx, my); if (LOG) LOG.push({ k: 'hero', x: h.x, y: h.y }); continue; }
      if (h.kind === 'ac') {
        const [px, py] = at(t); K.prop('acUnit', [], [px, py, z], yaw); block(t, 26, z - 12, z + 50);
        continue;
      }
      if (h.surround) {
        // a deep plaster block standing proud of the wall with the window recessed into it
        const sd = h.surround, sw = hw + 22;
        K.slab(at(t - sw, sd / 2), at(t + sw, sd / 2), z - 22, z + (h.wh ?? 52) + 20, sd, w.mat || 'plaster_white', { col: false, color: 0.93 });
        window_(K, w, at(t, sd), ux, uy, mx, my, z, h.ww ?? 40, h.wh ?? 52, yaw, h.shutters ?? null, null, !!h.bars);
      } else window_(K, w, at(t), ux, uy, mx, my, z, h.ww ?? 40, h.wh ?? 52, yaw, h.shutters ?? null, null, !!h.bars);
      if (h.drift) drift(K, at, t + h.drift[0], t + h.drift[1], h.drift[2] ?? 34, h.drift[3] ?? 22, floorAt, mx, my);
      block(t, hw + 30, z - 40, z + (h.wh ?? 52) + 40);
      take(t, hw + 24);
      nWin++;
      if (LOG) LOG.push({ k: 'hero', x: h.x | 0, y: h.y | 0, z: z | 0 });
    }

    // ---- street door (one per longer wall, sometimes)
    if (L > 220 && H > 150 && r() < 0.42) {
      const d = 90 + r() * (L - 180);
      const wd = r() < 0.5 ? 64 : 80, hd = 104;
      const z = floorAt(d);
      if (Math.abs(w.zfB - w.zfA) / L < 0.08 && !blocked(K, [at(d, 30), at(d, 56), at(d - wd / 2, 40), at(d + wd / 2, 40)], z + 40)) {
        const aw = r() < 0.45, awc = aw ? (r() < 0.5 ? 'teal' : 'stripe') : null;
        take(d, wd / 2 + 24);
        doorSpans.push([d - wd / 2 - 8, d + wd / 2 + 8, z - 4, z + hd + 50]);
        later(null, () => {   // doors are never suppressed (the brush test above already cleared them)
          const [px, py] = at(d, 3);   // leaves sit at the frame's centre plane: keep them proud of the wall face
          K.prop('doubleDoor', [wd, hd, 0, { depth: 12, paint: DOORPAINT[seed % DOORPAINT.length], seed: seed % 7 }], [px, py, z], yaw);
          K.slab(at(d - wd / 2 - 6, 9), at(d + wd / 2 + 6, 9), z - 2, z + 5, 18, 'stone_block', { col: false, color: 0.9 });
          nDoor++;
          if (aw) { const [ax, ay] = at(d); K.prop('awning', [wd + 40, 36, { color: awc }], [ax, ay, z + hd + 16], yaw); }
        });
      }
    }
    // ---- windows on upper storeys
    const storeys = [];
    if (H > 200) storeys.push(150);
    if (H > 320) storeys.push(270);
    if (H > 440) storeys.push(390);
    const arched = w.R.o.windows === 'arched';
    for (const zr of storeys) {
      const n = Math.floor((L - 80) / (arched ? 105 : 150));
      for (let k = 0; k < n; k++) {
        if (r() > (arched ? 0.95 : 0.78)) continue;
        const d = 60 + (k + 0.5) * ((L - 120) / n);
        if (!free(d, 30) || !freeUp(d, 30, zf + zr - 20, zf + zr + 80)) continue;
        const ww = 34 + Math.round(r() * 3) * 4, wh = 52 + Math.round(r() * 3) * 4;
        const z = zf + zr;
        if (z + wh > w.top - 24) continue;
        const sh = r() < 0.7 ? style : null;
        if (sh && !arched) r();
        takeUp(d, ww / 2 + 8, z - 30, z + wh + 30);
        const bal = !(zr > 300 || r() > 0.62);
        const bw = ww + 28;
        later([d - (bal ? bw : ww) / 2 - 4, d + (bal ? bw : ww) / 2 + 4, z - (bal ? 26 : 8), z + wh + 10], () => {
          window_(K, w, at(d), ux, uy, mx, my, z, ww, wh, yaw, sh, null, false, arched);
          nWin++;
          if (LOG) LOG.push({ k: 'win', x: at(d)[0] | 0, y: at(d)[1] | 0, z: z | 0 });
          if (!bal) return;
          // small balcony: stone slab on two corbels with an iron railing
          const bd = 22;
          const a = at(d - bw / 2, 0), b = at(d + bw / 2, 0);
          K.slab(a, b, z - 12, z - 5, bd * 2, 'stone_block', { col: false, color: 0.92 });
          for (const f of [-0.35, 0.35]) K.slab(at(d + bw * f - 3, 0), at(d + bw * f + 3, 0), z - 26, z - 12, bd * 1.6, 'stone_block', { col: false, color: 0.85 });
          K.slab(at(d - bw / 2, bd - 1), at(d + bw / 2, bd - 1), z - 5, z + 26, 1.5, 'metal_grate', { col: false });
          for (const e of [-1, 1]) K.slab(at(d + e * bw / 2, 0.5), at(d + e * bw / 2, bd), z - 5, z + 26, 1.5, 'metal_grate', { col: false });
          (K.balconies ||= []).push({ a: at(d - bw / 2 + 12, bd * 0.55), b: at(d + bw / 2 - 12, bd * 0.55), z: z - 5, yaw });
        });
      }
    }
    // ---- ground-floor barred window, lamp, meter box, AC
    if (L > 160 && r() < 0.35) {
      const d = 50 + r() * (L - 100);
      if (free(d, 30)) {
        const z = floorAt(d) + 56;
        take(d, 30);
        later([d - 22, d + 22, z - 10, z + 58], () => { window_(K, w, at(d), ux, uy, mx, my, z, 36, 48, yaw, null, null, true); nWin++; if (LOG) LOG.push({ k: 'bar', x: at(d)[0] | 0, y: at(d)[1] | 0, z: z | 0 }); });
      }
    }
    // ---- roller-shuttered shop front at street level
    if (L > 200 && H > 150 && r() < 0.32) {
      const d = 70 + r() * (L - 140);
      const z = floorAt(d), sw = r() < 0.5 ? 88 : 104;
      if (free(d, sw / 2 + 10) && Math.abs(w.zfB - w.zfA) / L < 0.08 && !blocked(K, [at(d, 24), at(d - sw / 2, 24), at(d + sw / 2, 24)], z + 40)) {
        const half = r() < 0.25 ? 0.35 : 0, col = r() < 0.5 ? 'grey' : 'teal';
        take(d, sw / 2 + 10);
        const aw = r() < 0.6, sg = r() < 0.55;
        if (!hit([d - sw / 2, d + sw / 2, z, z + 140])) {
          const [px, py] = at(d);
          K.prop('shopShutter', [sw, 100, half, col], [px, py, z], yaw);
          if (aw) K.prop('awning', [sw + 30, 34, { color: 'stripe', stripe: ['madder', 'indigo', 'saffron', 'shuttergreen'][seed % 4] }], [px, py, z + 132], yaw);
          if (sg) K.prop('shopSign', [SIGN_NAMES[(seed >> 2) % SIGN_NAMES.length], 76], [px, py, z + 142], yaw);
          block(d, sw / 2 + 16, z, z + 200);   // shutter box, awning and sign above it
        }
      }
    }
    // ---- wall lamps (one or two per wall)
    for (let q = 0; q < (L > 360 ? 2 : 1); q++) {
      if (!(L > 120 && H > 170 && r() < 0.18)) continue;
      const d = 40 + r() * (L - 80);
      if (free(d, 16)) { const z = floorAt(d) + 150; take(d, 16); later([d - 10, d + 10, z - 10, z + 40], () => { const [px, py] = at(d); K.prop('lamp', [], [px, py, z], yaw); nLamp++; }); }
    }
    // ---- street sign plate
    if (L > 160 && H > 160 && r() < 0.14) {
      const d = 50 + r() * (L - 100);
      if (free(d, 34)) { sign(K, at, d, floorAt(d) + 112 + r() * 20, mx, my, r); take(d, 34); }
    }
    // ---- satellite dish on a wall bracket high up
    if (H > 260 && L > 140 && r() < 0.22) {
      const d = 40 + r() * (L - 80);
      if (free(d, 20) && freeUp(d, 30, w.top - 120, w.top)) { const z = w.top - 60 - r() * 40; take(d, 20); takeUp(d, 30, w.top - 120, w.top); later([d - 22, d + 22, z - 10, z + 40], () => { const [px, py] = at(d); K.prop('satelliteDish', [], [px, py, z], yaw); }); }
    }
    if (L > 120 && r() < 0.3) {
      const d = 40 + r() * (L - 80);
      if (free(d, 14)) {
        const box = r() < 0.5 ? 'meterBox' : 'electricBox';
        const z = floorAt(d) + (r() < 0.5 ? 40 : 56);
        take(d, 14);
        later([d - 10, d + 10, z, z + 30], () => {
          const [px, py] = at(d);
          K.prop(box, [], [px, py, z], yaw);
          if (box === 'electricBox') K.emitter('amb_powerbox', [px, py, floorAt(d) + 70], 500);
        });
      }
    }
    if (L > 140 && H > 230 && r() < 0.4) {
      const d = 50 + r() * (L - 100);
      if (free(d, 24) && freeUp(d, 24, zf + 180, zf + 260)) { const z = zf + 190 + r() * 40; take(d, 24); takeUp(d, 24, zf + 180, zf + 260); later([d - 22, d + 22, z - 4, z + 40], () => { const [px, py] = at(d); K.prop('acUnit', [], [px, py, z], yaw); }); }
    }
    // ---- timber roof beams (vigas) poking out under the coping
    if (H > 200 && L > 120 && r() < 0.22) {
      const zb = w.top - 26 - r() * 8;
      for (let d = 30; d < L - 30; d += 44 + r() * 6) {
        const [px, py] = at(d, 0);
        const bx = px + mx * 14, by = py + my * 14;
        K.slab([px - mx * 4, py - my * 4], [bx, by], zb, zb + 7, 7, 'wood_planks', { col: false, color: 0.75 });
      }
    }
    // ---- street clutter at the foot of the wall
    if (L > 180 && r() < 0.28) {
      const d = 60 + r() * (L - 120);
      if (free(d, 30)) {
        const k = r();
        const [px, py] = at(d, 18);
        const z = floorAt(d);
        const v = r(), a2 = (k >= 0.75 && k < 0.87) ? 0 : r();   // same draws as the old inline calls
        later([d - 24, d + 24, z, z + 40], () => {
          if (k < 0.25) K.prop('urn', [Math.floor(v * 3)], [px, py, z], a2 * 360);
          else if (k < 0.45) K.prop('plant', [Math.floor(v * 3)], [px, py, z], a2 * 360);
          else if (k < 0.6) K.prop('tyreStack', [2 + Math.floor(v * 3)], [px, py, z], a2 * 360);
          else if (k < 0.75) K.prop('rubble', [18 + v * 14], [px, py, z], a2 * 360);
          else if (k < 0.87) K.prop('pallet', [48, 40], [px, py, z], yaw + (v - 0.5) * 20);
          else K.prop('jerrycan', [Math.floor(v * 2)], [px, py, z], a2 * 360);
        });
        take(d, 30);
      }
    }
    // climbing bougainvillea on some street walls
    if (L > 200 && H > 200 && r() < 0.16) {
      const d = 80 + r() * (L - 160);
      if (free(d, 50)) { const bw = 100 + r() * 80, bh = 150 + r() * 90; const [px, py] = at(d); K.prop('bougainvillea', [bw, bh, seed % 17], [px, py, floorAt(d)], yaw); take(d, 50); block(d, bw / 2 + 10, zf, zf + bh + 30); }
    }
    // ---- bay infill: every ~150u bay at street level and on the first storey gets something
    // (a window, a vent, an AC unit, a downpipe or a meter box), so no facade reads blank
    {
      const rows = [];
      if (H > 230) rows.push({ z: zf + 150, kind: 'storey' });
      if (H > 350) rows.push({ z: zf + 270, kind: 'storey2' });
      rows.push({ z: zf, kind: 'street' });
      for (const row of rows) {
        let last = -999;
        const occ = [];
        const ok = (d, hw) => occ.every(([a2, b2]) => d + hw < a2 || d - hw > b2);
        for (let d = 36; d < L - 36; d += 30) {
          if (d - last < 110 + r() * 40) continue;
          if (row.kind !== 'street' && !freeUp(d, 26, row.z - 20, row.z + 80)) continue;
          if (row.kind === 'street' && !free(d, 10)) continue;
          if (!ok(d, 24)) continue;
          const k = r();
          if (row.kind === 'storey' || row.kind === 'storey2') {
            if (row.z + 60 > w.top - 24) break;
            if (k < 0.66) {
              const dd = d + (r() - 0.5) * 16, zz = row.z + Math.round((r() - 0.5) * 3) * 8;
              const ww = 30 + Math.floor(r() * 4) * 4, wh = 46 + Math.floor(r() * 4) * 5;
              const sh = r() < 0.45 ? style : null, bars = r() < 0.12;
              if (sh && !bars) r();
              later([dd - ww / 2 - 4, dd + ww / 2 + 4, zz - 8, zz + wh + 10], () => { window_(K, w, at(dd), ux, uy, mx, my, zz, ww, wh, yaw, sh, null, bars); nWin++; if (LOG) LOG.push({ k: 'inf', x: at(dd)[0] | 0, y: at(dd)[1] | 0, z: zz | 0 }); });
            } else if (k < 0.76) { const z = row.z + 8; later([d - 22, d + 22, z - 4, z + 40], () => { const [px, py] = at(d); K.prop('acUnit', [], [px, py, z], yaw); }); }
            else { const z = row.z + 20; later([d - 8, d + 8, z, z + 10], () => vent(K, at, d, z, mx, my)); }
            takeUp(d, 22, row.z - 20, row.z + 80);
          } else {
            const zz = floorAt(d);
            if (k < 0.3) later([d - 3, d + 3, zz, zz + 260], () => downpipe(K, at(d, 3), zz, Math.min(w.top - 8, zz + 260), 1.8));
            else if (k < 0.55) { const z = zz + 18 + r() * 40; later([d - 8, d + 8, z, z + 10], () => vent(K, at, d, z, mx, my)); }
            else if (k < 0.75) later([d - 8, d + 8, zz + 44, zz + 70], () => { const [px, py] = at(d); K.prop('meterBox', [], [px, py, zz + 44], yaw); });
            else later([d - 2, d + 2, zz + 50, zz + 300], () => downpipe(K, at(d, 1.2), zz + 50, Math.min(w.top - 30, zz + 300), 0.7));
            take(d, 8);
          }
          occ.push([d - 24, d + 24]);
          last = d;
        }
      }
      // a cable run along the wall under the cornice
      if (H > 200 && L > 200 && r() < 0.6) {
        const zc = w.top - 40 - r() * 30;
        const [ax, ay] = at(10, 1.5), [bx, by] = at(L - 10, 1.5);
        K.slab([ax, ay], [bx, by], zc, zc + 1.2, 1.2, 'metal_beam', { col: false, color: 0.25 });
      }
    }
    // emit the plan: anything overlapping a blocker (prop, climber, shop front, hero) is dropped
    const placed = doorSpans.slice();
    for (const e of emit) if (!e.box || !hit(e.box)) { e.fn(); if (e.box) placed.push(e.box); }
    // ---- street wear: bullet scars, chipped plaster, torn posters, a tag or a crack web at
    // head height on ~1 in 4 street walls (3 in 4 around the fights). Own stream, placed only
    // in gaps the plan left, so it never moves a window or a door.
    if (K.flags?.clutter !== false && outdoorMat(w) && H > 150 && L > 100) {
      const rw = rng(((seed + 7) * 2654435761 + 0x77ea) >>> 0);
      const mxp = (w.A.x + w.B.x) / 2, myp = (w.A.y + w.B.y) / 2;
      const hot = HOT.some(([x0, y0, x1, y1]) => mxp > x0 - 120 && mxp < x1 + 120 && myp > y0 - 120 && myp < y1 + 120);
      if (rw() < (hot ? 0.75 : 0.27)) {
        const n = 1 + Math.floor(rw() * (hot ? 3 : 2));
        for (let q = 0, tries = 0; q < n && tries < n * 4; tries++) {
          const k = rw(), d = 30 + rw() * (L - 60), zz = floorAt(d), j = rw(), rot0 = rw();
          let cell, ww, hh, z, rot = 0;
          const scar = (hot && k < 0.55) || k < 0.28;
          if (scar) { cell = WEAR.bullets[Math.floor(j * 3)]; ww = hh = Math.round(26 + rot0 * 22); z = zz + 40 + j * 75; rot = Math.round(rot0 * 24) * 15; }
          else if (k < 0.56) { cell = [WEAR.brick, WEAR.stone, WEAR.flake][Math.floor(j * 3)]; ww = Math.round(40 + rot0 * 50); hh = Math.round(ww * (0.6 + 0.3 * j)); z = zz + 24 + j * 100; }
          else if (k < 0.82) { cell = WEAR.poster[Math.floor(j * 3)] + (rot0 < 0.25 ? 9 - WEAR.poster[Math.floor(j * 3)] : 0); ww = Math.round(30 + rot0 * 8); hh = Math.round(ww * 1.4); z = zz + 66 + j * 34; rot = Math.round((rot0 - 0.5) * 8); }
          else if (k < 0.92) { cell = WEAR.tag; ww = Math.round(60 + rot0 * 30); hh = Math.round(ww * 0.5); z = zz + 45 + j * 40; }
          else { cell = WEAR.crack; ww = hh = Math.round(50 + rot0 * 40); z = zz + 30 + j * 80; rot = Math.round(rot0 * 24) * 15; }
          const box = [d - ww / 2, d + ww / 2, z, z + hh];
          if (z + hh > w.top - 20 || box[0] < 4 || box[1] > L - 4) continue;
          if (hit(box) || placed.some((b) => !(box[1] < b[0] || box[0] > b[1] || box[3] < b[2] || box[2] > b[3]))) continue;
          const [px, py] = at(d);
          K.prop('wear', [cell, ww, hh, false, rot], [px, py, z], yaw, null, { noCol: true });
          placed.push(box); nWear++; q++; if (scar) nScar++;
        }
      }
    }
    // ---- sand drifted against the wall foot, stones and litter (outdoor street walls only)
    if (!/^(polished|zellige|tile)/.test(w.R.o.mat || '')) {
      let d = 20 + r() * 60;
      while (d < L - 60) {
        const len = 60 + r() * 160, dep = 20 + r() * 22, hgt = 10 + r() * 16;
        if (d + len > L - 10) break;
        drift(K, at, d, d + len, dep, hgt, floorAt, mx, my);
        d += len + 40 + r() * 140;
      }
      for (let q = 0; q < L / 120; q++) {
        const dd = 20 + r() * (L - 40);
        const [px, py] = at(dd, 5 + r() * 26);   // hugging the wall foot, in the drifts
        const z = floorAt(dd) + 0.4;
        if (r() < 0.5) for (let j = 0; j < 3; j++) { const s2 = 3 + r() * 6; K.obox([px + (r() - 0.5) * 20, py + (r() - 0.5) * 20, z - 2.5], [s2 * 1.3, s2, s2 * 0.6], r() * 90, 'stone_block', { col: false, color: 0.95 + r() * 0.12 }); }
        else litter(K, px, py, z, r);
      }
    }
    // wire anchor candidates
    if (H > 150 && L > 100) wires.push({ w, L, ux, uy, mx, my });
  }
  if (LOG) for (const h of heroes) if (!h.done) LOG.push({ k: 'hero-unplaced', ...h });

  // ---- overhead wires across streets
  let nWire = 0;
  const segs = walls.filter((w) => !w.header && w.e);
  for (const c of wires) {
    if (nWire > 70) break;
    if (R() > 0.45) continue;
    const d = c.L * (0.25 + 0.5 * R());
    const px = c.w.A.x + c.ux * d, py = c.w.A.y + c.uy * d;
    let best = null;
    for (const s of segs) {
      if (s === c.w) continue;
      const t = raySeg(px + c.mx * 2, py + c.my * 2, c.mx, c.my, s.A.x, s.A.y, s.B.x, s.B.y);
      if (t && (!best || t.t < best.t)) best = { ...t, s };
    }
    if (!best || best.t < 160 || best.t > 1100) continue;
    const z = Math.min(c.w.top, best.s.top) - 22 - R() * 30;
    const qz = best.s.zfA + (best.s.zfB - best.s.zfA) * best.u;
    if (z - Math.max(c.w.zfA, c.w.zfB, qz) < 150) continue;
    const a = [px, z, -py], b = [px + c.mx * best.t, z - 6 + R() * 12, -(py + c.my * best.t)];
    if (best.t < 420 && R() < 0.3) {
      // laundry line across a narrow street (prop runs along local x; rotate it onto the span)
      const mx2 = px + c.mx * best.t / 2, my2 = py + c.my * best.t / 2;
      K.prop('clothLine', [best.t - 8, 'laundry', 10, nWire], [mx2, my2, z - 10], Math.atan2(c.my, c.mx) * 180 / Math.PI);
      nWire++;
      continue;
    }
    K.prop('wireSpan', [a, b, 18 + best.t * 0.035], [0, 0, 0], 0);
    if (R() < 0.35) K.prop('wireSpan', [[a[0], a[1] - 9, a[2]], [b[0], b[1] - 11, b[2]], 22 + best.t * 0.04], [0, 0, 0], 0);
    nWire++;
  }
  K.decorStats = { windows: nWin, doors: nDoor, lamps: nLamp, wires: nWire, wear: nWear, scars: nScar };
}

/** Enamel street sign: dark blue plate with a white border, arrow and lettering bars. */
function sign(K, at, d, z, mx, my, r) {
  const W = 56 + Math.round(r() * 2) * 8, H = 16, dir = r() < 0.5 ? -1 : 1;
  const plate = r() < 0.75 ? [0.13, 0.22, 0.33] : [0.12, 0.3, 0.22];
  const P = (s, zz, off) => { const [x, y] = at(d + s, off); return [x, y, zz]; };
  const face = (pts, col, off) => K.poly('plaster_white#decal', faceToward(pts.map(([s, zz]) => P(s, zz, off)), mx, my), { col });
  // plate body (thin slab) + face
  K.slab([P(-W / 2, 0, 1.2)[0], P(-W / 2, 0, 1.2)[1]], [P(W / 2, 0, 1.2)[0], P(W / 2, 0, 1.2)[1]], z, z + H, 2.4, 'window_frame', { col: false, color: 0.3 });
  face([[-W / 2, z], [W / 2, z], [W / 2, z + H], [-W / 2, z + H]], [0.95, 0.94, 0.9], 2.5);
  face([[-W / 2 + 1.2, z + 1.2], [W / 2 - 1.2, z + 1.2], [W / 2 - 1.2, z + H - 1.2], [-W / 2 + 1.2, z + H - 1.2]], plate, 2.6);
  // arrow
  const ax = dir * (W / 2 - 12), zc = z + H / 2;
  face([[ax - 7 * dir, zc - 1], [ax + 3 * dir, zc - 1], [ax + 3 * dir, zc + 1], [ax - 7 * dir, zc + 1]].map((q) => dir < 0 ? q : q), [0.95, 0.94, 0.9], 2.7);
  face([[ax + 6 * dir, zc], [ax + 1 * dir, zc - 4.5], [ax + 1 * dir, zc + 4.5]], [0.95, 0.94, 0.9], 2.7);
  // lettering bars
  const x0 = dir < 0 ? -W / 2 + 6 : -W / 2 + 22, x1 = dir < 0 ? W / 2 - 22 : W / 2 - 6;
  face([[x0, zc + 1.5], [x1, zc + 1.5], [x1, zc + 4.5], [x0, zc + 4.5]], [0.92, 0.92, 0.88], 2.7);
  face([[x0 + 4, zc - 4.5], [x1 - 6, zc - 4.5], [x1 - 6, zc - 2.5], [x0 + 4, zc - 2.5]], [0.85, 0.85, 0.82], 2.7);
}

/** Recessed dark window with a timber frame, stone sill and (optionally) shutters or bars. */
export function window_(K, w, [px, py], ux, uy, mx, my, z, ww, wh, yaw, shutters, r, bars = false, arched = false) {
  const hw = ww / 2, o = 0.6;
  const P = (s, zz, off) => [px + ux * s + mx * off, py + uy * s + my * off, zz];
  if (arched) {
    // tall arched opening with a stone surround (Moorish hotel / CT buildings)
    const pane = [P(-hw, z, o), P(hw, z, o)];
    for (let i = 0; i <= 10; i++) { const a = Math.PI * i / 10; pane.push(P(hw * Math.cos(a), z + wh + hw * Math.sin(a), o)); }
    K.poly('window_frame#glass', faceToward(pane, mx, my), { col: 1.1 });
    for (let i = 0; i < 10; i++) {
      const a0 = Math.PI * i / 10, a1 = Math.PI * (i + 1) / 10, R0 = hw + 1, R1 = hw + 7;
      const q = [P(R0 * Math.cos(a0), z + wh + R0 * Math.sin(a0), 1.5), P(R1 * Math.cos(a0), z + wh + R1 * Math.sin(a0), 1.5),
        P(R1 * Math.cos(a1), z + wh + R1 * Math.sin(a1), 1.5), P(R0 * Math.cos(a1), z + wh + R0 * Math.sin(a1), 1.5)];
      K.poly('arch_stone', faceToward(q, mx, my), { col: 0.95 });
    }
    for (const sgn of [-1, 1]) K.slab(P(sgn * (hw + 1), 0, 1.2).slice(0, 2), P(sgn * (hw + 7), 0, 1.2).slice(0, 2), z, z + wh, 2.4, 'arch_stone', { col: false });
    const sa = P(-hw - 8, 0, 4), sb = P(hw + 8, 0, 4);
    K.slab([sa[0], sa[1]], [sb[0], sb[1]], z - 6, z, 8, 'stone_block', { col: false, color: 0.95 });
    if (shutters) K.prop('windowGrate', [ww, wh], P(0, z, 0.8), yaw);
    return;
  }
  // recessed opening: a reveal (jambs, head, deep sill) standing D proud of the wall face so
  // the glass sits back in shadow; reflective glass with a timber cross frame; shutters hung
  // on the reveal edge, open / half / closed, sometimes with louvres missing
  // own random stream: the wall's plan never sees window detail (the caller consumes the one
  // value the plan has always drawn for a shuttered window)
  const wr = rng((Math.abs(Math.round(px * 13 + py * 7 + z * 3)) | 0) + 1);
  const D = 9 + Math.round(wr() * 3), jw = 7;
  const wm = w.mat || 'plaster_white';
  for (const s of [-1, 1]) K.slab(P(s * (hw + jw / 2), 0, 0).slice(0, 2), P(s * (hw + jw / 2), 0, D).slice(0, 2), z - 2, z + wh + 2, jw, wm, { col: false, color: 0.86 });
  K.slab(P(-hw - jw, 0, D / 2).slice(0, 2), P(hw + jw, 0, D / 2).slice(0, 2), z + wh, z + wh + 9, D, wm, { col: false, color: 0.9 });
  K.slab(P(-hw - jw - 3, 0, (D + 4) / 2).slice(0, 2), P(hw + jw + 3, 0, (D + 4) / 2).slice(0, 2), z - 7, z, D + 4, 'stone_block', { col: false, color: 0.95 });
  // glass: the upper part catches the sky (Fresnel/env), the lower part shows a dim room;
  // about a third of the windows have a drawn curtain behind the glass
  const zm = z + wh * 0.55;
  K.poly('window_frame#glass', faceToward([P(-hw, zm, 0.8), P(hw, zm, 0.8), P(hw, z + wh, 0.8), P(-hw, z + wh, 0.8)], mx, my), { col: 1.25 });
  K.poly('window_frame#glass', faceToward([P(-hw, z, 0.8), P(hw, z, 0.8), P(hw, zm, 0.8), P(-hw, zm, 0.8)], mx, my), { col: (p) => 0.75 + 0.5 * ((p[2] - z) / (zm - z)) });
  const cv = wr();
  if (cv < 0.32) {
    const ccol = [[0.92, 0.88, 0.8], [0.7, 0.3, 0.26], [0.32, 0.44, 0.6], [0.86, 0.74, 0.46]][Math.floor(wr() * 4)];
    const side = wr() < 0.5 ? -1 : 1, cw = hw * (0.7 + wr() * 0.6);
    const x0 = side < 0 ? -hw : hw - cw, x1 = side < 0 ? -hw + cw : hw;
    K.poly('cloth_tarp#cream', faceToward([P(x0, z + 1, 1.0), P(x1, z + 1, 1.0), P(x1, z + wh - 1, 1.0), P(x0, z + wh - 1, 1.0)], mx, my), { col: ccol });
  }
  const fo = 2.2, ft = 2.4;
  K.slab(P(-hw, 0, 1.5).slice(0, 2), P(hw, 0, 1.5).slice(0, 2), z + wh * 0.62, z + wh * 0.62 + ft, fo, 'window_frame', { col: false, color: 0.8 });
  { const a2 = P(-ft / 2, 0, 1.5), b2 = P(ft / 2, 0, 1.5); K.slab([a2[0], a2[1]], [b2[0], b2[1]], z, z + wh, fo, 'window_frame', { col: false, color: 0.8 }); }
  for (const s of [-1, 1]) { const a2 = P(s * hw - ft / 2, 0, 1.5), b2 = P(s * hw + ft / 2, 0, 1.5); K.slab([a2[0], a2[1]], [b2[0], b2[1]], z, z + wh, fo, 'window_frame', { col: false, color: 0.8 }); }
  K.slab(P(-hw, 0, 1.5).slice(0, 2), P(hw, 0, 1.5).slice(0, 2), z, z + ft, fo, 'window_frame', { col: false, color: 0.8 });
  K.slab(P(-hw, 0, 1.5).slice(0, 2), P(hw, 0, 1.5).slice(0, 2), z + wh - ft, z + wh, fo, 'window_frame', { col: false, color: 0.8 });
  if (bars) K.prop('windowGrate', [ww, wh], P(0, z, D - 0.6), yaw);
  else if (shutters) {
    const k = wr(), open = k < 0.45 ? 1 : k < 0.65 ? 0.5 : 0;
    const col = wr() < 0.65 ? shutters : ['shutterblue', 'shuttergreen', 'rust', 'ochre'][Math.floor(wr() * 4)];
    K.prop('windowShutters', [ww, wh, open, col, wr() < 0.3 ? 0.18 : 0], P(0, z, open ? D + 0.3 : D - 1.6), yaw);
  }
}

function faceToward(P, mx, my) {
  // Newell normal of P; reverse if it points into the wall
  let nx = 0, ny = 0;
  for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); }
  return nx * mx + ny * my < 0 ? P.slice().reverse() : P;
}

function raySeg(px, py, dx, dy, ax, ay, bx, by) {
  const ex = bx - ax, ey = by - ay;
  const den = dx * ey - dy * ex;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((ax - px) * ey - (ay - py) * ex) / den;
  const u = ((ax - px) * dy - (ay - py) * dx) / den;
  if (u < 0 || u > 1 || t <= 0) return null;
  return { t, u };
}

/** Roof finishes for the kit's flat roofs (map_roofdetail): +-10% tone per roof, some screeded
 *  concrete, some old terracotta tile, the odd mud roof; seeded by the roof rectangle. */
export function roofFinish(ax, ay, bx, by) {
  const r = rng((Math.round(ax * 31 + ay * 17 + bx * 7 + by * 3) >>> 0) + 77);
  const k = r(), tone = 0.9 + 0.2 * r();
  if ((bx - ax) * (by - ay) < 16 * 16 * 3) return { tone };
  return k < 0.62 ? { tone } : k < 0.8 ? { mat: 'concrete_floor', tone: tone * 0.95 } : k < 0.92 ? { mat: 'roof_tile', tone } : { mat: 'adobe', tone };
}

/** Background building fronts (the kit's roof-step faces): merge 16u cells into runs and lay
 *  a frozen, varied window set on each run (seeded by the run itself): irregular columns,
 *  storeys, sizes, shutter colours, curtains, a few closed or barred, never a grid of slots. */
export function roofFacades(K, faces) {
  const runs = new Map();
  for (const [xa, ya, xb, yb, zl, zh, nxv, nyv] of faces) {
    const along = nxv !== 0 ? 'y' : 'x';
    const line = nxv !== 0 ? xa : ya;
    const k = `${nxv},${nyv},${Math.round(line)},${Math.round(zl)},${Math.round(zh)}`;
    const a = along === 'y' ? Math.min(ya, yb) : Math.min(xa, xb), b = along === 'y' ? Math.max(ya, yb) : Math.max(xa, xb);
    if (!runs.has(k)) runs.set(k, { nxv, nyv, line, zl, zh, along, segs: [] });
    runs.get(k).segs.push([a, b]);
  }
  let n = 0;
  for (const R of runs.values()) {
    R.segs.sort((p, q) => p[0] - q[0]);
    const merged = [];
    for (const sg of R.segs) { const m = merged[merged.length - 1]; if (m && sg[0] - m[1] < 0.6) m[1] = Math.max(m[1], sg[1]); else merged.push(sg.slice()); }
    for (const [a, b] of merged) {
      const L = b - a;
      if (L < 70) continue;
      const r = rng((Math.round(R.line * 7 + a * 13 + R.zl * 3) >>> 0) + 5);
      const ux = R.along === 'x' ? 1 : 0, uy = R.along === 'y' ? 1 : 0;
      const ox = R.nxv * 0.5, oy = R.nyv * 0.5;
      const base = (d) => R.along === 'x' ? [a + d, R.line] : [R.line, a + d];
      const style = SHUTTER[Math.floor(r() * SHUTTER.length)];
      for (let zr = 34 + Math.round((r() - 0.5) * 12); R.zl + zr + 60 < R.zh - 16; zr += 96 + Math.round(r() * 20)) {
        for (let d = 24 + r() * 30; d < L - 24; d += 62 + r() * 70) {
          if (r() < 0.28) continue;
          const ww = 24 + Math.floor(r() * 4) * 5, wh = 38 + Math.floor(r() * 4) * 6, z = R.zl + zr;
          if (d - ww / 2 < 8 || d + ww / 2 > L - 8) continue;
          const [px, py] = base(d);
          lightWindow(K, [px + ox, py + oy], ux, uy, R.nxv, R.nyv, z, ww, wh, r() < 0.6 ? style : null, r());
          n++;
        }
      }
    }
  }
  K.decorStats = { ...(K.decorStats || {}), roofFacadeWindows: n };
}
const CURT = [[0.92, 0.88, 0.8], [0.7, 0.3, 0.26], [0.32, 0.44, 0.6], [0.86, 0.74, 0.46]];
const SHUT_RGB = { shutterblue: [0.3, 0.5, 0.75], shuttergreen: [0.3, 0.55, 0.38], rust: [0.66, 0.34, 0.22], teal: [0.25, 0.55, 0.55] };
/** Cheap far window (~60 tris): shallow reveal and sill, glass over a dim room, a timber cross,
 *  then one of: open (nothing), curtain, closed painted shutters, iron bars. */
function lightWindow(K, [px, py], ux, uy, mx, my, z, ww, wh, shut, k) {
  const hw = ww / 2;
  const P = (s, zz, off) => [px + ux * s + mx * off, py + uy * s + my * off, zz];
  const S2 = (s, off) => P(s, 0, off).slice(0, 2);
  K.slab(S2(-hw - 5, 4), S2(hw + 5, 4), z - 6, z, 8, 'stone_block', { col: false, color: 0.93 });
  for (const sg of [-1, 1]) K.slab(S2(sg * (hw + 2.5), 0), S2(sg * (hw + 2.5), 5), z, z + wh, 5, 'plaster_wall', { col: false, color: 0.88 });
  K.slab(S2(-hw - 5, 2.5), S2(hw + 5, 2.5), z + wh, z + wh + 5, 5, 'plaster_wall', { col: false, color: 0.9 });
  const zm = z + wh * 0.55;
  K.poly('window_frame#glass', faceToward([P(-hw, zm, 0.5), P(hw, zm, 0.5), P(hw, z + wh, 0.5), P(-hw, z + wh, 0.5)], mx, my), { col: 1.2 });
  K.poly('window_frame#glass', faceToward([P(-hw, z, 0.5), P(hw, z, 0.5), P(hw, zm, 0.5), P(-hw, zm, 0.5)], mx, my), { col: 0.9 });
  if (shut && k < 0.4) {
    // closed or half-closed painted shutters (flat leaves with a dark centre seam)
    const c = SHUT_RGB[shut] || [0.6, 0.5, 0.35], half = k < 0.15;
    for (const sg of [-1, 1]) {
      const x0 = sg < 0 ? -hw : (half ? hw * 0.35 : 0.6), x1 = sg < 0 ? (half ? -hw * 0.35 : -0.6) : hw;
      K.poly('window_frame', faceToward([P(x0, z, 1.4), P(x1, z, 1.4), P(x1, z + wh, 1.4), P(x0, z + wh, 1.4)], mx, my), { col: c.map((v) => v * (0.9 + 0.15 * k)) });
    }
    return;
  }
  K.slab(S2(-hw, 1), S2(hw, 1), z + wh * 0.62, z + wh * 0.62 + 2, 1.6, 'window_frame', { col: false, color: 0.8 });
  { const a2 = S2(-1, 1), b2 = S2(1, 1); K.slab(a2, b2, z, z + wh, 1.6, 'window_frame', { col: false, color: 0.8 }); }
  if (k > 0.72) K.poly('cloth_tarp#cream', faceToward([P(-hw, z + 1, 0.8), P(-hw * 0.1, z + 1, 0.8), P(-hw * 0.1, z + wh - 1, 0.8), P(-hw, z + wh - 1, 0.8)], mx, my), { col: CURT[Math.floor(k * 37) % 4] });
  else if (k > 0.62) for (let i = 1; i < 5; i++) { const s0 = -hw + i * ww / 5; K.slab(S2(s0 - 0.6, 2), S2(s0 + 0.6, 2), z, z + wh, 1.2, 'metal_beam', { col: false, color: 0.3 }); }
}

/** Rooftop clutter on roofs that overlook the streets: dishes, AC units, water tanks, parapets. */
export function decorateRoofs(K, g) {
  if (!g) return;
  const { x0, y0, nx, ny, G, open, h } = g;
  const R = rng(0x2007);
  const isRoof = (i, j) => i >= 0 && j >= 0 && i < nx && j < ny && !open[j * nx + i] && !Number.isNaN(h[j * nx + i]);
  let n = 0;
  for (let j = 2; j < ny - 2; j += 3) for (let i = 2; i < nx - 2; i += 3) {
    if (!isRoof(i, j)) continue;
    // near a street edge (within 3 cells) but not on it
    let near = null;
    for (const [di, dj] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) if (i + di >= 0 && j + dj >= 0 && i + di < nx && j + dj < ny && open[(j + dj) * nx + i + di]) near = [di, dj];
    if (!near || !isRoof(i + Math.sign(near[0]), j + Math.sign(near[1]))) continue;
    const r = R();
    if (r > 0.22) continue;
    const z = h[j * nx + i];
    // all four neighbours at the same height (flat spot)
    if (![[1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, b]) => isRoof(i + a, j + b) && h[(j + b) * nx + i + a] === z)) continue;
    const px = x0 + (i + 0.5) * G, py = y0 + (j + 0.5) * G;
    const yaw = Math.atan2(near[1], near[0]) * 180 / Math.PI - 90;
    const k = R();
    if (k < 0.55) K.prop('satelliteDish', [{ roof: true }], [px, py, z], yaw + 180 + (R() - 0.5) * 60);
    else if (k < 0.8) K.prop('acUnit', [], [px, py, z + 2], yaw + 180);
    else K.obox([px, py, z], [40, 40, 44], R() * 90, 'metal_barrel', { col: false, color: 0.8 });
    n++;
  }
  // ---- stepped roof storeys, water tanks and antennas: breaks up the flat-topped skyline
  const Rb = rng(0x51e7);
  const dist = new Int16Array(nx * ny).fill(999);
  {
    // BFS distance (cells) from the open street footprint
    const q = [];
    for (let c = 0; c < nx * ny; c++) if (open[c]) { dist[c] = 0; q.push(c); }
    for (let k = 0; k < q.length; k++) {
      const c = q[k], i = c % nx, j = (c - i) / nx;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= nx || b >= ny) continue;
        const e = b * nx + a; if (dist[e] > dist[c] + 1) { dist[e] = dist[c] + 1; q.push(e); }
      }
    }
  }
  let nb = 0;
  const S = 9;
  for (let j = 4; j < ny - S - 4; j += S + 2) for (let i = 4; i < nx - S - 4; i += S + 2) {
    const oi = i + Math.floor(Rb() * 3), oj = j + Math.floor(Rb() * 3);
    const w = 4 + Math.floor(Rb() * (S - 3)), d = 4 + Math.floor(Rb() * (S - 3));
    const z = h[oj * nx + oi];
    let ok = !Number.isNaN(z);
    for (let b = oj; ok && b < oj + d; b++) for (let a = oi; ok && a < oi + w; a++) { const c = b * nx + a; if (a >= nx || b >= ny || open[c] || h[c] !== z || dist[c] < 4) ok = false; }
    if (!ok || Rb() > 0.55) continue;
    const xa = x0 + oi * G, ya = y0 + oj * G, xb = xa + w * G, yb = ya + d * G;
    const ht0 = 70 + Math.floor(Rb() * 3) * 40;
    const mat0 = Rb() < 0.7 ? 'plaster_white' : 'plaster_wall';
    // variety from the block's own stream (Rb above stays exactly as it was): four height
    // tiers, five wall finishes, +-10% tone, roof finishes, parapets and the odd light-well court
    const vary = K.flags?.roofDetail !== false;
    const rv0 = rng((oi * 7919 + oj * 104729 + 17) >>> 0), rv = vary ? rv0 : () => 0.999;
    const ht = ht0 + (vary ? [0, 0, 40, 100][Math.floor(rv() * 4)] : 0);
    const fin = vary ? rv() : 0;
    const mat = fin < 0.45 ? mat0 : fin < 0.62 ? 'limewash' : fin < 0.8 ? 'ochre_plaster' : fin < 0.9 ? 'adobe' : 'plaster_wall';
    const tone = vary ? 0.92 * (0.9 + 0.2 * rv()) : 0.92;
    const court = vary && w >= 6 && d >= 6 && rv() < 0.22;
    if (court) {
      const t = 2 * G;
      K.box([xa, ya, z - 1], [xb, ya + t, z + ht], mat, { col: false, color: tone });
      K.box([xa, yb - t, z - 1], [xb, yb, z + ht], mat, { col: false, color: tone });
      K.box([xa, ya + t, z - 1], [xa + t, yb - t, z + ht], mat, { col: false, color: tone });
      K.box([xb - t, ya + t, z - 1], [xb, yb - t, z + ht], mat, { col: false, color: tone });
      // the court floor: worn tiles, a pot and a small tree crown
      K.poly('flagstone', [[xa + t, ya + t, z + 0.5], [xb - t, ya + t, z + 0.5], [xb - t, yb - t, z + 0.5], [xa + t, yb - t, z + 0.5]], { col: 0.8, normal: [0, 0, 1] });
      if (rv() < 0.7) K.prop('plant', [rv() < 0.5 ? 0 : 2], [(xa + xb) / 2, (ya + yb) / 2, z], rv() * 360, null, { noCol: true });
    } else K.box([xa, ya, z - 1], [xb, yb, z + ht], mat, { col: false, color: tone });
    // coping rim, and a roof finish other than the white plaster on some
    K.box([xa - 3, ya - 3, z + ht], [xb + 3, yb + 3, z + ht + 5], 'plaster_trim', { col: false, color: vary ? 0.95 * (0.94 + 0.12 * rv()) : 0.95 });
    const rf = rv();
    if (!court && rf < 0.35) K.poly(rf < 0.22 ? 'concrete_floor' : 'roof_tile', [[xa + 2, ya + 2, z + ht + 5.4], [xb - 2, ya + 2, z + ht + 5.4], [xb - 2, yb - 2, z + ht + 5.4], [xa + 2, yb - 2, z + ht + 5.4]], { col: 0.85 + 0.15 * rv(), normal: [0, 0, 1] });
    if (rv() < 0.35) {
      const zp = z + ht + 5, ph = 12 + rv() * 8, tt = 4;
      for (const [p0, p1] of [[[xa - 3, ya - 3], [xb + 3, ya - 3 + tt]], [[xa - 3, yb + 3 - tt], [xb + 3, yb + 3]], [[xa - 3, ya - 3], [xa - 3 + tt, yb + 3]], [[xb + 3 - tt, ya - 3], [xb + 3, yb + 3]]]) K.box([p0[0], p0[1], zp], [p1[0], p1[1], zp + ph], mat, { col: false, color: tone });
    }
    if (rv() < 0.12) K.prop('satelliteDish', [{ roof: true }], [xa + (xb - xa) * (0.2 + 0.6 * rv()), ya + (yb - ya) * 0.25, z + ht + 5], rv() * 360, null, { noCol: true });
    // a dark window or door on each long side
    for (const [p0, p1, nxv, nyv] of [[[xa, ya], [xb, ya], 0, -1], [[xb, yb], [xa, yb], 0, 1], [[xb, ya], [xb, yb], 1, 0], [[xa, yb], [xa, ya], -1, 0]]) {
      const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]); if (L < 80 || Rb() < 0.3) continue;
      const ux = (p1[0] - p0[0]) / L, uy = (p1[1] - p0[1]) / L, m = L / 2 + (Rb() - 0.5) * (L - 60), ww = 26, wz = z + (Rb() < 0.3 ? 0 : 30), wh = wz === z ? 64 : 34;
      const P = (s, zz) => [p0[0] + ux * s + nxv * 0.5, p0[1] + uy * s + nyv * 0.5, zz];
      winPane(K, faceToward([P(m - ww / 2, wz), P(m + ww / 2, wz), P(m + ww / 2, wz + wh), P(m - ww / 2, wz + wh)], nxv, nyv), [nxv, nyv, 0]);
    }
    // water tank on legs or an antenna on top
    let cx = (xa + xb) / 2 + (Rb() - 0.5) * 20, cy = (ya + yb) / 2 + (Rb() - 0.5) * 20;
    const zt = z + ht + 5;
    if (court) { cx = xa + G; cy = ya + G; }   // on the ring, not over the court
    if (Rb() < 0.6) {
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) K.box([cx + sx * 14 - 1.5, cy + sy * 14 - 1.5, zt], [cx + sx * 14 + 1.5, cy + sy * 14 + 1.5, zt + 18], 'metal_beam', { col: false, color: 0.6 });
      const oct = []; for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; oct.push([cx + 19 * Math.cos(a), cy + 19 * Math.sin(a)]); }
      K.prismSolid(oct, zt + 18, zt + 52, Rb() < 0.5 ? 'plaster_white' : 'metal_barrel', { col: false, color: 0.85 });
    } else {
      K.box([cx - 1.2, cy - 1.2, zt], [cx + 1.2, cy + 1.2, zt + 90 + Rb() * 60], 'metal_beam', { col: false, color: 0.5 });
      for (const k of [0.55, 0.8]) K.box([cx - 16, cy - 0.8, zt + 90 * k], [cx + 16, cy + 0.8, zt + 90 * k + 1.6], 'metal_beam', { col: false, color: 0.5 });
    }
    nb++;
  }
  K.decorStats = { ...(K.decorStats || {}), roofProps: n, roofBlocks: nb };
}

/** Small louvred vent / air brick on a wall (dark recess with a frame). */
function vent(K, at, d, z, mx, my) {
  const P = (s2, zz, off) => { const [x, y] = at(d + s2, off); return [x, y, zz]; };
  K.poly('window_frame', faceToward([P(-7, z, 0.6), P(7, z, 0.6), P(7, z + 10, 0.6), P(-7, z + 10, 0.6)], mx, my), { col: 0.07 });
  for (let i = 0; i < 4; i++) { const a = at(d - 8, 1.4), b = at(d + 8, 1.4); K.slab(a, b, z + i * 2.6, z + i * 2.6 + 1.2, 1.6, 'metal_beam', { col: false, color: 0.55 }); }
}
/** Wedge of wind-blown sand banked against a wall between d0 and d1 (no collision). */
function drift(K, at, d0, d1, dep, hgt, floorAt, mx, my) {
  const n = 6;
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, d = d0 + (d1 - d0) * t, s2 = Math.sin(t * Math.PI);
    const z = floorAt(d);
    pts.push({ wall: [...at(d, 0.5), z + hgt * s2 + 0.3], toe: [...at(d, 1 + dep * (0.4 + 0.6 * s2)), z + 0.35] });
  }
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[i + 1];
    K.poly('sand_floor', orientUp([a.toe, b.toe, b.wall, a.wall]), { col: 1.02 });
  }
}
function orientUp(P) {
  let nz = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; nz += (a[0] - b[0]) * (a[1] + b[1]); }
  return nz < 0 ? P.slice().reverse() : P;
}
/** Bit of litter half-buried in the sand: a torn sun-bleached paper or cardboard scrap
 *  (irregular outline, tinted toward the sand so it never reads as a hole). */
function litter(K, x, y, z, r) {
  const k = r(), s = k < 0.5 ? 4 + r() * 3 : 7 + r() * 5, a0 = r() * Math.PI * 2, n = 5 + Math.floor(r() * 3);
  const col = k < 0.5 ? [0.93, 0.89, 0.8] : k < 0.85 ? [0.78, 0.68, 0.52] : [0.72, 0.62, 0.5];
  const P = [];
  for (let i = 0; i < n; i++) { const a = a0 + (i / n) * Math.PI * 2, rr = s * (0.55 + 0.45 * r()); P.push([x + Math.cos(a) * rr * 1.3, y + Math.sin(a) * rr, z + 0.25]); }
  K.poly('plaster_white#decal', orientUp(P), { col, normal: [0, 0, 1] });
  // a sand lip over one edge buries it
  const b = a0 + Math.PI * 0.2;
  K.poly('sand_floor', orientUp([[x + Math.cos(b) * s * 0.2, y + Math.sin(b) * s * 0.2, z + 0.35], [x + Math.cos(b + 1.2) * s * 1.6, y + Math.sin(b + 1.2) * s * 1.6, z + 0.3], [x + Math.cos(b - 1.2) * s * 1.6, y + Math.sin(b - 1.2) * s * 1.6, z + 0.3]]), { col: 1.02 });
}

/** Square downpipe / cable conduit on a wall (cheap kit box, no collision). */
function downpipe(K, [x, y], z0, z1, r) {
  K.box([x - r, y - r, z0], [x + r, y + r, z1], 'metal_beam', { col: false, color: 0.62 });
  for (let z = z0 + 40; z < z1 - 10; z += 90) K.box([x - r * 1.5, y - r * 1.5, z], [x + r * 1.5, y + r * 1.5, z + 2], 'metal_beam', { col: false, color: 0.45 });
}
