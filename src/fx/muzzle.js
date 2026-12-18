// Muzzle flashes keyed on weapon CLASS (registry family + calibre), not on any model, so the
// redesigned guns keep working. Each class has its own shape language:
//   pistol      tight 3-point star, short flame
//   magnum      fat bloom + 4 broad tongues + ported top spurt
//   smg         small round burst, short ragged tongues, extra powder sparks
//   rifle       slotted-hider star: 4 thin regular tongues + long forward core
//   lmg         rifle shape, longer tongues, heavier smoke
//   sniper      muzzle-brake side jets (left/right), long core, dust-kicking pressure puff
//   shotgun     ragged wide fireball + big forward cone + burning powder sparks
//   suppressed  faint hot puff, more smoke
// Every flash: HDR core + shape sprites (view pool for first person), a pooled point light
// for walls, the viewmodel light, a brief heat-haze sprite and a lingering lit smoke wisp.
import * as THREE from 'three';
import { PF } from './particles.js';
import { SPR } from './atlas.js';
import { randCone, fpPoint, dirWorldToView, sunVisibility } from './util.js';
import { WEAPONS } from '../weapons/registry.js';

export const MUZZLE = {
  pistol: { scale: 0.7, prongs: 3, prongLen: 1.6, spread: 0.18, cone: 0.5, glow: 0.8, light: 0.7, smoke: 1, sparks: 2, star: 0, side: 0, heat: 0.6 },
  magnum: { scale: 1.05, prongs: 4, prongLen: 1.7, spread: 0.3, cone: 1.0, glow: 1.25, light: 1.05, smoke: 2, sparks: 4, star: 0, side: 0.6, heat: 1.0 },
  smg: { scale: 0.75, prongs: 4, prongLen: 1.3, spread: 0.32, cone: 0.6, glow: 0.85, light: 0.7, smoke: 1, sparks: 4, star: 0, side: 0, heat: 0.6 },
  rifle: { scale: 1.0, prongs: 4, prongLen: 2.7, spread: 0.12, cone: 1.2, glow: 1.0, light: 1.0, smoke: 2, sparks: 3, star: 0, side: 0, heat: 0.9 },
  lmg: { scale: 1.12, prongs: 5, prongLen: 3.0, spread: 0.14, cone: 1.3, glow: 1.1, light: 1.1, smoke: 3, sparks: 4, star: 0, side: 0, heat: 1.0 },
  sniper: { scale: 1.45, prongs: 2, prongLen: 2.4, spread: 0.06, cone: 1.7, glow: 1.3, light: 1.5, smoke: 3, sparks: 5, star: 0, side: 1.0, heat: 1.4 },
  shotgun: { scale: 1.35, prongs: 7, prongLen: 1.5, spread: 0.42, cone: 1.5, glow: 1.4, light: 1.3, smoke: 3, sparks: 10, star: 1, side: 0, heat: 1.2 },
  suppressed: { scale: 0.45, prongs: 0, prongLen: 0, spread: 0, cone: 0, glow: 0.3, light: 0.2, smoke: 3, sparks: 0, star: -1, side: 0, heat: 0.5 },
};

const FAMILY = { pistol: 'pistol', smg: 'smg', rifle: 'rifle', sniper: 'sniper', shotgun: 'shotgun', lmg: 'lmg' };
const _cls = new Map();

export function muzzleClass(key, opts) {
  const k = key || '';
  const def = WEAPONS[k];
  const supp = opts?.silenced ?? opts?.suppressed ?? def?.suppressed ?? (/mp5sd|m4a1s|m4a1_silencer|usp_silencer|usps/.test(k));
  if (supp) return 'suppressed';
  let c = _cls.get(k);
  if (c) return c;
  if (def?.family && FAMILY[def.family]) {
    c = FAMILY[def.family];
    if (c === 'pistol' && (def.damage ?? 0) >= 50) c = 'magnum';
  } else if (/nova|xm1014|mag7|sawed/.test(k)) c = 'shotgun';
  else if (/awp|ssg08|g3sg1|scar20/.test(k)) c = 'sniper';
  else if (/negev|m249/.test(k)) c = 'lmg';
  else if (/deagle|r8/.test(k)) c = 'magnum';
  else if (/glock|p250|tec9|fiveseven|dualberettas|cz75|p2000|elite/.test(k)) c = 'pistol';
  else if (/mp9|mac10|ump|p90|mp7|bizon|mp5/.test(k)) c = 'smg';
  else c = 'rifle';
  _cls.set(k, c);
  return c;
}

