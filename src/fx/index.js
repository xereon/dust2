// FX — CONTRACT.md §14. Procedural, GPU-driven effects for SIROCCO.
//
//   particles.js  one instanced ring-buffer pool (world) + a small one for the viewmodel scene
//   decals.js     brush-clipped decals, one mesh
//   smoke.js      voxel flood-fill smoke grenades (+ fire smoke columns) -> smokevol.js
//   smokevol.js   half-res raymarch of the voxel field (sun shadow, in-scatter, curl detail)
//                 + depth-aware upsample; billboard fallback on low
//   distort.js    heat haze / shock-ring refraction (muzzle, fire, HE)
//   fireball.js   explosion flipbook baked at first draw (self-lit, cools to soot)
//   ambient.js    wind-blown dust sheets, sunbeam motes, blowing scraps (particle pool)
//   tracers.js    GPU tracers, shells.js brass, lights.js point-light pool (fixed count)
//   impacts.js / muzzle.js / explosion.js / fire.js / flash.js  effect recipes
//   atlas.js      all textures, generated on the GPU at init
//
// Draw calls (high): particles 1, view particles 1, smoke march + upsample 2 (only while a
// volume lives), decals 1, tracers 1, shells 1, distortion 1 (+1 blit, only while live),
// flash overlay (only while flashed). No per-shot allocation.
import * as THREE from 'three';
import { World } from '../core/world.js';
import { defCvar } from '../core/cvars.js';
import { rng } from '../core/mathx.js';
import { buildAtlases } from './atlas.js';
import { shared, scanLights } from './lighting.js';
import { ParticlePool, PF } from './particles.js';
import { DepthCapture } from './depth.js';
import { Decals, DECAL_TYPES } from './decals.js';
import { Tracers } from './tracers.js';
import { Shells } from './shells.js';
import { LightPool } from './lights.js';
import { SmokeSystem } from './smoke.js';
import { Distortion } from './distort.js';
import { bakeFireball } from './fireball.js';
import { Ambient } from './ambient.js';
import { FireSystem } from './fire.js';
import { Flash } from './flash.js';
import { impactFx, bloodFx, feetDust } from './impacts.js';
import { muzzleFx } from './muzzle.js';
import { explosionFx } from './explosion.js';
import { viewmodelToWorldMatched, fpPoint } from './util.js';

