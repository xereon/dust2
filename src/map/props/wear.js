// Street wear decal: one quad cut from the wear atlas (tex.js WEAR cells). Wall decals face
// local +Z with the origin at their bottom centre (sit 0.35u proud of the wall); floor decals lie
// in local XZ facing +Y. No colliders. rot: in-plane rotation, degrees.
import * as THREE from 'three';
import { PropBuilder } from './core.js';
import { wearUV } from './tex.js';

export function wear(cell = 0, w = 24, h = 24, floor = false, rot = 0, col = null) {
  const pb = new PropBuilder('wear', `${cell}:${w}:${h}:${floor}:${rot}`);
  const g = new THREE.PlaneGeometry(w, h);
  const { u0, u1, v0, v1 } = wearUV(cell);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + (u1 - u0) * uv.getX(i), v0 + (v1 - v0) * uv.getY(i));
  g.rotateZ(rot * Math.PI / 180);
  if (floor) { g.rotateX(-Math.PI / 2); g.translate(0, 0.3, 0); } else g.translate(0, h / 2, 0.35);
  pb.add('wear', g, null, col || [1, 1, 1]);
  return pb.finish();
}
