// Procedural breach charge world model (dropped / planted): a squat hexagonal shaped-charge
// canister on a three-leg standoff plate, olive drab with sand-tan straps, a brass arming
// collar, a round timer face and a ring LED synced to the beep. Original design.
import * as THREE from 'three';
import { World } from '../core/world.js';

let proto = null;
function buildProto() {
  const g = new THREE.Group();
  const mat = (color, rough = 0.8, metal = 0, emissive = 0x000000, ei = 0) =>
    new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive, emissiveIntensity: ei });
  const shell = mat(0x55583f, 0.7, 0.15);
  const strap = mat(0xb39a6e, 0.9);
  const steel = mat(0x3a3a38, 0.45, 0.7);
  const brass = mat(0xb48a3c, 0.38, 0.85);
  const face = mat(0x141612, 0.35, 0.1, 0xffb347, 0.35);
  const add = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz);
    o.castShadow = true; o.receiveShadow = true; g.add(o); return o;
  };
  // standoff plate + three splayed legs
  add(new THREE.CylinderGeometry(4.6, 4.9, 0.5, 6), steel, 0, 0.25, 0);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
    add(new THREE.BoxGeometry(0.7, 1.6, 0.7), steel, Math.cos(a) * 4.1, 0.8, Math.sin(a) * 4.1, 0, -a, 0.35);
  }
  // hexagonal canister body (slight taper) with two straps
  add(new THREE.CylinderGeometry(3.4, 3.9, 4.4, 6), shell, 0, 2.7, 0);
  for (const y of [1.6, 3.6]) add(new THREE.CylinderGeometry(3.75 + (y < 2 ? 0.1 : -0.15), 3.85 + (y < 2 ? 0.1 : -0.15), 0.55, 6), strap, 0, y, 0);
  // brass arming collar + dark timer face
  add(new THREE.CylinderGeometry(2.3, 2.6, 0.6, 18), brass, 0, 5.2, 0);
  add(new THREE.CylinderGeometry(2.0, 2.0, 0.16, 24), face, 0, 5.55, 0);
  // arming lever and a short whip antenna
  add(new THREE.BoxGeometry(2.6, 0.35, 0.55), steel, 1.6, 5.75, -1.4, 0, 0.5, 0);
  add(new THREE.CylinderGeometry(0.09, 0.14, 5.5, 5), steel, -1.9, 7.6, 1.1, 0.12, 0, 0.18);
  // ring LED around the face
  const led = add(new THREE.TorusGeometry(2.05, 0.16, 6, 24), mat(0x300000, 0.3, 0, 0xff3a10, 0), 0, 5.66, 0, Math.PI / 2);
  led.castShadow = false;
  g.userData.ledIndex = g.children.indexOf(led);
  proto = g;
}

export class BombModel {
  constructor() {
    this.obj = null;
    this.led = null;
    this.flash = 0;
  }
  ensure() {
    if (this.obj) return this.obj;
    if (!proto) buildProto();
    this.obj = proto.clone(true);
    // LED material is per-instance so it can blink. No PointLight: adding lights at runtime
    // would recompile every lit shader; the emissive LED + bloom reads as the blink.
    const led = this.obj.children[proto.userData.ledIndex];
    led.material = led.material.clone();
    this.led = led;
    return this.obj;
  }
  /** Add (parked far below the map) so renderer.precompile() warms its shaders at boot. */
  preload() {
    const o = this.ensure();
    if (!o.parent && World.scene) World.scene.add(o);
    o.position.set(0, -50000, 0);
    this.shown = false;
  }
  show(pos, yaw = 0) {
    const o = this.ensure();
    if (!o.parent && World.scene) World.scene.add(o);
    o.position.copy(pos);
    o.rotation.set(0, yaw * Math.PI / 180, 0);
    this.shown = true;
  }
  hide() { if (this.obj) this.obj.position.set(0, -50000, 0); this.shown = false; this.flash = 0; this._set(0); }
  blink() { this.flash = 1; }
  _set(v) {
    if (!this.led) return;
    this.led.material.emissiveIntensity = 0.3 + v * 8;
  }
  update(dt) {
    if (!this.shown) return;
    this.flash = Math.max(0, this.flash - dt * 7);
    this._set(this.flash);
  }
}
