// Runtime ambience.
//   beds      the wind (thinned + darkened as the listener gets enclosed) and the covered-souk room
//             tone (faded in by the reverb's souk weight)
//   one-shots swifts screaming past overhead, pigeons cooing / clapping off, far rattles
//   emitters  looping spatial sources, virtual until the listener is in range. They come from
//             World.map.soundEmitters ({ name|type, pos, radius }) when the map lists them; for any
//             type the map does NOT provide, a placement fallback by callout zone fills in.
//             Type 'amb_birds' is a spawner (pigeons around that spot), not a loop.
import * as THREE from 'three';
import { World } from '../core/world.js';
import { MASK_VISIBLE } from '../player/collision.js';

const _p = new THREE.Vector3(), _c = new THREE.Vector3(), _e = new THREE.Vector3();

// map emitter type -> what we play there
const TYPE_MAP = { amb_wind: 'amb_gust', amb_bird: 'amb_birds', amb_cloth: 'amb_awning', amb_crowd: 'amb_market', amb_pipe: 'amb_drip', amb_water: 'amb_drip' };
// Fallback placement: [type, callout zone, { wall: snap to the nearest wall, h: height above the zone floor, off: [dx, dz] }]
// Qasr zones first (src/map/qasr/layout.js CALLOUTS), then the legacy map's. Zones a map lacks are skipped.
const ANCHORS = [
  ['amb_market', 'souk', { h: 70 }], ['amb_market', 'spice', { h: 70 }],
  ['amb_drip', 'dye_alley', { wall: true, h: 40 }],
  ['amb_awning', 'awnings', { wall: true, h: 150 }], ['amb_awning', 'porch', { wall: true, h: 150 }], ['amb_awning', 'dyers', { wall: true, h: 170 }],
  ['amb_awning', 'spice', { wall: true, h: 150 }],
  ['amb_gust', 'steps', { h: 160 }], ['amb_gust', 'dye_alley', { h: 160 }], ['amb_gust', 'potters', { h: 160 }], ['amb_gust', 'rampart', { h: 200 }],
  ['amb_generator', 'caravan', { h: 40, off: [700, 0] }],
  ['amb_birds', 'olive_yard', { h: 300 }], ['amb_birds', 'citadel', { h: 320 }], ['amb_birds', 'terraces', { h: 300 }],
  ['amb_powerbox', 'ct_spawn', { wall: true }], ['amb_powerbox', 'b_plat', { wall: true }],
  ['amb_tarp', 'long', { wall: true }], ['amb_tarp', 'a_site', { wall: true }], ['amb_tarp', 'top_mid', { wall: true }],
];
const PUDDLE_R = 150; // fallback: footsteps this close to a drip emitter splash

export class Ambient {
  constructor(audio) {
    this.a = audio;
    this.wind = null;
    this.souk = null; this.soukIdle = 0;
    this.next = { swifts: 6 + Math.random() * 8, pigeon: 4 + Math.random() * 6, wings: 20 + Math.random() * 20, rattle: 9 + Math.random() * 10 };
    this.emitters = null;
    this.spawners = [];
    this.puddles = null;
    this.emitTimer = 0;
    this.started = false;
  }

  start() {
    if (this.started) return;
    this.started = true;
    const a = this.a, ctx = a.ctx;
    this.windLP = ctx.createBiquadFilter(); this.windLP.type = 'lowpass'; this.windLP.frequency.value = 18000;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    this.windLP.connect(this.windGain).connect(a.mixer.bus.ambience);
    this._tryWind();
  }

  _tryWind() {
    const a = this.a;
    if (this.wind || !a.bank.need('amb_wind')) return;
    const buf = a.bank.pick('amb_wind');
    const src = a.ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    src.connect(this.windLP);
    src.start(a.ctx.currentTime, Math.random() * buf.duration);
    this.wind = src;
    this.windGain.gain.setTargetAtTime(a.profileGain('amb_wind'), a.ctx.currentTime, 1.5);
  }

