// Scanned hero clutter (CC0, Poly Haven; see assets/CREDITS.md): a minimal glTF 2.0 reader and
// an instancer. Models live in assets/models/<id>/<id>.gltf (simplified with gltfpack to ~3k
// tris, external .bin and 1K jpg maps: albedo, ARM (AO/rough/metal) or rough, GL normal).
//
// Everything goes through our pipeline: geometry is read straight from the buffers and every
// primitive gets a plain MeshStandardMaterial built here (built-in material -> it carries the
// world pass's second MRT output, CONTRACT §8b). Placements of one model share InstancedMeshes
// (one draw per primitive). Loading never throws: a model that fails to load (or Node, where
// fetch cannot read file URLs) is reported as null, and the caller places its procedural prop.
import * as THREE from 'three';

const BASE = new URL('../../../assets/models/', import.meta.url);
/** Source units per metre (the glTF files are in metres, Y up). */
export const UNITS_PER_M = 39.37;

const CT = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

function readAccessor(g, bins, i) {
  const a = g.accessors[i], bv = g.bufferViews[a.bufferView], T = CT[a.componentType], n = NC[a.type];
  const buf = bins[bv.buffer], off = (bv.byteOffset || 0) + (a.byteOffset || 0);
  const stride = bv.byteStride || 0, es = T.BYTES_PER_ELEMENT;
  if (!stride || stride === n * es) return new T(buf.slice(off, off + a.count * n * es));
  const out = new T(a.count * n), src = new DataView(buf);
  const get = { 5126: 'getFloat32', 5123: 'getUint16', 5125: 'getUint32', 5121: 'getUint8', 5122: 'getInt16', 5120: 'getInt8' }[a.componentType];
  for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = src[get](off + k * stride + c * es, true);
  return out;
}