const _P = new THREE.Vector3(), _D = new THREE.Vector3(), _W = new THREE.Vector3(), _t = new THREE.Vector3();
const _Wd = new THREE.Vector3(), _sd = new THREE.Vector3(), _q = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

/** One flame tongue (axis sprite) from P along dir. */
function tongue(pool, S, now, P, dir, size, len, life, bright, sprite, flip, hot = 1) {
  S.reset();
  S.pos.copy(P);
  S.vel.copy(dir);
  S.life = life;
  S.size0 = size; S.size1 = size * 1.25;
  S.stretch = len;
  S.rot = flip ? 1 : -1;
  S.c0.set(5.5 * bright * hot, 3.0 * bright, 1.0 * bright, 1); S.c1.set(3.4 * bright, 0.95 * bright, 0.12 * bright, 0.3);
  S.sprite = sprite;
  S.flags = PF.ADD | PF.AXIS;
  S.fadeIn = 0; S.fadeOut = 0.45;
  pool.emit(S, now);
}

export function muzzleFx(fx, worldPos, dir, key, opts = {}) {
  const cls = muzzleClass(key, opts);
  const M = MUZZLE[cls];
  const R = fx.rand;
  const view = !!opts.viewmodel && fx.vpool;
  const pool = view ? fx.vpool : fx.pool;
  const now = fx.now;
  const P = _P, D = _D;
  // first person: P in viewScene space, _W the screen-matched world point
  if (opts.viewmodel) fpPoint(worldPos, P, _W); else _W.copy(worldPos);
  if (view) dirWorldToView(dir, D).normalize();
  else { P.copy(_W); D.copy(dir).normalize(); }
  const W = _W;
  const Wd = _Wd.copy(dir).normalize();
  const s = M.scale * (opts.scale ?? 1) * (view ? fx.cvar('fx_muzzle_view_scale', 0.75) : 1);
  const bright = fx.cvar('fx_muzzle_bright', 1);
  const S = pool.spec;
  const life = 0.03 + R() * 0.018;
  const shotK = 0.8 + R() * 0.45;   // shot-to-shot size variation

  // core glow (HDR, bloom does the rest)
  S.reset();
  S.pos.copy(P).addScaledVector(D, 1.5 * s);
  S.life = life * 1.4;
  S.size0 = 4.2 * s * M.glow * shotK; S.size1 = S.size0 * 1.25;
  S.rot = R() * 6.283;
  S.c0.set(4 * bright, 2.4 * bright, 0.9 * bright, 1); S.c1.set(2.2 * bright, 0.95 * bright, 0.25 * bright, 0);
  S.sprite = SPR.GLOW; S.flags = PF.ADD;
  S.fadeIn = 0; S.fadeOut = 0.35;
  pool.emit(S, now);

  if (M.star >= 0) {
    // orange flame body: soft, larger, cooler than the core
    S.reset();
    S.pos.copy(P).addScaledVector(D, 3 * s * M.cone + 1.5 * s);
    S.life = life * 1.2;
    S.size0 = 3.2 * s * M.glow * shotK; S.size1 = S.size0 * 1.5;
    S.rot = R() * 6.283;
    S.c0.set(2.6 * bright, 0.85 * bright, 0.12 * bright, 0.9); S.c1.set(1.4 * bright, 0.3 * bright, 0.04 * bright, 0);
    S.sprite = SPR.FIRE0 + 4 + ((R() * 6) | 0); S.frames = 1;
    S.flags = PF.ADD;
    S.fadeIn = 0; S.fadeOut = 0.3;
    pool.emit(S, now);
    // front face (seen head-on)
    S.reset();
    S.pos.copy(P).addScaledVector(D, 2 * s);
    S.life = life;
    S.size0 = (3.6 + R() * 1.4) * s * shotK; S.size1 = S.size0 * 1.25;
    S.rot = R() * 6.283;
    S.c0.set(7.5 * bright, 4.4 * bright, 1.6 * bright, 1); S.c1.set(5 * bright, 2.2 * bright, 0.5 * bright, 0.3);
    S.sprite = M.star === 1 ? SPR.SHOTGUN : SPR.STAR0 + ((R() * 4) | 0);
    S.flags = PF.ADD;
    S.fadeIn = 0; S.fadeOut = 0.5;
    pool.emit(S, now);

    // barrel frame
    if (Math.abs(D.y) < 0.9) _sd.crossVectors(D, _up).normalize(); else _sd.set(1, 0, 0);
    _t.crossVectors(_sd, D);
    // tongues: a regular fan (slotted hider) for rifles / pistols, ragged for the rest
    const regular = cls === 'rifle' || cls === 'lmg' || cls === 'pistol';
    const phase = R() * 6.283;
    for (let i = 0; i < M.prongs; i++) {
      if (regular) {
        const a = phase + (i / M.prongs) * 6.283;
        _q.copy(_sd).multiplyScalar(Math.cos(a)).addScaledVector(_t, Math.sin(a));
        _q.multiplyScalar(M.spread * 2.2).add(D).normalize();
      } else randCone(D, M.spread, R, _q);
      const len = M.prongLen * (0.75 + R() * 0.9) * 2.4 * shotK;
      tongue(pool, S, now, P, _q, (1.1 + R() * 0.8) * s, len, life, bright, SPR.PRONG0 + ((R() * 2) | 0), R() < 0.5);
    }
    // forward core (long, hot)
    if (M.cone > 0) {
      S.reset();
      S.pos.copy(P);
      S.vel.copy(D);
      S.life = life * 0.9;
      S.size0 = 2.2 * s * M.cone; S.size1 = S.size0 * 1.3;
      S.stretch = (3.0 + R() * 1.6) * (cls === 'sniper' ? 1.5 : 1);
      S.c0.set(4 * bright, 2.1 * bright, 0.6 * bright, 1); S.c1.set(2.4 * bright, 0.9 * bright, 0.15 * bright, 0);
      S.sprite = SPR.CONE; S.flags = PF.ADD | PF.AXIS;
      S.fadeIn = 0; S.fadeOut = 0.4;
      pool.emit(S, now);
    }
    // side jets: muzzle brake (sniper, left + right) / ported barrel (magnum, up)
    if (M.side > 0) {
      for (let sgn = -1; sgn <= 1; sgn += 2) {
        if (cls === 'magnum') _q.copy(_t).addScaledVector(D, 0.35).normalize();
        else _q.copy(_sd).multiplyScalar(sgn).addScaledVector(D, -0.12).normalize();
        _W.copy(P).addScaledVector(D, -0.6 * s);
        tongue(pool, S, now, _W, _q, 1.5 * s * M.side, (2.2 + R() * 0.8) * 2.4 * M.side, life * 1.1, bright, SPR.PRONG0 + ((R() * 2) | 0), sgn > 0, 0.9);
        if (cls === 'magnum') break;
      }
    }
  } else {
    // suppressed: a small hot puff
    S.reset();
    S.pos.copy(P).addScaledVector(D, 1);
    S.life = 0.05;
    S.size0 = 1.6; S.size1 = 2.4;
    S.rot = R() * 6.283;
    S.c0.set(2.5 * bright, 1.8 * bright, 1.1 * bright, 0.8); S.c1.set(1, 0.6, 0.3, 0);
    S.sprite = SPR.SUPP; S.flags = PF.ADD;
    pool.emit(S, now);
  }

  // sparks / unburnt powder
  for (let i = 0; i < M.sparks; i++) {
    S.reset();
    S.pos.copy(P).addScaledVector(D, 2 * s);
    randCone(D, cls === 'shotgun' ? 0.12 : 0.05, R, _q);
    S.vel.copy(_q).multiplyScalar(500 + R() * 700);
    S.drag = 5; S.gravity = 0.3;
    S.life = 0.04 + R() * 0.07;
    S.size0 = 0.14 * s + 0.06; S.size1 = S.size0 * 0.6;
    S.stretch = 0.006;
    S.c0.set(9, 6, 2.5, 1); S.c1.set(4, 1.4, 0.3, 0.5);
    S.sprite = SPR.SPARK; S.flags = PF.ADD | PF.STRETCH | PF.MINPX;
    S.fadeIn = 0; S.fadeOut = 0.5;
    pool.emit(S, now);
  }

  // world-space follow-up at the on-screen muzzle position
  if (opts.viewmodel) fpPoint(worldPos, _q, W); else W.copy(worldPos);
  const S2 = fx.pool.spec;
  const sun = M.smoke > 0 ? sunVisibility(W) : 1;
  // smoke wisp: a curling, lit trail that hangs briefly (suppressors leak more)
  for (let i = 0; i < M.smoke * fx.scale; i++) {
    S2.reset();
    S2.pos.copy(W).addScaledVector(Wd, 2 + R() * 7);
    S2.vel.copy(Wd).multiplyScalar(25 + R() * 70);
    S2.vel.y += 10 + R() * 12;
    S2.drag = 2.4; S2.gravity = -0.035;
    S2.life = 1.0 + R() * 1.4;
    S2.size0 = 1.2 * M.scale; S2.size1 = (7 + R() * 8) * M.scale;
    S2.rot = R() * 6.283; S2.rotVel = (R() - 0.5) * 1.5;
    const a = cls === 'suppressed' ? 0.42 : 0.28;
    S2.c0.set(0.72, 0.71, 0.69, a); S2.c1.set(0.72, 0.71, 0.69, 0);
    S2.sprite = i === 0 ? SPR.WISP : SPR.SMOKE0 + 8; S2.frames = i === 0 ? 1 : 8;
    S2.flags = PF.LIT | PF.TURB | PF.NEARFADE;
    S2.fadeIn = 0.05; S2.fadeOut = 0.4; S2.sun = sun; S2.seed = R();
    fx.pool.emit(S2, now);
  }
  // sniper brake kicks a pressure puff sideways
  if (cls === 'sniper' && fx.scale > 0.5) {
    _q.crossVectors(Wd, _up);
    if (_q.lengthSq() < 1e-4) _q.set(1, 0, 0); else _q.normalize();
    for (let sgn = -1; sgn <= 1; sgn += 2) {
      S2.reset();
      S2.pos.copy(W).addScaledVector(_q, sgn * 3);
      S2.vel.copy(_q).multiplyScalar(sgn * (120 + R() * 60)).addScaledVector(Wd, 30);
      S2.drag = 4; S2.gravity = -0.02;
      S2.life = 0.8 + R() * 0.5;
      S2.size0 = 3; S2.size1 = 18 + R() * 8;
      S2.rot = R() * 6.283;
      S2.c0.set(0.75, 0.72, 0.66, 0.3); S2.c1.set(0.75, 0.72, 0.66, 0);
      S2.sprite = SPR.SMOKE0 + 6; S2.frames = 10;
      S2.flags = PF.LIT | PF.TURB | PF.NEARFADE | PF.SOFT;
      S2.sun = sun; S2.seed = R(); S2.fadeIn = 0.02; S2.fadeOut = 0.35;
      fx.pool.emit(S2, now);
    }
  }
  // heat haze just beyond the muzzle
  if (M.heat > 0 && fx.distort) {
    _q.copy(W).addScaledVector(Wd, 7 * M.scale);
    fx.distort.emit(now, _q, 0.16 + 0.05 * M.heat, 4 * M.scale, 11 * M.scale * M.heat, 0.9 * M.heat, Wd.x * 40, 25, Wd.z * 40, 0);
  }

  // light: world light at the (matched) world position; view light for the gun/hands
  if (M.light > 0 && fx.cvar('fx_muzzle_light', 1) > 0) {
    _q.copy(W).addScaledVector(Wd, 6);
    fx.lights.spawn(now, _q, 0xffa050, 9000 * M.light * bright * shotK, 380 * Math.sqrt(M.light), 0.06, { prio: 0, owner: null });
    if (view) fx.flashViewLight(P, D, M.light * bright * shotK);
  }
}