  /** Point inside zone `z` at height h above its floor, optionally snapped to the nearest wall. */
  _place(z, o = {}) {
    const col = World.collision;
    _c.addVectors(z.min, z.max).multiplyScalar(0.5);
    _c.y = z.min.y + (o.h ?? 72);
    if (o.off) { _c.x += o.off[0]; _c.z += o.off[1]; return _c.clone(); } // deliberately outside the zone (distant source)
    try { if (col?.pointContents?.(_c)) return null; } catch {}
    if (!o.wall || !col?.rayTrace) return _c.clone();
    let best = Infinity, bx = 0, bz = 0;
    try {
      for (let i = 0; i < 8; i++) {
        const ang = i * Math.PI / 4, dx = Math.cos(ang), dz = Math.sin(ang);
        _e.set(_c.x + dx * 700, _c.y, _c.z + dz * 700);
        const tr = col.rayTrace(_c, _e, MASK_VISIBLE);
        if (tr.fraction < 1 && !tr.startSolid && tr.fraction * 700 < best) { best = tr.fraction * 700; bx = dx; bz = dz; }
      }
    } catch { return null; }
    return best < 700 ? new THREE.Vector3(_c.x + bx * (best - 18), _c.y, _c.z + bz * (best - 18)) : null;
  }

  _buildEmitters() {
    const list = [], have = new Set();
    const src = World.map?.soundEmitters;
    if (Array.isArray(src)) {
      for (const e of src) {
        const raw = e?.type || e?.name;
        if (!e?.pos || typeof raw !== 'string') continue;
        let t = raw.startsWith('amb_') ? raw : `amb_${raw}`;
        t = TYPE_MAP[t] || t;
        const pos = e.pos.isVector3 ? e.pos.clone() : Array.isArray(e.pos) ? new THREE.Vector3(e.pos[0], e.pos[1], e.pos[2]) : new THREE.Vector3(e.pos.x, e.pos.y, e.pos.z);
        list.push({ type: t, pos, radius: e.radius });
        have.add(t);
      }
    }
    const zones = World.map?.callouts;
    if (zones) {
      for (const [type, key, o] of ANCHORS) {
        if (have.has(type)) continue; // the map placed its own: trust it
        const z = zones[key];
        if (!z?.min || !z?.max) continue;
        const pos = this._place(z, o);
        if (pos) list.push({ type, pos, fallback: true });
      }
    }
    this.spawners = list.filter((e) => e.type === 'amb_birds').map((e) => ({ pos: e.pos, radius: e.radius || 1400, t: 2 + Math.random() * 6 }));
    this.emitters = list.filter((e) => e.type !== 'amb_birds' && this.a.bank.meta?.soundDef(e.type)).map((e) => ({ ...e, handle: null }));
    // puddles: the map's own list when it has one ({ pos, radius }), else the area around each drip
    const pd = World.map?.puddles;
    if (Array.isArray(pd)) {
      this.puddles = pd.filter((p) => p?.pos).map((p) => ({ pos: p.pos.isVector3 ? p.pos : Array.isArray(p.pos) ? new THREE.Vector3(p.pos[0], p.pos[1], p.pos[2]) : new THREE.Vector3(p.pos.x, p.pos.y, p.pos.z), r: p.radius ?? p.r ?? 40 }));
    } else this.puddles = this.emitters.filter((e) => e.type === 'amb_drip').map((e) => ({ pos: e.pos, r: PUDDLE_R }));
  }

  /** True when a foot at `pos` lands in standing water. */
  inPuddle(pos) {
    if (!this.puddles) { if (!World.map || !this.a.bank?.meta) return false; this._buildEmitters(); }
    for (const p of this.puddles) {
      const dx = pos.x - p.pos.x, dz = pos.z - p.pos.z;
      if (dx * dx + dz * dz < p.r * p.r && Math.abs(pos.y - p.pos.y) < 70) return true;
    }
    return false;
  }

