// Per-object motion vectors for TAA (characters, ragdolls, thrown grenades, dropped weapons…).
// Static world geometry needs none (TAA reprojects it from depth), so this pass redraws only the
// scene's non-map, non-FX top-level objects with an override material, depth-tested against the
// opaque world depth (blitted in), writing uv motion (prev - cur, unjittered) with alpha = 1.
// Previous model matrices are kept per object (userData.rpVel, allocated once). Skinned meshes
// are skinned twice: with the current bones and with LAST FRAME'S bone matrices (a per-skeleton
// float texture copied from skeleton.boneMatrices once per frame), so swinging limbs and heads
// get exact motion vectors. Output: xy = uv motion (prev - cur), z = previous view depth (for
// TAA's disocclusion test), a = 1.
import * as THREE from 'three';
import { makeRT } from './common.js';

const _m = new THREE.Matrix4();

const VS = /* glsl */`
#include <common>
#include <batching_pars_vertex>
#include <skinning_pars_vertex>
uniform mat4 uPrevModel, uPrevVP, uCurVP;
#ifdef USE_SKINNING
uniform highp sampler2D uPrevBones;
uniform mat4 uPrevModelBMI;   // previous (modelMatrix * bindMatrixInverse)
mat4 rpPrevBone(const in float i) {
  int size = textureSize(uPrevBones, 0).x;
  int j = int(i) * 4;
  int x = j % size, y = j / size;
  return mat4(texelFetch(uPrevBones, ivec2(x, y), 0), texelFetch(uPrevBones, ivec2(x + 1, y), 0),
              texelFetch(uPrevBones, ivec2(x + 2, y), 0), texelFetch(uPrevBones, ivec2(x + 3, y), 0));
}
#endif
varying vec4 vCur, vPrev;
void main() {
  #include <batching_vertex>
  #include <skinbase_vertex>
  #include <begin_vertex>
  vec3 rpObj = transformed;
  #include <skinning_vertex>
  #include <project_vertex>
  vec4 lp = vec4(transformed, 1.0);
  #ifdef USE_BATCHING
    lp = batchingMatrix * lp;
  #endif
  #ifdef USE_INSTANCING
    lp = instanceMatrix * lp;
  #endif
  vCur = uCurVP * (modelMatrix * lp);
  #ifdef USE_SKINNING
    vec4 sv = bindMatrix * vec4(rpObj, 1.0);
    vec4 ps = rpPrevBone(skinIndex.x) * sv * skinWeight.x + rpPrevBone(skinIndex.y) * sv * skinWeight.y
            + rpPrevBone(skinIndex.z) * sv * skinWeight.z + rpPrevBone(skinIndex.w) * sv * skinWeight.w;
    vPrev = uPrevVP * (uPrevModelBMI * ps);
  #else
    vPrev = uPrevVP * (uPrevModel * lp);
  #endif
}`;

const FS = /* glsl */`
varying vec4 vCur, vPrev;
void main() {
  vec2 c = vCur.xy / max(vCur.w, 1e-5), p = vPrev.xy / max(vPrev.w, 1e-5);
  vec2 v = (p - c) * 0.5;
  if (any(isnan(v)) || any(isinf(v))) v = vec2(0.0);
  gl_FragColor = vec4(clamp(v, -1.0, 1.0), max(vPrev.w, 0.0), 1.0);
}`;

