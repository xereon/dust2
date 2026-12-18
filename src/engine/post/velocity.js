// Per-object motion vectors for TAA (characters, ragdolls, thrown grenades, dropped weapons…).
// Static world geometry needs none (TAA reprojects it from depth), so this pass redraws only the
// scene's non-map, non-FX top-level objects with an override material, depth-tested against the
// opaque world depth (blitted in), writing uv motion (prev - cur, unjittered) with alpha = 1.
// Previous model matrices are kept per object (userData.rpVel, allocated once). Skinned
// meshes are skinned with the current bones and moved by the previous model matrix: the
// object's motion is exact, limb animation within the frame is left to TAA's clip.
import * as THREE from 'three';
import { makeRT } from './common.js';

const VS = /* glsl */`
#include <common>
#include <batching_pars_vertex>
#include <skinning_pars_vertex>
uniform mat4 uPrevModel, uPrevVP, uCurVP;
varying vec4 vCur, vPrev;
void main() {
  #include <batching_vertex>
  #include <skinbase_vertex>
  #include <begin_vertex>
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
  vPrev = uPrevVP * (uPrevModel * lp);
}`;

const FS = /* glsl */`
varying vec4 vCur, vPrev;
void main() {
  vec2 c = vCur.xy / max(vCur.w, 1e-5), p = vPrev.xy / max(vPrev.w, 1e-5);
  vec2 v = (p - c) * 0.5;
  if (any(isnan(v)) || any(isinf(v))) v = vec2(0.0);
  gl_FragColor = vec4(clamp(v, -1.0, 1.0), 0.0, 1.0);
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
      uniforms: { uPrevModel: { value: new THREE.Matrix4() }, uPrevVP: { value: this.prevVP }, uCurVP: { value: this.curVP } },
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
      this.uniformsNeedUpdate = true;
      self.drawn++;
    };
    this.hidden = [];
    this.has = false;
  }

  get texture() { return this.rt.texture; }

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