  update(dt, listener) {
    if (!this.started) return;
    const a = this.a, rv = a.reverb;
    if (!this.wind) this._tryWind();
    const enc = rv ? rv.enclosure : 0;
    const t = a.ctx.currentTime;
    if (this.wind) {
      this.windLP.frequency.setTargetAtTime(18000 * Math.pow(500 / 18000, enc), t, 0.6);
      this.windGain.gain.setTargetAtTime(a.profileGain('amb_wind') * (1 - 0.6 * enc), t, 0.6);
    }
    // covered-souk room tone follows how much of the souk reverb we are hearing
    const sw = rv?.w?.souk || 0;
    if (sw > 0.02 && !this.souk?.alive) this.souk = a.startLoop('amb_room_souk', null, { fadeIn: 1.5, random: true });
    if (this.souk?.alive) {
      this.souk.setVolume(Math.min(1, sw * 1.2), 0.5);
      if (sw < 0.005) { this.soukIdle += dt; if (this.soukIdle > 4) { this.souk.stop(1); this.souk = null; } } else this.soukIdle = 0;
    }
    // one-shots around the listener
    const N = this.next;
    for (const k in N) N[k] -= dt;
    if (N.swifts <= 0) { N.swifts = 12 + Math.random() * 22; if (enc < 0.5) this._around('amb_swifts', listener, 700, 2200, 500, 1100, 0.7); }
    if (N.pigeon <= 0) { N.pigeon = 10 + Math.random() * 16; if (enc < 0.8) this._around('amb_pigeon', listener, 500, 1400, 150, 420, 0.8); }
    if (N.wings <= 0) { N.wings = 30 + Math.random() * 40; if (enc < 0.6) this._around('amb_wings', listener, 350, 900, 120, 350, 0.8); }
    if (N.rattle <= 0) { N.rattle = 12 + Math.random() * 18; this._around('amb_rattle', listener, 1200, 2600, 50, 300, 1); }
    // looping emitters: virtual until in range
    this.emitTimer -= dt;
    if (this.emitTimer <= 0 && World.map && a.bank?.meta) {
      const step = 0.5 - this.emitTimer;
      this.emitTimer = 0.5;
      if (!this.emitters) this._buildEmitters();
      for (const e of this.emitters) {
        const d = e.pos.distanceTo(listener);
        const max = e.radius || a.profileOf(e.type).max;
        if (d < max && !e.handle?.alive) e.handle = a.startLoop(e.type, e.pos, { fadeIn: 1.0, random: true, range: e.radius ? e.radius / a.profileOf(e.type).max : 1 });
        else if (d > max * 1.15 && e.handle) { e.handle.stop(0.6); e.handle = null; }
      }
      // pigeon roosts: coos near the roost while the listener is around
      for (const sp of this.spawners) {
        if (sp.pos.distanceTo(listener) > sp.radius) continue;
        sp.t -= step;
        if (sp.t > 0) continue;
        sp.t = 4 + Math.random() * 9;
        _p.set(sp.pos.x + (Math.random() - 0.5) * 300, sp.pos.y + Math.random() * 80, sp.pos.z + (Math.random() - 0.5) * 300);
        a.playAt(Math.random() < 0.15 ? 'amb_wings' : 'amb_pigeon', _p, { volume: 0.7 + Math.random() * 0.3, pitch: 0.94 + Math.random() * 0.12 });
      }
    }
  }

  _around(name, listener, rMin, rMax, hMin, hMax, vol = 1) {
    const ang = Math.random() * Math.PI * 2, r = rMin + Math.random() * (rMax - rMin);
    _p.set(listener.x + Math.cos(ang) * r, listener.y + hMin + Math.random() * (hMax - hMin), listener.z + Math.sin(ang) * r);
    this.a.playAt(name, _p, { occlude: name === 'amb_pigeon', volume: vol * (0.6 + Math.random() * 0.4), pitch: 0.92 + Math.random() * 0.16 });
  }

  stop() {
    try { this.wind?.stop(); } catch {}
    this.wind = null;
    this.souk?.stop(0.2); this.souk = null;
    for (const e of this.emitters || []) e.handle?.stop(0.2);
    this.emitters = null; this.puddles = null; this.spawners = [];
    this.started = false;
  }
}