defCvar('fx_particles', 1, 0.25, 2, 'particle count multiplier');
defCvar('fx_muzzle_light', 1, 0, 1, 'dynamic light from muzzle flashes');
defCvar('fx_muzzle_bright', 1, 0.2, 3, 'muzzle flash HDR brightness');
defCvar('fx_muzzle_view_scale', 0.75, 0.3, 2, 'viewmodel muzzle flash size');
defCvar('fx_tracer_speed', 9000, 2000, 20000, 'tracer visual speed (u/s)');
defCvar('fx_tracer_width', 0.9, 0.2, 4, 'tracer width (u)');
defCvar('fx_tracer_bright', 7, 0, 30, 'tracer HDR brightness');
defCvar('fx_emissive', 1, 0.1, 4, 'fire / flash emissive multiplier');
defCvar('fx_softparticles', 1, 0, 1, 'depth-softened particles');
defCvar('fx_shake', 1, 0, 3, 'explosion view punch scale');
defCvar('fx_flash_whiteout', 0, 0, 1, 'FX draws the flash white-out itself (HUD normally does)');
defCvar('fx_decals', 1, 0, 1, 'impact decals');
defCvar('fx_decal_lift', 0.45, 0, 2, 'impact decal offset off the surface (u); 0.45 clears map wear overlays (round 5: 0)');
defCvar('fx_impact_scan', 1, 0, 1, 'per-material impacts for scanned sandstone / brick / tile / timber (0 = round-5)');
defCvar('fx_distort', 1, 0, 2, 'heat haze / shock distortion strength (0 = off)');
defCvar('fx_ambient', 1, 0, 1, 'ambient atmosphere (dust sheets, sunbeam motes, scraps)');
defCvar('fx_amb_dust', 1, 0, 3, 'wind-blown dust sheet rate');
defCvar('fx_amb_motes', 1, 0, 3, 'sunbeam dust mote rate');
defCvar('fx_amb_mote_bright', 1, 0, 4, 'sunbeam mote brightness');
defCvar('fx_amb_scraps', 1, 0, 4, 'blowing paper / cloth scrap rate');
defCvar('fx_wind', 70, 0, 300, 'ambient wind speed (u/s)');
defCvar('fx_duststorm', 0, 0, 2, 'duststorm look: gale, ground sand streamers, airborne sand (set by r_style)');
defCvar('fx_smoke_debug', 0, 0, 3, 'smoke debug view (1 lobe noise, 2 billow noise, 3 fbm)');
defCvar('fx_fire_column', 1, 0, 1, 'raymarched smoke column over incendiary fires');
defCvar('fx_smoke_vol', 1, 0, 1, 'raymarched volumetric smoke (0 = billboard fallback)');
defCvar('fx_smoke_steps', 48, 12, 96, 'smoke raymarch steps');
defCvar('fx_smoke_res', 0.5, 0.25, 1, 'smoke raymarch resolution scale');
defCvar('fx_smoke_shadow', 1, 0, 1, 'fine sun self-shadow sample in the smoke march');
defCvar('fx_smoke_tjitter', 1, 0, 1, 'temporal jitter of the smoke march (TAA resolves it)');
defCvar('fx_smoke_ambient', 1, 0, 3, 'smoke ambient (sky/GI) multiplier');
defCvar('fx_smoke_wind', 15, 0, 40, 'smoke wind drift of billows / wisps (u/s; 0 = round-5 static)');
defCvar('fx_smoke_erode_anim', 1, 0, 1, 'animated smoke edge erosion (0 = round-5 static)');
defCvar('fx_smoke_warm', 1, 0, 3, 'warm tint on the sunlit side of smoke (0 = neutral)');

// Quality presets for every FX cvar (applied when World.quality changes; still tweakable after).
export const FX_PRESETS = {
  low: { fx_smoke_vol: 0, fx_smoke_steps: 24, fx_smoke_res: 0.5, fx_smoke_shadow: 0, fx_distort: 0, fx_fire_column: 0,
    fx_ambient: 0, fx_amb_dust: 0, fx_amb_motes: 0, fx_amb_scraps: 0 },
  medium: { fx_smoke_vol: 1, fx_smoke_steps: 32, fx_smoke_res: 0.5, fx_smoke_shadow: 0, fx_distort: 1, fx_fire_column: 1,
    fx_ambient: 1, fx_amb_dust: 0.5, fx_amb_motes: 0.5, fx_amb_scraps: 0.5 },
  high: { fx_smoke_vol: 1, fx_smoke_steps: 48, fx_smoke_res: 0.5, fx_smoke_shadow: 1, fx_distort: 1, fx_fire_column: 1,
    fx_ambient: 1, fx_amb_dust: 1, fx_amb_motes: 1, fx_amb_scraps: 1 },
  ultra: { fx_smoke_vol: 1, fx_smoke_steps: 64, fx_smoke_res: 0.67, fx_smoke_shadow: 1, fx_distort: 1, fx_fire_column: 1,
    fx_ambient: 1, fx_amb_dust: 1.5, fx_amb_motes: 1.5, fx_amb_scraps: 1 },
};

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _n = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

