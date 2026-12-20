// Ambient atmosphere for a sun-baked hill town, all through the shared particle pool
// (no extra draw calls) and a few collision traces per second:
//   * wind-blown dust sheets skimming open, sunlit ground around the camera
//   * dust motes that sparkle only inside sunbeams (bright where it is sunlit but roofed or
//     walled in: the renderer's volumetric sun draws the shafts, the motes ride in them)
//   * an occasional paper / cloth scrap tumbling down the street
// Rates scale with cvars (fx_amb_*), which the quality presets set.
import * as THREE from 'three';
import { World } from '../core/world.js';
import { rng } from '../core/mathx.js';
import { PF } from './particles.js';
import { SPR } from './atlas.js';
import { sunDirW } from './lighting.js';

const MASK = 1;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _cam = new THREE.Vector3(), _w = new THREE.Vector3(), _f = new THREE.Vector3();

export class Ambient {
  constructor(fx) {
    this.fx = fx;
    this.rand = rng(4242);
    this.accDust = 0; this.accMote = 0; this.accScrap = 0; this.accStream = 0; this.accSand = 0;
    this.wind = new THREE.Vector3(0.86, 0, 0.5).normalize();
  }
  reseed(seed) { this.rand = rng(seed ^ 0x5bd1); this.accDust = this.accMote = this.accScrap = this.accStream = this.accSand = 0; }

  update(dt) {
    const fx = this.fx, cv = World.cvar;
    if (!(cv.fx_ambient > 0) || dt <= 0) return;
    const cam = World.camera, col = World.collision;
    if (!cam || !col || !World.map) return;
    cam.getWorldPosition(_cam);
    // duststorm look (r_style preset sets fx_duststorm): a gale, ground streamers, airborne sand
    const storm = Math.max(0, cv.fx_duststorm ?? 0);
    const ws = (cv.fx_wind ?? 70) * (1 + 1.4 * Math.min(storm, 1.5));
    _w.copy(this.wind).multiplyScalar(ws);
    const k = fx.scale;
    if (storm > 0) {
      this.accStream += dt * 40 * storm * k;
      this.accSand += dt * 140 * storm * k;
      let g = 0;
      while (this.accStream >= 1 && g++ < 8) { this.accStream -= 1; this.streamer(); }
      g = 0;
      while (this.accSand >= 1 && g++ < 16) { this.accSand -= 1; this.sand(); }
      if (this.accStream > 8) this.accStream = 0;
      if (this.accSand > 16) this.accSand = 0;
    }
    this.accDust += dt * 2.2 * (cv.fx_amb_dust ?? 1) * k * (1 + 1.5 * storm);
    this.accMote += dt * 22 * (cv.fx_amb_motes ?? 1) * k;
    this.accScrap += dt * 0.22 * (cv.fx_amb_scraps ?? 1);
    let guard = 0;
    while (this.accDust >= 1 && guard++ < 4) { this.accDust -= 1; this.dustSheet(); }
    guard = 0;
    while (this.accMote >= 1 && guard++ < 8) { this.accMote -= 1; this.mote(); }
    if (this.accDust > 4) this.accDust = 0;
    if (this.accMote > 8) this.accMote = 0;
    if (this.accScrap >= 1) { this.accScrap -= 1; this.scrap(); }
  }

  /** A floor point near (x,z) below the camera height, or null. */
  _floor(x, z, out) {
    const col = World.collision;
    _a.set(x, _cam.y + 60, z); _b.set(x, _cam.y - 400, z);
    const tr = col.rayTrace(_a, _b, MASK);
    if (tr.startSolid || tr.fraction >= 1 || tr.normal.y < 0.7) return null;
    return out.copy(tr.endpos);
  }
  _openSky(p) {
    _a.copy(p).setY(p.y + 8); _b.copy(p).setY(p.y + 2500);
    return World.collision.rayTrace(_a, _b, MASK).fraction >= 1;
  }
  _sunlit(p) {
    _b.copy(p).addScaledVector(sunDirW, 4000);
    return World.collision.rayTrace(p, _b, MASK).fraction >= 1;
  }