export class VelocityPass {
  constructor() {
    this.rt = makeRT(1, 1, {
      type: THREE.HalfFloatType, filter: THREE.NearestFilter, depth: true, name: 'rp.velocity',
      depthTexture: Object.assign(new THREE.DepthTexture(1, 1), { type: THREE.UnsignedIntType }),
    });
    this.frame = 0;
    this.drawn = 0;
    this.prevVP = new THREE.Matrix4();
    this.curVP = new THREE.Matrix4();
    const self = this;
    this.material = new THREE.ShaderMaterial({
      name: 'rp.velocity', vertexShader: VS, fragmentShader: FS,
      uniforms: {
        uPrevModel: { value: new THREE.Matrix4() }, uPrevVP: { value: this.prevVP }, uCurVP: { value: this.curVP },
        uPrevBones: { value: null }, uPrevModelBMI: { value: new THREE.Matrix4() },
      },
      side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
    });
    // per-draw: hand the object's previous model matrix to the shader, then advance it
    this.material.onBeforeRender = function (r, scene, cam, geo, obj) {
      const ud = obj.userData;
      let v = ud.rpVel;
      if (!v) v = ud.rpVel = { prev: new THREE.Matrix4(), cur: new THREE.Matrix4(), f: -10 };
      if (v.f !== self.frame) {
        v.prev.copy(v.f === self.frame - 1 ? v.cur : obj.matrixWorld);
        v.cur.copy(obj.matrixWorld);
        v.f = self.frame;
      }
      this.uniforms.uPrevModel.value.copy(v.prev);
      if (obj.isSkinnedMesh && obj.skeleton) {
        // previous (model * bindMatrixInverse) per mesh
        if (!v.pmb) { v.pmb = new THREE.Matrix4(); v.cmb = new THREE.Matrix4(); v.mbf = -10; }
        if (v.mbf !== self.frame) {
          const cur = _m.multiplyMatrices(obj.matrixWorld, obj.bindMatrixInverse);
          v.pmb.copy(v.mbf === self.frame - 1 ? v.cmb : cur);
          v.cmb.copy(cur);
          v.mbf = self.frame;
        }
        this.uniforms.uPrevModelBMI.value.copy(v.pmb);
        this.uniforms.uPrevBones.value = self._prevBones(obj.skeleton);
      }
      this.uniformsNeedUpdate = true;
      self.drawn++;
    };
    this.hidden = [];
    this.has = false;
  }

  get texture() { return this.rt.texture; }

  // Last frame's bone matrices for a skeleton, as a float texture laid out like boneTexture.
  _prevBones(sk) {
    const cur = sk.boneMatrices;
    if (!sk.boneTexture || !cur) return sk.boneTexture;   // first frame: no motion yet
    let p = sk.userData?.rpPrev;
    if (!p || p.cur.length !== cur.length) {
      const size = sk.boneTexture.image.width;
      const data = new Float32Array(cur.length);
      data.set(cur);
      const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.FloatType);
      tex.needsUpdate = true;
      p = { tex, data, cur: new Float32Array(cur), f: this.frame };
      (sk.userData ||= {}).rpPrev = p;
      return tex;
    }
    if (p.f !== this.frame) {
      // data <- last frame's matrices, cur <- this frame's (skeleton.update already ran)
      p.data.set(p.f === this.frame - 1 ? p.cur : cur);
      p.cur.set(cur);
      p.f = this.frame;
      p.tex.needsUpdate = true;
    }
    return p.tex;
  }

  setSize(w, h) {
    if (this.rt.width === w && this.rt.height === h) return;
    this.rt.setSize(w, h);
    const d = this.rt.depthTexture;
    if (d.image.width !== w || d.image.height !== h) {
      const n = new THREE.DepthTexture(w, h, d.type);
      d.dispose();
      this.rt.depthTexture = n;
    }
  }

  /**
   * scene: world scene; skip(o) -> true for top-level children that are static (map, sky, FX).
   * srcRT: the world render target whose depth is copied in.
   */
  render(renderer, scene, camera, srcRT, skip) {
    this.frame++;
    this.drawn = 0;
    const gl = renderer.getContext(), st = renderer.state, props = renderer.properties;
    renderer.setRenderTarget(this.rt);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, false, false);
    // any moving objects at all? (cheap: top-level scan)
    const hid = this.hidden; hid.length = 0;
    const ch = scene.children;
    let any = false;
    for (let i = 0; i < ch.length; i++) {
      const o = ch[i];
      if (!o.visible || o.isLight) continue;
      if (skip(o)) { o.visible = false; hid.push(o); } else any = true;
    }
    if (any) {
      const src = props.get(srcRT).__webglFramebuffer, dst = props.get(this.rt).__webglFramebuffer;
      if (src && dst) {
        st.bindFramebuffer(gl.READ_FRAMEBUFFER, src);
        st.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dst);
        const w = this.rt.width, h = this.rt.height;
        gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
        st.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      }
      renderer.setRenderTarget(this.rt);
      const ov = scene.overrideMaterial, bg = scene.background;
      scene.overrideMaterial = this.material; scene.background = null;
      const sm = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
      renderer.render(scene, camera);
      renderer.shadowMap.autoUpdate = sm;
      scene.overrideMaterial = ov; scene.background = bg;
    }
    for (let i = 0; i < hid.length; i++) hid[i].visible = true;
    this.has = any && this.drawn > 0;
  }

  dispose() { this.rt.dispose(); }
}