export class FX {
  constructor() {
    this.now = 0;
    this.seed = 1337;
    this.rand = rng(this.seed);
    this.scale = 1;
    this.shake = 0;
    this.epoch = 0;   // bumps every simulated frame: renderers caching static frames should include it
    this.flashAfterimage = null;
    this._shooter = new THREE.Vector3();
    this._shooterOk = false;
    this.drawsFlashAfterimage = true;

    const r = World.renderer?.renderer || World.renderer?.gl || null;
    this.textures = buildAtlases(r, { size: World.quality === 'low' ? 1024 : 2048, decalSize: World.quality === 'low' ? 512 : 1024 });
    const scene = World.scene, vscene = World.viewScene;

    this.depth = new DepthCapture();
    this.pool = new ParticlePool(this.textures.particles, { capacity: 6144, renderOrder: 10, name: 'fx-particles' });
    scene?.add(this.pool.mesh);
    this.vpool = vscene ? new ParticlePool(this.textures.particles, { capacity: 384, renderOrder: 900, name: 'fx-view-particles' }) : null;
    if (this.vpool) vscene.add(this.vpool.mesh);
    this.decals = new Decals(scene, this.textures);
    // decals are the first FX transparent draw: grab scene depth there for soft particles
    this.decals.mesh.onBeforeRender = (renderer, sc, camera) => { if (!this._baked) this._bake(renderer); this.depth.capture(renderer, camera); };
    this.tracers = new Tracers(scene);
    this.shells = new Shells(scene);
    this.lights = new LightPool(scene, 3);
    this.smokes = new SmokeSystem(scene, this.textures.particles);
    this.smokes.onVolumeFilled = (v) => this._smokeVsFires(v);
    this.distort = new Distortion(scene);
    // GPU bakes (smoke noise volume, fireball flipbook) run lazily inside the first FX draw:
    // baking from the constructor disturbed the renderer's own boot-time state (black sky)
    this.fireball = null;
    this._baked = !!globalThis.__fxNoBake;
    this.fires = new FireSystem(this);
    this.ambient = new Ambient(this);
    this.flashes = new Flash(this);

    // viewmodel muzzle light (lights the gun and hands)
    this.viewLight = null;
    if (vscene) {
      this.viewLight = new THREE.PointLight(0xffb060, 0, 80, 2);
      this.viewLight.userData.fx = true;
      vscene.add(this.viewLight);
      this.viewLightT = -1;
      this.viewLightPeak = 0;
    }

    this._unsub = [
      World.on('impact', (e) => this._onImpact(e)),
      World.on('fire', (e) => this._onFire(e)),
      World.on('damage', (e) => this._onDamage(e)),
      World.on('footstep', (e) => this._onFootstep(e)),
      World.on('land', (e) => this._onLand(e)),
      World.on('round_start', () => this.reset(false)),
    ];
    scanLights(true);
  }

  cvar(name, def) { const v = World.cvar[name]; return v === undefined ? def : v; }

  // ---- contract API -------------------------------------------------------------------

  /** Apply the FX quality preset (called automatically when World.quality changes). */
  applyQuality(q = World.quality) {
    this._quality = q;
    const P = FX_PRESETS[q] || FX_PRESETS.high;
    for (const k in P) World.cvar[k] = P[k];
  }

  update(dt) {
    if (World.quality !== this._quality) this.applyQuality(World.quality);
    if (World.paused) dt = 0;
    this.now += dt;
    if (dt > 0) this.epoch = (this.epoch + 1) % 1e6;
    shared.uTime.value = this.now;
    shared.uEmissive.value = this.cvar('fx_emissive', 1);
    this.depth.enabled = this.cvar('fx_softparticles', 1) > 0;
    this.scale = this.cvar('fx_particles', 1) * (World.quality === 'low' ? 0.5 : World.quality === 'medium' ? 0.75 : 1);
    this.shake = Math.max(0, this.shake - dt * 2.2);
    this._applyShake();
    scanLights();
    this.lights.update(this.now);
    if (this.viewLight) {
      const t = this.now - this.viewLightT;
      this.viewLight.intensity = t >= 0 && t < 0.06 ? this.viewLightPeak * (1 - t / 0.06) : 0;
    }
    this.smokes.update(dt, this.now, World.camera);
    this.fires.update(dt, this.now);
    this.ambient.update(dt);
    this.shells.update(dt, this.now);
    this.pool.flush();
    this.vpool?.flush();
    this.decals.flush();
    this.tracers.flush();
    this.smokes.flush();
    this.distort.flush(this.now);
    this.flashes.update(dt);   // after flushes: the afterimage capture must see this frame
  }

