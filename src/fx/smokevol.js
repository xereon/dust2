// Volumetric smoke renderer (raymarched). Owns:
//   * one RGBA8 3D texture holding every smoke volume's voxel field (one z-slab each),
//   * tiling 3D noise + curl textures (generated on the GPU at first use),
//   * a half-resolution march target and the full-screen composite mesh (layer 5 FX).
// The march runs from the composite mesh's onBeforeRender (like three's Reflector), so it
// sees the same jittered camera and the same opaque depth as every other FX draw.
// Draw calls: 2 (march + upsample), only while a volume is alive.
import * as THREE from 'three';
import { World } from '../core/world.js';
import { shared, sunDirW } from './lighting.js';
import { VOL_N, FS_VERT, MARCH_FRAG, UPSAMPLE_FRAG, NOISE3D_FRAG } from './shaders/smokevol.js';

export { VOL_N };

const _v = new THREE.Vector2(), _c = new THREE.Color(), _p = new THREE.Vector3(), _n = new THREE.Vector3();

function fsMesh(material) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const m = new THREE.Mesh(g, material);
  m.frustumCulled = false;
  return m;
}

export class SmokeVolumeRenderer {
  /** dims: { GX, GY, GZ, CELL, MAXDIST } */
  constructor(scene, dims) {
    this.d = dims;
    this.SLAB = dims.GZ + 2;
    this.depth = this.SLAB * VOL_N;
    const { GX, GY } = dims;
    this.data = new Uint8Array(GX * GY * this.depth * 4);
    for (let i = 0; i < this.data.length; i += 4) { this.data[i + 1] = 255; this.data[i + 2] = 255; this.data[i + 3] = 255; }
    const t = new THREE.Data3DTexture(this.data, GX, GY, this.depth);
    t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping;
    t.unpackAlignment = 1;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    this.tex = t;
    this.dirty = false;

    const vec4s = () => { const a = []; for (let i = 0; i < VOL_N; i++) a.push(new THREE.Vector4(0, 0, 0, -1)); return a; };
    const vec3s = () => { const a = []; for (let i = 0; i < VOL_N; i++) a.push(new THREE.Vector3()); return a; };
    this.U = {
      tVol: { value: t }, tNoise: { value: null }, tCurl: { value: null },
      tDepth: shared.uDepth, uHasDepth: shared.uHasDepth, uNearFar: shared.uNearFar,
      uProjInv: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() },
      uRes: { value: new THREE.Vector2(1, 1) },
      uVolDim: { value: new THREE.Vector3(GX, GY, this.depth) },
      uCell: { value: dims.CELL }, uMaxDist: { value: dims.MAXDIST },
      uVO: { value: vec4s() }, uVB0: { value: vec4s() }, uVB1: { value: vec4s() }, uVK: { value: vec4s() },
      uAmbUp: { value: vec3s() }, uAmbDn: { value: vec3s() },
      uBlast: { value: null }, uCutA: { value: null }, uCutB: { value: null },
      uSunDir: { value: new THREE.Vector3() }, uSunCol: shared.uSunCol,
      uAlbedo: { value: new THREE.Vector3(0.78, 0.77, 0.75) },
      uTime: shared.uTime, uFrame: { value: 0 },
      uSteps: { value: 48 }, uSigma: { value: 1 / (dims.MFP || 20) }, uDetail: { value: 1 }, uLocalShadow: { value: 1 },
      uFog: { value: new THREE.Vector4(0, 0, 0, 0) }, uDebug: { value: 0 },
      uWindOff: { value: new THREE.Vector3() }, uWindDir: { value: new THREE.Vector3(1, 0, 0) },
      uErodeAnim: { value: 1 }, uWarm: { value: new THREE.Vector3(1, 1, 1) },
    };
    this._windT = 0;
    this.marchMat = new THREE.ShaderMaterial({
      name: 'fx-smoke-march', uniforms: this.U, vertexShader: FS_VERT, fragmentShader: MARCH_FRAG,
      depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    });
    this.marchMesh = fsMesh(this.marchMat);
    this.marchScene = new THREE.Scene();
    this.marchScene.add(this.marchMesh);
    this.marchCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.rt = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, stencilBuffer: false,
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false,
    });
    this.rt.texture.name = 'fx.smoke.march';

    this.UU = {
      tMarch: { value: this.rt.texture }, tDepth: shared.uDepth, uHasDepth: shared.uHasDepth, uNearFar: shared.uNearFar,
      uLowRes: { value: new THREE.Vector2(1, 1) }, uFullRes: { value: new THREE.Vector2(1, 1) }, uOn: { value: 0 },
    };
    this.compMat = new THREE.ShaderMaterial({
      name: 'fx-smoke-volume', uniforms: this.UU, vertexShader: FS_VERT, fragmentShader: UPSAMPLE_FRAG,
      transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    this.mesh = fsMesh(this.compMat);
    this.mesh.name = 'fx-smoke-volume';
    this.mesh.renderOrder = 11;
    this.mesh.userData.fx = true;
    this.mesh.layers.enable(5);
    this.mesh.visible = false;
    this.mesh.onBeforeRender = (renderer, sc, camera) => this._march(renderer, camera);
    scene?.add(this.mesh);
    this.enabled = true;
    this.scale = 0.5;
    this.frame = 0;
    this.active = 0;
  }

  /** Texel offset of cell (i,j,k) in slab s. */
  texel(s, i, j, k) { const { GX, GY } = this.d; return (((s * this.SLAB + 1 + k) * GY + j) * GX + i) * 4; }

  clearSlab(s) {
    const { GX, GY } = this.d;
    const a = this.texel(s, 0, 0, -1), b = a + GX * GY * this.SLAB * 4;
    const D = this.data;
    for (let i = a; i < b; i += 4) { D[i] = 0; D[i + 1] = 255; D[i + 2] = 255; D[i + 3] = 255; }
    this.dirty = true;
  }

  /** Per-volume uniforms. kind 0 = grenade smoke, 1 = fire column. */
  setVolume(slot, vol) {
    const U = this.U;
    if (!vol) { U.uVO.value[slot].w = -1; return; }
    const C = this.d.CELL;
    U.uVO.value[slot].set(vol.origin.x, vol.origin.y, vol.origin.z, slot * this.SLAB);
    // march box = filled voxel bounds + pad; the pad (one dilation cell) is hard-capped at
    // 64u so no part of the smoke (rim, ground creep, haze) can reach beyond bounds + 64u
    const P = Math.min(C, 64);
    U.uVB0.value[slot].set(vol.origin.x + vol.bmin[0] * C - P, vol.origin.y + vol.bmin[1] * C - P, vol.origin.z + vol.bmin[2] * C - P, vol.age);
    U.uVB1.value[slot].set(vol.origin.x + (vol.bmax[0] + 1) * C + P, vol.origin.y + (vol.bmax[1] + 1) * C + P, vol.origin.z + (vol.bmax[2] + 1) * C + P, Math.max(vol.maxD, 1));
    U.uVK.value[slot].set(vol.kind || 0, vol.densityScale ?? 1, vol.lightFade ?? 1, vol.hold);
    U.uAmbUp.value[slot].copy(vol.ambUp);
    U.uAmbDn.value[slot].copy(vol.ambDn);
  }

  /** Called once per frame by the smoke system. */
  update(nActive, blasts, cutA, cutB) {
    const U = this.U;
    U.uBlast.value = blasts; U.uCutA.value = cutA; U.uCutB.value = cutB;
    this.active = nActive;
    this.mesh.visible = this.enabled && nActive > 0;
    if (this.dirty && this.mesh.visible) { this.tex.needsUpdate = true; this.dirty = false; }
    const q = World.quality;
    U.uSteps.value = Math.round((World.cvar.fx_smoke_steps ?? 48));
    U.uDetail.value = q === 'low' ? 0 : 1;
    U.uLocalShadow.value = (World.cvar.fx_smoke_shadow ?? 1) > 0 ? 1 : 0;
    U.uDebug.value = World.cvar.fx_smoke_debug || 0;
    this.scale = World.cvar.fx_smoke_res ?? 0.5;
    const fog = World.map?.fog;
    if (fog?.color && fog.density) U.uFog.value.set(fog.color.r, fog.color.g, fog.color.b, fog.density);
    else U.uFog.value.w = 0;
    // round 6: wind drift / animated erosion / warm lit side (each 0 = round-5 look)
    const cv = World.cvar, wd = World.fx?.ambient?.wind;
    const ws = cv.fx_smoke_wind ?? 15, now = shared.uTime.value;
    const dt = Math.min(0.25, Math.max(0, now - (this._windLast ?? now)));
    this._windLast = now;
    this._windT = (this._windT + dt * ws) % 39000;            // lcm of the noise periods (520/300/125 u)
    const dx = wd ? wd.x : 0.86, dz = wd ? wd.z : 0.5, dl = Math.hypot(dx, dz) || 1;
    U.uWindOff.value.set(dx / dl * this._windT, 0, dz / dl * this._windT);
    U.uWindDir.value.set(dx / dl, Math.min(0.2, ws / 100), dz / dl);
    U.uErodeAnim.value = cv.fx_smoke_erode_anim ?? 1;
    const w = cv.fx_smoke_warm ?? 1;
    U.uWarm.value.set(1 + 0.07 * w, 1 + 0.01 * w, 1 - 0.09 * w);
  }

  _ensureNoise(renderer) {
    if (this.U.tNoise.value || this._noiseFailed) return !this._noiseFailed;
    try {
      this.U.tNoise.value = this._bake3D(renderer, 64, 0);
      this.U.tCurl.value = this._bake3D(renderer, 32, 1);
    } catch (e) {
      this._noiseFailed = true;
      console.warn('[fx] smoke noise bake failed', e);
      return false;
    }
    return true;
  }

  _bake3D(renderer, N, kind) {
    const rt = new THREE.WebGL3DRenderTarget(N, N, N, { type: THREE.UnsignedByteType, depthBuffer: false });
    const tex = rt.texture;
    tex.format = THREE.RGBAFormat;
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
    tex.generateMipmaps = false;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uZ: { value: 0 }, uN: { value: N }, uKind: { value: kind } },
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: NOISE3D_FRAG, depthTest: false, depthWrite: false,
    });
    const m = fsMesh(mat);
    const sc = new THREE.Scene(); sc.add(m);
    const prev = renderer.getRenderTarget(), prevAuto = renderer.autoClear;
    renderer.autoClear = false;
    for (let z = 0; z < N; z++) {
      mat.uniforms.uZ.value = z;
      renderer.setRenderTarget(rt, z);
      renderer.render(sc, this.marchCam);
    }
    renderer.setRenderTarget(prev);
    renderer.autoClear = prevAuto;
    m.geometry.dispose(); mat.dispose();
    this._noiseRTs = this._noiseRTs || [];
    this._noiseRTs.push(rt);
    return tex;
  }

  _march(renderer, camera) {
    const UU = this.UU;
    UU.uOn.value = 0;
    if (!this.enabled || this.active <= 0) return;
    if (camera !== World.camera && !camera.userData?.fxDepth) return;
    if (!this._ensureNoise(renderer)) return;
    const target = renderer.getRenderTarget();
    if (target) _v.set(target.width, target.height); else renderer.getDrawingBufferSize(_v);
    const s = Math.max(0.25, Math.min(1, this.scale));
    const w = Math.max(1, Math.ceil(_v.x * s)), h = Math.max(1, Math.ceil(_v.y * s));
    if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    const U = this.U;
    U.uProjInv.value.copy(camera.projectionMatrixInverse);
    U.uCamWorld.value.copy(camera.matrixWorld);
    U.uRes.value.set(w, h);
    U.uSunDir.value.copy(sunDirW);
    this.frame = (this.frame + 1) % 4096;
    U.uFrame.value = (World.cvar.fx_smoke_tjitter ?? 1) > 0 ? this.frame : 0;
    const prevAuto = renderer.autoClear;
    const xr = renderer.xr?.enabled;
    if (renderer.xr) renderer.xr.enabled = false;
    renderer.autoClear = false;
    const activeMip = renderer.getActiveMipmapLevel?.() ?? 0, activeFace = renderer.getActiveCubeFace?.() ?? 0;
    renderer.setRenderTarget(this.rt);
    renderer.render(this.marchScene, this.marchCam);
    renderer.setRenderTarget(target, activeFace, activeMip);
    renderer.autoClear = prevAuto;
    if (renderer.xr) renderer.xr.enabled = xr;
    UU.uLowRes.value.set(w, h);
    UU.uFullRes.value.copy(_v);
    UU.uOn.value = 1;
  }

  /** Irradiance above / below a point from the renderer's GI (falls back to the scanned hemisphere). */
  static ambient(pos, outUp, outDn) {
    const rp = World.renderer;
    const k = World.cvar.fx_smoke_ambient ?? 1;
    if (rp?.ambientAt && rp.gi?.data) {
      try {
        rp.ambientAt(pos, _n.set(0, 1, 0), _c); outUp.set(_c.r, _c.g, _c.b);
        rp.ambientAt(pos, _n.set(0, -1, 0), _c); outDn.set(_c.r, _c.g, _c.b);
        // GI probes give irradiance directly (measured on Qasr: ~0.8 up vs 3.3 sun)
        outUp.multiplyScalar(k); outDn.multiplyScalar(k);
        // keep half the probe tint: full GI colour turned grey smoke brown indoors
        for (const o of [outUp, outDn]) { const l = (o.x + o.y + o.z) / 3; o.x = (o.x + l) * 0.5; o.y = (o.y + l) * 0.5; o.z = (o.z + l) * 0.5; }
        if (outUp.x + outUp.y + outUp.z > 1e-3) return;
      } catch { /* fall through */ }
    }
    outUp.copy(shared.uSkyCol.value).multiplyScalar(k);
    outDn.copy(shared.uGroundCol.value).multiplyScalar(k);
  }

  dispose() {
    this.rt.dispose(); this.tex.dispose();
    for (const r of this._noiseRTs || []) r.dispose();
  }
}