  dustSheet() {
    const fx = this.fx, R = this.rand, S = fx.pool.spec;
    // upwind of the camera so sheets blow through the view
    const ang = R() * 6.283, r = 180 + R() * 700;
    const x = _cam.x + Math.cos(ang) * r - this.wind.x * 250, z = _cam.z + Math.sin(ang) * r - this.wind.z * 250;
    const p = this._floor(x, z, _f);
    if (!p || !this._openSky(p)) return;
    // only where the sheet can blow freely: one that would pile against a facade reads as
    // a grey veil on the wall, so skip spawns with a wall within ~300u downwind
    _a.set(p.x, p.y + 30, p.z); _b.copy(_a).addScaledVector(this.wind, 320);
    if (World.collision.rayTrace(_a, _b, MASK).fraction < 1) return;
    const sun = this._sunlit(_b.copy(p).setY(p.y + 10)) ? 1 : 0.15;
    const col = World.map?.fog?.color;
    S.reset();
    S.pos.set(p.x, p.y + 6 + R() * 10, p.z);
    S.vel.copy(_w).multiplyScalar(0.9 + R() * 0.5);
    S.vel.y = 3 + R() * 6;
    S.drag = 0.05; S.gravity = -0.004;
    S.life = 4 + R() * 3;
    S.size0 = 40 + R() * 30; S.size1 = 110 + R() * 70; S.sizePow = 2;
    S.rot = R() * 6.283; S.rotVel = (R() - 0.5) * 0.15;
    const cr = col ? col.r : 0.83, cg = col ? col.g : 0.75, cb = col ? col.b : 0.6;
    S.c0.set(cr, cg, cb, 0.14 + R() * 0.08); S.c1.set(cr, cg, cb, 0.05);
    S.sprite = SPR.SMOKE0 + 9 + ((R() * 4) | 0); S.frames = 1;
    S.flags = PF.LIT | PF.SOFT | PF.TURB | PF.NEARFADE;
    S.fadeIn = 0.25; S.fadeOut = 0.55; S.sun = sun; S.floorY = p.y - 4; S.seed = R();
    fx.pool.emit(S, fx.now);
  }

  mote() {
    const fx = this.fx, R = this.rand, S = fx.pool.spec;
    // somewhere in front of the camera, 30..260 u away
    const r = 30 + R() * 230;
    _a.set((R() - 0.5) * 1.6, (R() - 0.5) * 0.9, -1).normalize().transformDirection(World.camera.matrixWorld);
    const p = _b.copy(_cam).addScaledVector(_a, r);
    const col = World.collision;
    if (col.pointContents(p) & MASK) return;
    // only in sunbeams: sunlit, but enclosed (roof or near walls) so the beam reads
    if (!this._sunlit(p)) return;
    // motes only live in beams under cover; open-sky motes just sprinkled the whole street
    if (this._openSky(p)) return;
    const bright = 1;
    const sc = fx.cvar('fx_amb_mote_bright', 1) * bright;
    const sunC = World.renderer?.sunColor;
    S.reset();
    S.pos.copy(p);
    S.vel.set((R() - 0.5) * 6 + this.wind.x * 4, (R() - 0.5) * 3, (R() - 0.5) * 6 + this.wind.z * 4);
    S.drag = 0.2;
    S.life = 3 + R() * 4;
    S.size0 = S.size1 = 0.18 + R() * 0.22;
    const r0 = sunC ? sunC.r : 1, g0 = sunC ? sunC.g : 0.95, b0 = sunC ? sunC.b : 0.85;
    S.c0.set(r0 * 2.2 * sc, g0 * 2.2 * sc, b0 * 2.2 * sc, 1); S.c1.copy(S.c0);
    S.sprite = SPR.GLOW; S.flags = PF.ADD | PF.TURB | PF.MINPX | PF.NEARFADE;
    S.fadeIn = 0.3; S.fadeOut = 0.6; S.seed = R();
    fx.pool.emit(S, fx.now);
  }