  muzzleFlash(worldPos, dir, key, opts = {}) {
    if (!worldPos || !dir) return;
    muzzleFx(this, worldPos, dir, key, opts);
  }

  tracer(from, to, key, opts) {
    if (!from || !to) return;
    // the local player's muzzle sits in viewmodel space: start where it appears on screen
    let a = from;
    const cam = World.camera;
    if (opts?.viewmodel) { fpPoint(from, _w, _v); a = _v; }
    else if (opts?.viewmodel === undefined && cam && cam.position.distanceToSquared(from) < 70 * 70) a = viewmodelToWorldMatched(from, _v);
    this.smokes.cut(a, to, this.now);
    this.tracers.spawn(this.now, a, to, {
      speed: this.cvar('fx_tracer_speed', 9000),
      width: this.cvar('fx_tracer_width', 0.9) * (/awp|ssg08|g3sg1|scar20|deagle/.test(key || '') ? 1.3 : 1),
      bright: this.cvar('fx_tracer_bright', 7),
      length: 180 + this.rand() * 140,
    });
  }

  impact(point, normal, surface = 'default', opts) {
    if (!point) return;
    if (surface === 'flesh' || opts?.entity) {
      _n.copy(normal || _up).negate();
      this.blood(point, _n, 1);
      return;
    }
    impactFx(this, point, normal || _up, surface);
  }

  blood(point, dir, amount = 1) {
    if (!point) return;
    bloodFx(this, point, dir || _up, amount);
  }

  shell(pos, vel, key, opts) {
    if (!pos) return;
    const cam = World.camera;
    let p = _v.copy(pos);
    if (opts?.viewmodel) fpPoint(pos, _w, _v);
    else if (opts?.viewmodel === undefined && cam && cam.position.distanceToSquared(pos) < 48 * 48) viewmodelToWorldMatched(pos, _v);
    this.shells.spawn(this.now, p, vel || _n.set(0, 120, 0), key, this.rand);
  }

  decal(point, normal, type = 'bullet_concrete', size = 0) {
    if (!point) return false;
    return this.decals.add(point, normal || _up, DECAL_TYPES[type] ? type : 'bullet_concrete', size, this.rand() * Math.PI * 2, 'concrete', 1, (this.rand() * 3) | 0);
  }

  smoke(pos) {
    const v = this.smokes.spawn(pos, this.now, this.rand);
    // a molotov already burning where the smoke lands goes out as the smoke reaches it
    return v;
  }

  flash(pos) { if (pos) this.flashes.detonate(pos); }

  explosion(pos, opts) { if (pos) explosionFx(this, pos, opts); }

  fire(pos, normal) {
    const f = this.fires.spawn(pos, this.now, this.rand);
    // landing in an existing smoke: fizzles out immediately
    if (this.smokes.densityAt(_v.copy(pos).setY(pos.y + 16)) > 0.25) f.extinguish(this.now);
    return f;
  }

  blindAmount(ent) { return this.flashes.blindAmount(ent); }

  /** 0 = clear line of sight, 1 = fully blocked by smoke. */
  smokeOcclusion(from, to) {
    const tau = this.smokes.opticalDepth(from, to, this.now);
    return tau <= 0 ? 0 : 1 - Math.exp(-tau);
  }

  // ---- extras -------------------------------------------------------------------------

  _bake(r) {
    this._baked = true;
    try {
      if (!this.smokes.vr._ensureNoise(r)) return;
      this.fireballRT = bakeFireball(r, this.smokes.vr.U.tNoise.value, World.quality === 'low' ? 512 : 1024);
      this.fireball = this.fireballRT?.texture || null;
      for (const p of [this.pool, this.vpool]) if (p && this.fireball) {
        p.uniforms.uAtlas2.value = this.fireball;
        p.uniforms.uAtlas2Texel.value = 1 / this.fireballRT.width;
      }
    } catch (e) { console.warn('[fx] GPU bake failed', e); this.fireball = null; }
  }

