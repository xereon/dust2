// Heat haze / shock distortion: one instanced draw of screen-space refraction sprites.
// Right before the draw (onBeforeRender) the current colour buffer (world + every FX drawn
// so far) is blitted into a private texture, which the sprites sample with an animated
// noise offset. Used by muzzle flashes (brief), fire (continuous shimmer) and explosions
// (expanding shock ring + hot air). Draw calls: 1 (+1 blit), only while a sprite lives.
import * as THREE from 'three';
import { World } from '../core/world.js';
import { shared } from './lighting.js';
import { queueRange } from './util.js';

const STRIDE = 12;
const _v = new THREE.Vector2();

const VERT = /* glsl */`
precision highp float;
attribute vec2 corner;
attribute vec4 a0;   // pos.xyz, t0
attribute vec4 a1;   // life, size0, size1, strength
attribute vec4 a2;   // drift vel.xyz, kind (0 haze blob, 1 shock ring)
uniform float uTime;
varying vec2 vLocal;
varying float vStr;
varying float vKind;
varying float vSeed;
varying float vViewZ;
varying float vX;
void main() {
  float age = uTime - a0.w;
  if (age < 0.0 || age >= a1.x) { gl_Position = vec4(0.0, 0.0, -2.0, 1.0); return; }
  float x = age / a1.x;
  vec3 pos = a0.xyz + a2.xyz * age;
  float size = mix(a1.y, a1.z, a2.w > 0.5 ? 1.0 - (1.0 - x) * (1.0 - x) * (1.0 - x) : x);
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  mv.xy += corner * size;
  gl_Position = projectionMatrix * mv;
  vLocal = corner;
  vStr = a1.w * (a2.w > 0.5 ? (1.0 - x) : sin(3.14159 * min(1.0, x * 1.4)) * (1.0 - x * 0.4));
  vKind = a2.w;
  vSeed = fract(a0.w * 7.31 + a0.x * 0.013);
  vViewZ = -mv.z;
  vX = x;
}`;

const FRAG = /* glsl */`
precision highp float;
uniform sampler2D tScene;
uniform sampler2D uDepth;
uniform float uHasDepth;
uniform vec2 uNearFar;
uniform vec2 uRes;
uniform float uTime;
uniform float uAmount;
varying vec2 vLocal;
varying float vStr;
varying float vKind;
varying float vSeed;
varying float vViewZ;
varying float vX;
float h12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h12(i), h12(i + vec2(1, 0)), f.x), mix(h12(i + vec2(0, 1)), h12(i + vec2(1, 1)), f.x), f.y);
}
float linDepth(float d) {
  float n = uNearFar.x, f = uNearFar.y;
  return 2.0 * n * f / (f + n - (d * 2.0 - 1.0) * (f - n));
}
void main() {
  float r = length(vLocal);
  if (r > 1.0) discard;
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 off;
  float m;
  if (vKind > 0.5) {
    // shock ring: a thin refracting shell, pushes the image radially
    m = smoothstep(0.55, 0.85, r) * (1.0 - smoothstep(0.85, 1.0, r));
    off = normalize(vLocal + 1e-4) * m * 0.03;
  } else {
    // rising heat shimmer: two scrolling noise layers
    vec2 q = vLocal * 2.2 + vec2(vSeed * 17.0, -uTime * 2.6);
    vec2 n = vec2(vn(q) - 0.5, vn(q + 31.7) - 0.5) + 0.5 * vec2(vn(q * 2.3 + 7.0) - 0.5, vn(q * 2.3 + 3.0) - 0.5);
    m = (1.0 - smoothstep(0.3, 1.0, r));
    off = n * m * 0.012;
  }
  float s = vStr * uAmount;
  // only refract what is behind the sprite
  if (uHasDepth > 0.5) {
    float z = linDepth(texture2D(uDepth, uv).r);
    s *= clamp((z - vViewZ) / 20.0, 0.0, 1.0);
  }
  // scale with distance so far haze stays subtle in pixels
  s *= clamp(300.0 / max(vViewZ, 1.0), 0.15, 1.5);
  if (s * m < 0.002) discard;
  vec3 c = texture2D(tScene, uv + off * s).rgb;
  float a = clamp(m * 1.5, 0.0, 1.0) * clamp(s * 4.0, 0.0, 1.0);
  gl_FragColor = vec4(c * a, a);
}`;