const texLoader = typeof document !== 'undefined' ? new THREE.TextureLoader() : null;
async function loadTex(dir, g, ref, srgb) {
  if (!ref || !texLoader) return null;
  const img = g.images[g.textures[ref.index].source];
  const t = await texLoader.loadAsync(new URL(img.uri, dir).href);
  t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

async function buildMaterial(dir, g, mi) {
  const m = g.materials?.[mi] || {};
  const pbr = m.pbrMetallicRoughness || {};
  const [map, rough, nrm] = await Promise.all([
    loadTex(dir, g, pbr.baseColorTexture, true), loadTex(dir, g, pbr.metallicRoughnessTexture, false), loadTex(dir, g, m.normalTexture, false)]);
  const mat = new THREE.MeshStandardMaterial({
    name: 'asset:' + (m.name || mi),
    color: new THREE.Color().fromArray((pbr.baseColorFactor || [1, 1, 1]).slice(0, 3)),
    roughness: pbr.roughnessFactor ?? 1, metalness: pbr.metallicFactor ?? 0,
  });
  if (map) mat.map = map;
  if (rough) { mat.roughnessMap = rough; if ((pbr.metallicFactor ?? 0) > 0) mat.metalnessMap = rough; }
  if (nrm) { mat.normalMap = nrm; const s = m.normalTexture.scale ?? 1; mat.normalScale.set(s, s); }
  if (m.alphaMode === 'MASK') mat.alphaTest = m.alphaCutoff ?? 0.5;
  if (m.doubleSided) mat.side = THREE.DoubleSide;
  return mat;
}

/** Load one model: { id, parts: [{ geometry, material }], size: Vector3 (metres) } or null. */
export async function loadModel(id) {
  try {
    const dir = new URL(`${id}/`, BASE);
    const res = await fetch(new URL(`${id}.gltf`, dir));
    if (!res.ok) return null;
    const g = await res.json();
    const bins = await Promise.all(g.buffers.map(async (b) => (await fetch(new URL(b.uri, dir))).arrayBuffer()));
    const mats = new Map();
    const parts = [];
    const box = new THREE.Box3();
    const walk = async (ni, parent) => {
      const nd = g.nodes[ni];
      const M = new THREE.Matrix4();
      if (nd.matrix) M.fromArray(nd.matrix);
      else M.compose(new THREE.Vector3().fromArray(nd.translation || [0, 0, 0]), new THREE.Quaternion().fromArray(nd.rotation || [0, 0, 0, 1]), new THREE.Vector3().fromArray(nd.scale || [1, 1, 1]));
      M.premultiply(parent);
      if (nd.mesh != null) {
        for (const p of g.meshes[nd.mesh].primitives) {
          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.BufferAttribute(readAccessor(g, bins, p.attributes.POSITION), 3));
          if (p.attributes.NORMAL != null) geo.setAttribute('normal', new THREE.BufferAttribute(readAccessor(g, bins, p.attributes.NORMAL), 3));
          if (p.attributes.TEXCOORD_0 != null) geo.setAttribute('uv', new THREE.BufferAttribute(readAccessor(g, bins, p.attributes.TEXCOORD_0), 2));
          if (p.indices != null) geo.setIndex(new THREE.BufferAttribute(readAccessor(g, bins, p.indices), 1));
          geo.applyMatrix4(M);
          if (!geo.attributes.normal) geo.computeVertexNormals();
          geo.computeBoundingBox(); box.union(geo.boundingBox);
          const mk = p.material ?? -1;
          if (!mats.has(mk)) mats.set(mk, await buildMaterial(dir, g, mk));
          parts.push({ geometry: geo, material: mats.get(mk) });
        }
      }
      for (const c of nd.children || []) await walk(c, M);
    };
    const scene = g.scenes[g.scene ?? 0];
    for (const ni of scene.nodes) await walk(ni, new THREE.Matrix4());
    if (!parts.length) return null;
    // origin at the bottom centre
    const c = box.getCenter(new THREE.Vector3());
    for (const pt of parts) { pt.geometry.translate(-c.x, -box.min.y, -c.z); pt.geometry.computeBoundingSphere(); }
    return { id, parts, size: box.getSize(new THREE.Vector3()) };
  } catch (err) {
    if (typeof document !== 'undefined') console.warn(`[assets] ${id} failed to load:`, err.message);
    return null;
  }
}

export async function loadModels(ids) {
  const out = {};
  const list = await Promise.all(ids.map((id) => loadModel(id)));
  ids.forEach((id, i) => { if (list[i]) out[id] = list[i]; });
  return out;
}

/** Instanced placements, Source coords: place(id, [x, y, z], yawDeg, scale); build() -> Group. */
export class Instancer {
  constructor(models) { this.models = models; this.at = new Map(); this.count = 0; }
  has(id) { return !!this.models[id]; }
  place(id, [x, y, z], yaw = 0, scale = 1, tilt = 0) {
    if (!this.models[id]) return false;
    if (!this.at.has(id)) this.at.set(id, []);
    this.at.get(id).push([x, y, z, yaw, scale, tilt]);
    this.count++;
    return true;
  }
  build() {
    const root = new THREE.Group();
    root.name = 'assets';
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
    for (const [id, list] of this.at) {
      for (const part of this.models[id].parts) {
        const im = new THREE.InstancedMesh(part.geometry, part.material, list.length);
        list.forEach(([x, y, z, yaw, sc, tilt], i) => {
          e.set(tilt * Math.PI / 180, yaw * Math.PI / 180, 0, 'YXZ'); q.setFromEuler(e);
          p.set(x, z, -y); s.setScalar(UNITS_PER_M * sc);
          im.setMatrixAt(i, M.compose(p, q, s));
        });
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingSphere(); im.computeBoundingBox?.();
        im.name = `asset_${id}`;
        im.castShadow = true; im.receiveShadow = true;
        im.userData.static = true; im.userData.noGI = true; im.userData.noGround = true;
        root.add(im);
      }
    }
    return root;
  }
}