  /** Short, decaying camera shake after nearby blasts (an offset riding on top of viewPunch). */
  _applyShake() {
    const vp = World.local?.viewPunch;
    const sh = this._shk || (this._shk = { p: 0, y: 0, r: 0 });
    if (!vp) return;
    const a = this.shake * this.shake * 0.9 * this.cvar('fx_shake', 1), t = this.now;
    const p = a * (Math.sin(t * 47) * 0.6 + Math.sin(t * 29.3 + 1.7) * 0.4);
    const y = a * (Math.sin(t * 39.1 + 0.4) * 0.6 + Math.sin(t * 23.7 + 2.9) * 0.4);
    const r = a * 1.4 * Math.sin(t * 33.3 + 0.9);
    vp.pitch = (vp.pitch || 0) + p - sh.p; vp.yaw = (vp.yaw || 0) + y - sh.y;
    if (vp.roll !== undefined) vp.roll += r - sh.r;
    sh.p = p; sh.y = y; sh.r = vp.roll !== undefined ? r : 0;
  }

  /** Is a point inside burning molotov fire (for damage)? */
  fireAt(p) { for (const f of this.fires.fires) if (f.contains(p, this.now)) return f; return null; }

  flashViewLight(pos, dir, k) {
    if (!this.viewLight) return;
    this.viewLight.position.copy(pos).addScaledVector(dir, 3);
    this.viewLightT = this.now;
    this.viewLightPeak = 450 * k;
  }

  reset(decalsToo = true) {
    this.pool.clear(); this.vpool?.clear();
    this.tracers.clear(); this.shells.clear();
    this.smokes.clear(); this.fires.clear(); this.lights.clear();
    this.flashes.clear();
    this.distort.clear();
    if (decalsToo) this.decals.clear();
  }

  /** Deterministic RNG restart (lab / replays). */
  reseed(seed = 1337) { this.seed = seed; this.rand = rng(seed); this.ambient?.reseed(seed); }

  _smokeVsFires(vol) {
    for (const f of this.fires.fires) {
      if (!f.alive) continue;
      for (let i = 0; i < f.n; i++) {
        _v.set(f.cells[i * 4], f.cells[i * 4 + 1] + 20, f.cells[i * 4 + 2]);
        if (vol.filledAt(_v)) { f.extinguish(this.now); break; }
      }
    }
  }

  _onFire(e) {
    const ent = e?.ent;
    if (!ent) { this._shooterOk = false; return; }
    if (ent.eyePos) ent.eyePos(this._shooter);
    else if (ent.origin) this._shooter.copy(ent.origin).setY(ent.origin.y + (ent.eyeHeight ?? 64));
    else { this._shooterOk = false; return; }
    this._shooterOk = true;
  }

  _onImpact(e) {
    if (!e?.point) return;
    if (this._shooterOk) this.smokes.cut(this._shooter, e.point, this.now);
    this.impact(e.point, e.normal, e.surface, e.entity ? e : null);
  }
  _onDamage(e) {
    // extra spray on headshots (the bullet impact itself already bled)
    if (e?.hitgroup === 1 && e.point) this.blood(e.point, e.normal ? _n.copy(e.normal).negate() : _up, 1.6);
  }
  _onFootstep(e) {
    const ent = e?.ent;
    if (!ent || ent === World.local || !ent.origin) return;
    if ((e.volume ?? 1) < 0.3) return;
    feetDust(this, ent.origin, e.surface, 0.2);
  }
  _onLand(e) {
    const ent = e?.ent;
    const pos = e?.pos || ent?.origin;
    if (!pos || ent === World.local) return;
    const speed = Math.abs(e.fallSpeed ?? e.speed ?? 300);
    feetDust(this, pos, e.surface || 'sand', Math.min(1, speed / 500));
  }

  dispose() {
    for (const u of this._unsub) u?.();
    this.reset(true);
  }
}

export { PF };
