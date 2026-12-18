// Top-down height field of the static world, for the material grime masks (antitile.js).
//   r = highest surface at (x, z)   (rendered from above)
//   g = lowest surface at (x, z)    (rendered from below)
// One RGBA16F texture, NearestFilter, ~6-12 units per texel (1024² max). Baked once per
// map on the game's WebGLRenderer in a few ms: two depth-tested draws of the map root with
// a tiny height shader and one combine pass. Transparent, alpha-tested (foliage) and decal
// meshes are skipped so awnings of cloth and palm canopies don't read as "ground".
import * as THREE from 'three';
import { SHARED } from './antitile.js';

const VS = /* glsl */`
varying float vY;
void main() {
  vec4 p = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    p = instanceMatrix * p;
  #endif
  p = modelMatrix * p;
  vY = p.y;
  gl_Position = projectionMatrix * viewMatrix * p;
}
`;
const FS = /* glsl */`
varying float vY;
void main() { gl_FragColor = vec4(vY, 0.0, 0.0, 1.0); }
`;
const COMBINE_FS = /* glsl */`
uniform sampler2D tMax, tMin;
varying vec2 vUv;
void main() {
  vec4 a = texture2D(tMax, vUv), b = texture2D(tMin, vUv);
  // alpha 0 = nothing drawn there (clear value): mark as 'no ground' (finite in half float)
  gl_FragColor = vec4(a.a > 0.5 ? a.r : -6e4, b.a > 0.5 ? b.r : -6e4, 0.0, 1.0);
}
`;

const skip = (o) => {
  const ms = Array.isArray(o.material) ? o.material : [o.material];
  return ms.some((m) => !m || m.transparent || (m.alphaTest ?? 0) > 0 || m.visible === false || /decal|foliage|glass|cloth|awning/i.test(m.name || ''))
    || /decal|foliage|tree|palm|player|bot|viewmodel/i.test(o.name || '') || o.userData?.noGround;
};

export function bakeGround(renderer, root, opts = {}) {
  if (!renderer || !root) return null;
  const t0 = performance.now();
  root.updateWorldMatrix?.(true, true);
  const box = new THREE.Box3();
  const src = [];
  root.traverse((o) => {
    if (!(o.isMesh || o.isInstancedMesh) || !o.visible || o.isSkinnedMesh || skip(o)) return;
    if (!o.geometry?.attributes?.position) return;
    src.push(o);
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    if (o.isInstancedMesh) { const b = new THREE.Box3(); o.computeBoundingBox?.(); if (o.boundingBox) box.union(b.copy(o.boundingBox).applyMatrix4(o.matrixWorld)); }
    else box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));
  });
  if (!src.length || box.isEmpty()) return null;
  const pad = 32;
  const x0 = box.min.x - pad, x1 = box.max.x + pad, z0 = box.min.z - pad, z1 = box.max.z + pad;
  const W = x1 - x0, D = z1 - z0;
  const texel = opts.texel || 6;
  const maxRes = opts.maxRes || 1024;
  const rx = Math.min(maxRes, Math.max(16, Math.ceil(W / texel)));
  const rz = Math.min(maxRes, Math.max(16, Math.ceil(D / texel)));

  const mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, side: THREE.DoubleSide });
  const scene = new THREE.Scene();
  const matI = mat.clone();
  for (const o of src) {
    let p;
    if (o.isInstancedMesh) { p = new THREE.InstancedMesh(o.geometry, matI, o.count); p.instanceMatrix = o.instanceMatrix; }
    else p = new THREE.Mesh(o.geometry, mat);
    p.matrixAutoUpdate = false; p.matrixWorldAutoUpdate = false;
    p.matrix.copy(o.matrixWorld); p.matrixWorld.copy(o.matrixWorld);
    p.frustumCulled = false;
    scene.add(p);
  }
  scene.matrixWorldAutoUpdate = false;
  const mk = () => new THREE.WebGLRenderTarget(rx, rz, {
    type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: true,
    minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false,
  });
  const yTop = box.max.y + 50, yBot = box.min.y - 50, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  // from above: screen up = -Z, so v = (z1 - z) / D
  const top = new THREE.OrthographicCamera(x0 - cx, x1 - cx, cz - z0, cz - z1, 0.1, yTop - yBot + 10);
  top.position.set(cx, yTop, cz); top.rotation.set(-Math.PI / 2, 0, 0); top.updateMatrixWorld(true);
  // from below: screen up = +Z; inverted top/bottom keeps the same uv layout
  const bot = new THREE.OrthographicCamera(x0 - cx, x1 - cx, z0 - cz, z1 - cz, 0.1, yTop - yBot + 10);
  bot.position.set(cx, yBot, cz); bot.rotation.set(Math.PI / 2, 0, 0); bot.updateMatrixWorld(true);

  const rtMax = mk(), rtMin = mk();
  const prevRT = renderer.getRenderTarget();
  const prevClear = renderer.getClearColor(new THREE.Color());
  const prevAlpha = renderer.getClearAlpha();
  const prevAuto = renderer.autoClear;
  const prevXR = renderer.xr?.enabled;
  if (renderer.xr) renderer.xr.enabled = false;
  renderer.autoClear = true;
  renderer.setClearColor(0x000000, 0);
  try {
    renderer.setRenderTarget(rtMax); renderer.render(scene, top);
    renderer.setRenderTarget(rtMin); renderer.render(scene, bot);
    const out = new THREE.WebGLRenderTarget(rx, rz, {
      type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false,
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false,
    });
    const quadMat = new THREE.ShaderMaterial({
      uniforms: { tMax: { value: rtMax.texture }, tMin: { value: rtMin.texture } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: COMBINE_FS, depthTest: false, depthWrite: false,
    });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), quadMat);
    q.frustumCulled = false;
    const qs = new THREE.Scene(); qs.add(q);
    renderer.setRenderTarget(out); renderer.render(qs, top);
    quadMat.dispose(); q.geometry.dispose();
    if (SHARED.groundRT) SHARED.groundRT.dispose();
    SHARED.groundRT = out;
    SHARED.atGround.value = out.texture;
    SHARED.atGroundXf.value.set(x0, z1, 1 / W, -1 / D);
    SHARED.groundReady = true;
  } finally {
    renderer.setRenderTarget(prevRT);
    renderer.setClearColor(prevClear, prevAlpha);
    renderer.autoClear = prevAuto;
    if (renderer.xr) renderer.xr.enabled = prevXR;
    rtMax.dispose(); rtMin.dispose(); mat.dispose(); matI.dispose();
  }
  const ms = performance.now() - t0;
  return { res: [rx, rz], texel: [W / rx, D / rz], meshes: src.length, ms: +ms.toFixed(1) };
}