export class Distortion {
  constructor(scene, capacity = 160) {
    this.cap = capacity;
    this.data = new Float32Array(capacity * STRIDE);
    for (let i = 0; i < capacity; i++) this.data[i * STRIDE + 4] = 0; // life 0 = dead
    this.buf = new THREE.InstancedInterleavedBuffer(this.data, STRIDE, 1).setUsage(THREE.DynamicDrawUsage);
    const g = new THREE.InstancedBufferGeometry();
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(12), 3));
    g.setAttribute('corner', new THREE.Float32BufferAttribute([-1, -1, 1, -1, 1, 1, -1, 1], 2));
    for (let i = 0; i < 3; i++) g.setAttribute('a' + i, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4));
    g.instanceCount = 0;
    this.geo = g;
    this.rt = null;
    this.U = {
      tScene: { value: null }, uDepth: shared.uDepth, uHasDepth: shared.uHasDepth, uNearFar: shared.uNearFar,
      uRes: { value: new THREE.Vector2(1, 1) }, uTime: shared.uTime, uAmount: { value: 1 },
    };
    this.material = new THREE.ShaderMaterial({
      name: 'fx-distort', uniforms: this.U, vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthWrite: false, depthTest: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.name = 'fx-distort';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 40;
    this.mesh.userData.fx = true;
    this.mesh.layers.enable(5);
    this.mesh.visible = false;
    this.mesh.onBeforeRender = (renderer, sc, camera) => this._capture(renderer, camera);
    scene?.add(this.mesh);
    this.head = 0; this.used = 0; this.dmin = Infinity; this.dmax = -1;
    this.endT = -1;
    this.failed = false;
  }

  /** kind 0: heat blob drifting with vel; kind 1: shock ring. */
  emit(now, pos, life, size0, size1, strength, vx = 0, vy = 0, vz = 0, kind = 0, delay = 0) {
    if ((World.cvar.fx_distort ?? 1) <= 0 || this.failed) return;
    const i = this.head;
    this.head = (i + 1) % this.cap;
    if (this.used < this.cap) this.used++;
    const d = this.data, o = i * STRIDE;
    d[o] = pos.x; d[o + 1] = pos.y; d[o + 2] = pos.z; d[o + 3] = now + delay;
    d[o + 4] = life; d[o + 5] = size0; d[o + 6] = size1; d[o + 7] = strength;
    d[o + 8] = vx; d[o + 9] = vy; d[o + 10] = vz; d[o + 11] = kind;
    if (i < this.dmin) this.dmin = i;
    if (i > this.dmax) this.dmax = i;
    this.endT = Math.max(this.endT, now + delay + life);
  }

  flush(now) {
    this.U.uAmount.value = World.cvar.fx_distort ?? 1;
    this.mesh.visible = !this.failed && now < this.endT && this.U.uAmount.value > 0;
    this.geo.instanceCount = this.used;
    if (this.dmax < 0) return;
    queueRange(this.buf, this.dmin * STRIDE, (this.dmax - this.dmin + 1) * STRIDE);
    this.dmin = Infinity; this.dmax = -1;
  }

  _capture(renderer, camera) {
    this.U.tScene.value = null;
    const amount = World.cvar.fx_distort ?? 1;
    this.U.uAmount.value = 0;
    const target = renderer.getRenderTarget();
    if (!target || this.failed || camera !== World.camera) return;
    const w = target.width, h = target.height;
    if (!this.rt || this.rt.width !== w || this.rt.height !== h || this.rt.texture.type !== target.texture.type) {
      this.rt?.dispose();
      this.rt = new THREE.WebGLRenderTarget(w, h, {
        type: target.texture.type, format: THREE.RGBAFormat, depthBuffer: false,
        minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false,
      });
      const gl = renderer.getContext();
      const pr = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), pd = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
      renderer.initRenderTarget(this.rt);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, pr);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, pd);
      this._checked = false;
    }
    const gl = renderer.getContext(), props = renderer.properties;
    const src = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
    const dst = props.get(this.rt).__webglFramebuffer;
    if (!dst) return;
    const prevRead = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
    const scissor = gl.isEnabled(gl.SCISSOR_TEST);
    if (scissor) gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, src);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dst);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, prevRead);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, src);
    if (scissor) gl.enable(gl.SCISSOR_TEST);
    if (!this._checked) {
      this._checked = true;
      if (gl.getError() !== gl.NO_ERROR) { this.failed = true; this.mesh.visible = false; return; }
    }
    this.U.tScene.value = this.rt.texture;
    this.U.uRes.value.set(w, h);
    this.U.uAmount.value = amount;
  }

  clear() { for (let i = 0; i < this.cap; i++) this.data[i * STRIDE + 4] = 0; this.dmin = 0; this.dmax = this.cap - 1; this.endT = -1; }
  dispose() { this.rt?.dispose(); this.geo.dispose(); this.material.dispose(); }
}