  /** Duststorm: a low sand streamer racing along open ground with the wind (<= ~18u high). */
  streamer() {
    const fx = this.fx, R = this.rand, S = fx.pool.spec;
    // mostly inside the view (+-70 deg), 60..650u out, shifted upwind so they cross the view
    _a.set(0, 0, -1).transformDirection(World.camera.matrixWorld);
    const ang = Math.atan2(_a.z, _a.x) + (R() - 0.5) * 2.4, r = 140 + R() * R() * 560;
    const p = this._floor(_cam.x + Math.cos(ang) * r - this.wind.x * 120, _cam.z + Math.sin(ang) * r - this.wind.z * 120, _f);
    if (!p || !this._openSky(p)) return;
    // a streamer that would run into a wall at once just smears on it
    _a.set(p.x, p.y + 10, p.z); _b.copy(_a).addScaledVector(this.wind, 90);
    if (World.collision.rayTrace(_a, _b, MASK).fraction < 1) return;
    const sun = this._sunlit(_b.copy(p).setY(p.y + 8)) ? 1 : 0.2;
    const col = World.map?.fog?.color;
    S.reset();
    S.pos.set(p.x, p.y + 1 + R() * 5, p.z);
    S.vel.copy(_w).multiplyScalar(1.1 + R() * 0.5);
    S.vel.y = R() * 3;
    S.drag = 0.02; S.gravity = 0;
    S.life = 1.4 + R() * 1.0;
    // RIBBON strip (half-width = size, length = size * stretch); like AXIS it fades ribbons
    // seen end-on, so ones blowing at the camera don't stand up as bright vertical shafts
    S.size0 = 5 + R() * 3; S.size1 = 9 + R() * 4; S.sizePow = 1;
    S.stretch = 9 + R() * 7;
    // a touch brighter than sunlit sand so the moving ribbons read against the paving
    const cr = col ? Math.min(1, col.r * 1.12) : 0.92, cg = col ? Math.min(1, col.g * 1.06) : 0.82, cb = col ? col.b * 0.92 : 0.62;
    S.c0.set(cr, cg, cb, 0.42 + R() * 0.16); S.c1.set(cr, cg, cb, 0.08);
    S.sprite = SPR.SMOKE0 + 5 + ((R() * 4) | 0); S.frames = 1;
    S.flags = PF.LIT | PF.SOFT | PF.RIBBON | PF.NEARFADE;
    S.fadeIn = 0.2; S.fadeOut = 0.6; S.sun = sun; S.floorY = p.y - 2; S.seed = R();
    fx.pool.emit(S, fx.now);
  }

  /** Duststorm: an airborne sand grain blowing past the camera (lit, motion-streaked). */
  sand() {
    const fx = this.fx, R = this.rand, S = fx.pool.spec;
    const r = 25 + R() * R() * 300;
    _a.set((R() - 0.5) * 1.8, (R() - 0.65) * 0.9, -1).normalize().transformDirection(World.camera.matrixWorld);
    const p = _f.copy(_cam).addScaledVector(_a, r);
    if (World.collision.pointContents(p) & MASK) return;
    if (!this._openSky(p)) return;
    const sun = this._sunlit(p) ? 1 : 0.25;
    S.reset();
    S.pos.copy(p);
    S.vel.copy(_w).multiplyScalar(0.9 + R() * 0.6);
    S.vel.y = (R() - 0.4) * 30;
    S.drag = 0.05; S.gravity = 0.01;
    S.life = 1.2 + R() * 1.6;
    S.size0 = S.size1 = 0.8 + R() * 0.9;
    S.stretch = 0.025;
    const t = 0.75 + R() * 0.35;
    S.c0.set(0.86 * t, 0.72 * t, 0.52 * t, 0.85); S.c1.copy(S.c0);
    S.sprite = SPR.GLOW; S.frames = 1;
    S.flags = PF.LIT | PF.STRETCH | PF.MINPX | PF.NEARFADE;
    S.fadeIn = 0.15; S.fadeOut = 0.7; S.sun = sun; S.seed = R();
    fx.pool.emit(S, fx.now);
  }

  scrap() {
    const fx = this.fx, R = this.rand, S = fx.pool.spec;
    const ang = R() * 6.283, r = 150 + R() * 400;
    const p = this._floor(_cam.x + Math.cos(ang) * r - this.wind.x * 200, _cam.z + Math.sin(ang) * r - this.wind.z * 200, _f);
    if (!p || !this._openSky(p)) return;
    const sun = this._sunlit(_b.copy(p).setY(p.y + 6)) ? 1 : 0.15;
    const paper = R() < 0.6;
    S.reset();
    S.pos.set(p.x, p.y + 2 + R() * 20, p.z);
    S.vel.copy(_w).multiplyScalar(1.1 + R() * 0.6);
    S.vel.y = 30 + R() * 60;
    S.gravity = 0.06; S.drag = 0.15;
    S.flags = PF.LIT | PF.BOUNCE | PF.TURB;
    S.floorY = p.y + 0.5; S.restitution = 0.5;
    S.life = 5 + R() * 3;
    S.size0 = S.size1 = paper ? 2.5 + R() * 1.5 : 3 + R() * 2;
    S.rot = R() * 6.283; S.rotVel = (R() - 0.5) * 9;
    if (paper) S.c0.set(0.86, 0.83, 0.74, 1);
    else { const t = R(); S.c0.set(t < 0.5 ? 0.22 : 0.55, t < 0.5 ? 0.42 : 0.2, t < 0.5 ? 0.6 : 0.15, 1); }
    S.c1.copy(S.c0);
    S.sprite = paper ? SPR.SHARD0 + ((R() * 2) | 0) : SPR.CHIP0 + 3;
    S.fadeIn = 0.1; S.fadeOut = 0.85; S.sun = sun; S.seed = R();
    fx.pool.emit(S, fx.now);
  }
}
