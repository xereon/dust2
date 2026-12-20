// Procedural PBR material library. See CONTRACT.md §5.
//
//   await TextureLib.ready                       // bakes every material on the GPU (once)
//   TextureLib.material('plaster_wall')          // cached MeshStandardMaterial, mesh uvs
//   TextureLib.material('plaster_wall', { world: true })   // world-space box projection:
//        no uvs needed, texel density = TextureLib.info(key).world units per tile
//   opts: { repeat: n | [x,y], offset: [x,y], tint: color, world: bool | unitsPerTile,
//           scale: k (multiplies world tile size), antiTile: bool, macro: number,
//           side, alphaTest }
//   TextureLib.maps(key) -> { map, normalMap, roughnessMap, metalnessMap, aoMap }
//        roughness/metalness/ao share one ORM texture (R=AO, G=rough, B=metal, glTF style)
//   TextureLib.decal(type) -> Texture (RGBA, sRGB) with .normalMap (and .userData.normalMap)
//   TextureLib.detailNormal() -> tiling high-frequency normal map
//
// Next-gen surface options (all compile-time per material, cached by option set):
//   pom: bool      parallax occlusion through ORM.a (default on for stone/brick/adobe keys
//                  at high/ultra; cvars r_pom 0/1, r_pom_shadow 0..1, r_pom_scale)
//   mid: bool      ~1 m joint/edge relief (0.15, fades 8-15 m) + ~8 m +-8% albedo/roughness macro, Toksvig, matte floor (masonry/ground,
//                  medium+)
//   detail: bool   micro detail normal (plaster grain / stone pitting / wood fibre), default
//                  on at medium+
//   grime: bool    world-space masks from the ground height field: dirt at wall feet,
//                  run-off under wall tops, sand banked against walls (default on for
//                  masonry/ground keys at medium+; cvar r_grime)
//   paint: bool    read the `paint` vertex attribute (vec4, 0..1 per channel):
//                    R = reveal the layer material (opts.layer)   G = dust / sand drift
//                    B = grime / soot                              A = wetness -> puddles
//                  every channel fills the base surface's low areas (joints, mortar) first
//   layer: key | { key, amount, feet, soft }   second material height-blended under/over
//                  the base (plaster over brick, sand into paving joints); amount = constant
//                  coverage, feet = extra coverage at wall feet (needs grime)
//   dust: color    tint of the dust/sand channel (default pale sand)
//   TextureLib.bakeGround(root) builds the ground field (done automatically from World.map
//   the first time a grime material compiles); TextureLib.setSunDir(v) for labs.
//
// Per-pixel budget (fragment taps on top of the 3-4 a plain anti-tiled material costs):
//   POM (high): 4..12 linear + 4 refine ORM taps, x2 on anti-tiled keys, + 6 for the sun
//     self-shadow; ultra 6..20. Fewer layers head-on (min steps), skipped past 560u and
//     at grazing < ~5 deg. On the stone/brick/adobe keys only. Typical frame: floors and
//     walls inside ~300u cover ~30-40% of the screen -> ~6-10M extra taps at 1080p, about
//     0.3-0.6 ms on a mid-range desktop GPU; r_pom 0 removes it at runtime (uniform branch).
//   grime: 1 noise + 2-3 ground taps on walls, 13 on floors (low-res, nearest, cached).
//   detail normal: 1 tap, faded out past 360u. layer: 3 taps where its mask > 0.
//   scanned base (r_scanned): same taps as the bake it replaces; KTX2/BC7 sets cost ~10 MB
//     VRAM per 2K set, ~3.5 MB per 1K set (~80 MB for all 13 in use, vs ~370 MB as RGBA8).
//   round 6 (ride with r_scanned): close detail 0 extra taps (alpha of the detail tap),
//     edge wear 2 ground taps on walls, sill streaks 1 ground tap on walls.
//   mid (R5): 1 relief tap (joint/edge-masked, faded 315-590u; none on sand) + 2 shared-noise taps; Toksvig + matte floor are ALU only.
//   Boot: everything is still baked lazily on first use; ground field ~5-40 ms once.
//   Ultra: POM keys bake at 1024²; hero keys stay 1024² (2048² opt-in: ?tex2k / setHiRes).
//   Every bake ends in a tiny readback (sync) so queued bakes never pile up transient
//   render targets, and material bakes are probed (AO/albedo) and rebaked smaller if empty.
//
// Every map comes from one height field + masks per material (src/art/gen/*.js), so
// albedo, normal, roughness and AO correlate. Baked into render targets on the game's
// WebGLRenderer (zero copy); with no renderer available it bakes on a private context
// and reads back into DataTextures; in Node it degrades to flat colours.
import * as THREE from 'three';
import { World } from '../core/world.js';
import { Dbg } from '../core/debug.js';
import { Baker } from './gpu.js';
import { installPatch, atNoiseTexture, SHARED } from './antitile.js';
import { bakeGround } from './groundfield.js';
import { defCvar } from '../core/cvars.js';
import { DEFS, DECALS, DETAIL, DETAILS, FALLBACK } from './gen/index.js';
import { SCANNED, scanWorld } from './gen/scanned.js';
import { LIB, LIB_GROUND, LIB_WOOD } from './gen/lib.js';

const state = {
  scans: new Map(), scanPending: new Map(), scanFailed: new Set(),
  renderer: null,
  promise: null,
  baked: new Map(),       // key -> { map, normalMap, orm, target }
  decals: new Map(),
  details: new Map(),     // detail_grain / detail_stone / detail_fibre -> normal texture
  detailUsers: new Map(), // detail key -> Set(uniform set)
  layerUsers: new Map(),  // layer material key -> Set(uniform set)
  detail: null,
  mats: new Map(),        // cacheKey -> material
  byKey: new Map(),       // key -> Set(material) for late binding
  stats: { ms: 0, perKey: {}, mode: 'none' },
};

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

defCvar('r_pom', 1, 0, 1, 'parallax occlusion mapping on stone/brick/adobe (high/ultra)');
defCvar('r_pom_shadow', 1, 0, 1, 'parallax self-shadowing toward the sun');
defCvar('r_pom_scale', 1, 0, 3, 'parallax depth multiplier');
defCvar('r_mid', 1, 0, 2, 'R5 mid-scale pass: faint joint/edge relief (fades 8-15 m), +-8% macro albedo/roughness, Toksvig, matte floor 0.75 on plaster/stone');
defCvar('r_scanned', World.params?.get?.('scanned') === '0' ? 0 : 1, 0, 1, 'photoscanned CC0 base layers (gen/scanned.js); 0 = procedural bake (live)');
defCvar('r_wood2', 1, 0, 1, 'round-6 wood grain (irregular rings, grain normal, +-10% per plank); only with r_scanned 1; live (rebakes wood)');
defCvar('r_detail_close', 1, 0, 1, 'round-6 close-range (<3 m) detail albedo + normal boost; 0 = previous look');
defCvar('r_wear', 1, 0, 1, 'round-6 edge wear (texture arrises + wall tops / outer corners); 0 = previous look');
defCvar('r_streaks', 1, 0, 1, 'round-6 water/dust streaks below sills, ledges, pipes; 0 = previous look');
defCvar('r_grime', 1, 0, 1, 'world-space grime: dirt at wall feet, run-off, sand banks');

const Q = () => World.quality || 'high';
const hiQ = () => Q() === 'high' || Q() === 'ultra';
// POM march budget per quality: max linear steps (grazing), min steps (head-on)
const POM_STEPS = { high: [12, 4], ultra: [20, 6] };

function qualityScale() {
  const q = World.quality || 'high';
  return q === 'low' ? 0.5 : 1;
}

function resolveRenderer() {
  if (state.renderer) return state.renderer;
  const r = World.renderer;
  if (r?.renderer?.isWebGLRenderer) return r.renderer;
  if (r?.isWebGLRenderer) return r;
  return null;
}

function drawCanvas(def, size) {
  if (!def.canvas || typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  def.canvas(ctx, size);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;     // sampled as raw data inside the bake shader
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  return t;
}

// Private-context path: bake, read back to DataTextures usable on any renderer.
function readBack(r, baked, size, def) {
  const out = {};
  const names = ['map', 'normalMap', 'orm'];
  baked.target.textures.forEach((tex, i) => {
    const buf = new Uint8Array(size * size * 4);
    r.readRenderTargetPixels(baked.target, 0, 0, size, size, buf, undefined, i);
    const t = new THREE.DataTexture(buf, size, size, THREE.RGBAFormat);
    t.wrapS = t.wrapT = tex.wrapS;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = tex.anisotropy;
    t.colorSpace = i === 0 ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.name = tex.name;
    t.needsUpdate = true;
    out[names[i]] = t;
  });
  baked.target.dispose();
  return out;
}

// ---- baking ------------------------------------------------------------------------------
// ready: sets up the baker and compiles every material's field shader in parallel
// (KHR_parallel_shader_compile where available). Materials, decals and the detail normal
// are baked lazily on first material()/maps()/decal()/detailNormal() request, synchronously (GPU work is queued, not waited on), so
// GPU time is only spent on surfaces the map actually uses. ?texeager bakes everything.

function initBaker() {
  if (state.baker || state.stats.mode === 'flat') return state.baker;
  if (typeof document === 'undefined' && typeof OffscreenCanvas === 'undefined') { state.stats.mode = 'flat'; return null; }
  let r = resolveRenderer();
  let own = false;
  if (!r) {
    try {
      const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(4, 4) : document.createElement('canvas');
      r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true });
      own = true;
    } catch (e) {
      Dbg.warn('TextureLib: no WebGL, using flat colours', e);
      state.stats.mode = 'flat';
      return null;
    }
  }
  state.stats.mode = own ? 'readback' : 'gpu';
  state.own = own;
  state.r = r;
  const baker = new Baker(r);
  baker.profile = !!state.profile;
  const q = World.quality || 'high';
  // the render pipeline owns the anisotropy policy (quality preset); fall back to our own
  const ra = Number(World.renderer?.anisotropy);
  state.aniso = own ? 8 : Math.max(1, Math.min(baker.maxAniso, Number.isFinite(ra) && ra > 0 ? ra : (q === 'low' ? 2 : q === 'medium' ? 8 : 16)));
  state.qs = qualityScale();
  state.jobs = new Map();
  const add = (kind, key, def) => state.jobs.set(key, { kind, key, def });
  for (const [key, def] of Object.entries(DEFS)) add('mat', key, def);
  for (const [key, def] of Object.entries(DECALS)) add('decal', key, def);
  add('detail', 'detail_normal', DETAIL);
  for (const [key, def] of Object.entries(DETAILS)) add('detail', key, def);
  const ultra = q === 'ultra';
  for (const j of state.jobs.values()) {
    j.def.key = j.key;
    j.def.lib = LIB + LIB_GROUND + LIB_WOOD;
    // ultra: parallax keys at >= 1024² (close-up detail comes from the detail normals).
    // Hero 2048² is opt-in (?tex2k / setHiRes) until proven: a 2048² bake holds ~96 MB of
    // transient targets and ~67 MB of output, and a Qasr-sized set exhausted SwiftShader.
    let base = j.def.size || (j.def.hero ? 1024 : 512);
    if (ultra && j.kind === 'mat') base = j.def.hero ? (state.hiRes || World.params?.has?.('tex2k') ? 2048 : 1024) : j.def.pom ? Math.max(base, 1024) : base;
    j.size = Math.max(64, Math.round(base * state.qs));
  }
  state.baker = baker;
  return baker;
}

function prepare(j) {
  if (!j.fieldMat) {
    j.def.defines = woodV2() ? '#define WOOD_V2\n' : '';
    j.canvasTex = drawCanvas(j.def, j.size);
    j.fieldMat = state.baker.fieldMaterial(j.def, j.size, j.canvasTex);
  }
  return j.fieldMat;
}

function bakeJob(j) {
  if (j.done) return;
  j.done = true;
  if (j.kind === 'mat' && woodBaked === null && isWood(j.def)) woodBaked = woodV2();
  const baker = state.baker, r = state.r;
  const tk = performance.now();
  let baked = null;
  try {
    baked = baker.bake(j.def, j.size, prepare(j), j.def.aniso === false ? 1 : state.aniso);
    if (state.profile) {   // force GPU completion for honest per-material timings
      const px = new Uint8Array(4);
      r.readRenderTargetPixels(baked.target, 0, 0, 1, 1, px);
    }
    // Readback guard: a bake that came out empty (allocation failure under memory pressure,
    // driver limits on large MRT targets) has AO = 0 and albedo = 0 everywhere, which renders
    // indirect-lit surfaces pure black. Probe a few texels; on failure rebake at half size.
    if (j.kind === 'mat' && !state.own) {
      let size = j.size;
      while (!bakeOK(r, baked.target) && size > 256) {
        const was = size;
        baked.target.dispose();
        size = Math.max(256, size >> 1);
        j.fieldMat?.dispose();
        j.fieldMat = baker.fieldMaterial(j.def, size, j.canvasTex);
        baked = baker.bake(j.def, size, j.fieldMat, j.def.aniso === false ? 1 : state.aniso);
        state.stats.rebaked = (state.stats.rebaked || 0) + 1;
        Dbg.warn(`[TextureLib] ${j.key}: empty bake at ${was}², rebaked at ${size}²`);
      }
      j.size = size;
    }
    else if (!state.own) r.readRenderTargetPixels(baked.target, 0, 0, 1, 1, _px);   // sync: bounds transient memory
    if (state.own) baked = readBack(r, baked, j.size, j.def);
  } catch (e) {
    console.error(`[TextureLib] bake failed for ${j.key}`, e);
    baked = null;
  }
  j.fieldMat?.dispose();
  j.canvasTex?.dispose();
  j.fieldMat = j.canvasTex = null;
  if (baked) {
    if (j.kind === 'mat') { state.baked.set(j.key, baked); bindLate(j.key); }
    else if (j.kind === 'decal') state.decals.set(j.key, finishDecal(baked, j.def));
    else if (j.key === 'detail_normal') state.detail = baked.normalMap;
    else { state.details.set(j.key, baked.normalMap); bindDetail(j.key); }
  }
  state.stats.perKey[j.key] = +(performance.now() - tk).toFixed(1);
  state.stats.baked = (state.stats.baked || 0) + 1;
}

const _px = new Uint8Array(4);
function bakeOK(r, t) {
  const w = t.width;
  let ao = 0, alb = 0;
  for (const [x, y] of [[w >> 2, w >> 2], [(3 * w) >> 2, w >> 1], [w >> 1, (3 * w) >> 2], [w >> 3, (5 * w) >> 3]]) {
    r.readRenderTargetPixels(t, x, y, 1, 1, _px, undefined, 2);
    if (_px[0] >= 13) ao++;
    r.readRenderTargetPixels(t, x, y, 1, 1, _px, undefined, 0);
    if (_px[0] + _px[1] + _px[2] + _px[3] > 0) alb++;
  }
  return ao > 0 && alb > 0;
}

// Bake one key now if possible (no-op before ready has set up the baker, or in Node).
function ensure(key) {
  if (wantScan(key)) { loadScan(key); return; }
  ensureBake(key);
}

/** The procedural bake for a key (always used for layers, maps(), and as scan fallback). */
function ensureBake(key) {
  if (state.baked.has(key) || !state.baker) return;
  const j = state.jobs.get(key);
  if (j) bakeJob(j);
}

// ---- photoscanned base layers (gen/scanned.js) -------------------------------------------
const hasDOM = typeof document !== 'undefined' && typeof Image !== 'undefined';
const scanOn = () => (World.cvar?.r_scanned ?? 1) >= 0.5;
const wantScan = (key) => hasDOM && !!SCANNED[key] && scanOn() && !state.scanFailed.has(key);
const scanSets = new Map();   // set name -> Promise<{ map, normalMap, orm }>

// GPU-compressed KTX2 (Basis; tools/texlab_ktx.mjs) first: ~5x less VRAM than RGBA8. WebP
// (TextureLoader) when a set has no .ktx2 or the transcoder is unavailable.
let ktxLoaderP = null;
function ktxLoader() {
  if (!ktxLoaderP) {
    ktxLoaderP = (async () => {
      const r = resolveRenderer();
      if (!r) return null;
      const { KTX2Loader } = await import('three/addons/loaders/KTX2Loader.js');
      const l = new KTX2Loader().setTranscoderPath('vendor/three/jsm/libs/basis/').detectSupport(r);
      l.setWorkerLimit?.(2);
      return l;
    })().catch((e) => { Dbg.warn('[TextureLib] KTX2 unavailable, using WebP scans', e?.message || e); return null; });
  }
  return ktxLoaderP;
}

function finishScanTex(t, set, f, srgb) {
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = state.aniso || 8;
  t.name = `scan:${set}/${f}`;
  t.needsUpdate = true;
  return t;
}

function loadSet(set) {
  if (scanSets.has(set)) return scanSets.get(set);
  const base = `assets/textures/${set}/`;
  const webp = () => {
    const loader = new THREE.TextureLoader();
    const one = (f, srgb) => new Promise((res, rej) => loader.load(base + f, (t) => res(finishScanTex(t, set, f, srgb)),
      undefined, () => rej(new Error(`${base}${f} failed to load`))));
    return Promise.all([one('albedo.webp', true), one('normal.webp', false), one('orm.webp', false)])
      .then(([map, normalMap, orm]) => ({ map, normalMap, orm, flipNY: false }));
  };
  const p = ktxLoader().then((l) => {
    if (!l) return webp();
    const one = (f, srgb) => l.loadAsync(base + f).then((t) => finishScanTex(t, set, f, srgb));
    // compressed uploads cannot flipY: the set is mirrored in v, so its normal Y is negated
    return Promise.all([one('albedo.ktx2', true), one('normal.ktx2', false), one('orm.ktx2', false)])
      .then(([map, normalMap, orm]) => ({ map, normalMap, orm, flipNY: true }))
      .catch(() => webp());
  });
  scanSets.set(set, p);
  return p;
}

function loadScan(key) {
  if (state.scans.has(key) || state.scanPending.has(key)) return state.scanPending.get(key);
  const t0 = performance.now();
  const p = loadSet(SCANNED[key].set).then((t) => {
    state.scans.set(key, t);
    state.stats.scanMs = Math.max(state.stats.scanMs || 0, +(performance.now() - t0).toFixed(1));
    bindLate(key);
  }).catch((e) => {
    state.scanFailed.add(key);
    Dbg.warn(`[TextureLib] scanned ${key}: ${e.message}; procedural fallback`);
    ensureBake(key);
  }).finally(() => state.scanPending.delete(key));
  state.scanPending.set(key, p);
  return p;
}

// Round-6 wood grain rides with the scanned look (r_scanned 0 / r_style classic = round 5).
const woodV2 = () => (World.cvar?.r_wood2 ?? 1) >= 0.5 && (World.cvar?.r_scanned ?? 1) >= 0.5;
const isWood = (def) => typeof def?.glsl === 'string' && def.glsl.includes('woodGrain');
let woodBaked = null;   // the WOOD_V2 state the current wood bakes were made with

/** Rebake the procedural wood keys when the grain version changed (live r_scanned / r_wood2). */
function rewood() {
  const v = woodV2();
  if (woodBaked === null || woodBaked === v || !state.jobs) { woodBaked ??= v; return; }
  woodBaked = v;
  for (const j of state.jobs.values()) {
    if (j.kind !== 'mat' || !isWood(j.def) || !j.done) continue;
    const old = state.baked.get(j.key);
    j.done = false;
    j.fieldMat?.dispose(); j.fieldMat = null;
    state.baked.delete(j.key);
    bakeJob(j);
    if (old && state.baked.get(j.key) !== old) { old.map?.dispose(); old.normalMap?.dispose(); old.orm?.dispose(); }
  }
}

/** r_scanned flipped at runtime: rebind every scanned key (procedural bake when off). */
function rescan() {
  rewood();
  for (const key of Object.keys(SCANNED)) {
    if (!state.byKey.has(key)) continue;
    if (wantScan(key)) loadScan(key); else ensureBake(key);
    bindLate(key);
  }
}
World.on?.('cvar', (e) => { if (e?.name === 'r_scanned') rescan(); else if (e?.name === 'r_wood2') rewood(); });

async function generateAll() {
  const t0 = performance.now();
  const baker = initBaker();
  if (!baker) return;
  const eager = World.params?.has?.('texeager') || state.eager;
  const jobs = [...state.jobs.values()];
  await baker.precompile(jobs.filter((j) => j.kind === 'mat').map(prepare));
  if (eager) for (const j of jobs) bakeJob(j);
  // anything requested before ready (e.g. material() at import time) bakes now
  for (const key of state.byKey.keys()) ensure(key);
  if (state.scanPending.size) {
    await Promise.race([Promise.allSettled([...state.scanPending.values()]), new Promise((r) => setTimeout(r, 20000))]);
  }
  state.stats.ms = +(performance.now() - t0).toFixed(1);
  Dbg.log('[TextureLib] ready in', state.stats.ms, 'ms', state.stats.mode);
}

function finishDecal(baked, def) {
  const map = baked.map;
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  map.normalMap = baked.normalMap;
  map.userData.normalMap = baked.normalMap;
  map.userData.orm = baked.orm;
  map.userData.size = def.worldSize || 4;
  return map;
}

// ---- materials ---------------------------------------------------------------------------

function normOpts(opts) {
  const o = {};
  if (opts.repeat != null) {
    const r = opts.repeat;
    o.repeat = typeof r === 'number' ? [r, r] : r.isVector2 ? [r.x, r.y] : [r[0], r[1] ?? r[0]];
  }
  if (opts.offset != null) o.offset = opts.offset.isVector2 ? [opts.offset.x, opts.offset.y] : opts.offset;
  if (opts.tint != null) o.tint = new THREE.Color(opts.tint).getHex();
  if (opts.world) o.world = opts.world === true ? 1 : opts.world;
  if (opts.scale != null) o.scale = opts.scale;
  if (opts.antiTile != null) o.antiTile = !!opts.antiTile;
  if (opts.macro != null) o.macro = opts.macro;
  if (opts.side != null) o.side = opts.side;
  if (opts.alphaTest != null) o.alphaTest = opts.alphaTest;
  if (opts.pom != null) o.pom = !!opts.pom;
  if (opts.detail != null) o.detail = !!opts.detail;
  if (opts.mid != null) o.mid = !!opts.mid;
  if (opts.grime != null) o.grime = !!opts.grime;
  if (opts.paint) o.paint = true;
  if (opts.layer) {
    const l = typeof opts.layer === 'string' ? { key: opts.layer } : opts.layer;
    o.layer = { key: l.key, amount: l.amount ?? 0, feet: l.feet ?? 0, soft: l.soft ?? 0.12 };
  }
  if (opts.dust != null) o.dust = new THREE.Color(opts.dust).getHex();
  return o;
}

function applyMaps(m, key) {
  const sc = wantScan(key) ? state.scans.get(key) : null;
  const b = sc || state.baked.get(key);
  const def = DEFS[key];
  if (!b || !def) return;
  m.map = b.map;
  m.normalMap = b.normalMap;
  m.roughnessMap = b.orm;
  m.aoMap = b.orm;
  m.metalnessMap = def.metal ? b.orm : null;
  m.color.setHex(m.userData.tint ?? 0xffffff);
  const u = m._atUniforms;
  const ns = def.normalScale ?? 1;
  m.normalScale.set(ns, sc?.flipNY ? -ns : ns);
  if (sc) {
    const g = SCANNED[key].gain ?? 1;
    const [r, gg, bl] = Array.isArray(g) ? g : [g, g, g];
    m.color.multiply(_gain.setRGB(r, gg, bl));
    if (u) u.atBase.value = m.userData.scanScale ?? 1;
  } else if (u) u.atBase.value = 1;          // procedural: exactly the pre-scan sampling
  m.needsUpdate = true;
}
const _gain = new THREE.Color();

function bindLate(key) {
  const set = state.byKey.get(key);
  if (set) for (const m of set) applyMaps(m, key);
  const lu = state.layerUsers.get(key);
  if (lu) for (const u of lu) bindLayer(u, key);
}

function bindLayer(u, key) {
  const b = state.baked.get(key);
  if (!b) return;
  u.atLMap.value = b.map; u.atLNrm.value = b.normalMap; u.atLOrm.value = b.orm;
}

function bindDetail(key) {
  const users = state.detailUsers.get(key);
  const t = state.details.get(key);
  if (users && t) for (const u of users) { if (key === 'detail_mid') u.atMid.value = t; else u.atDetail.value = t; }
}

// The first grime material to compile while World.map exists bakes the ground field right
// after the current render returns (never inside it).
let groundQueued = false;
function requestGround() {
  if (groundQueued || SHARED.groundReady) return;
  const root = World.map?.root;
  const r = resolveRenderer();
  if (!root || !r) return;
  groundQueued = true;
  queueMicrotask(() => {
    try {
      const info = bakeGround(r, root);
      state.stats.ground = info;
      if (info) Dbg.log('[TextureLib] ground field', info);
    } catch (e) { Dbg.warn('[TextureLib] ground field failed', e); }
  });
}

const GRIME_SURF = new Set(['plaster', 'rock', 'brick', 'concrete', 'sand', 'gravel', 'tile', 'dirt']);
const DETAIL_OF = { plaster: 'grain', concrete: 'grain', sand: 'grain', gravel: 'stone', rock: 'stone', brick: 'stone', tile: 'stone', wood: 'fibre', crate: 'fibre', cloth: 'grain' };

function createMaterial(key, o) {
  const def = DEFS[key];
  const Ctor = def?.physical ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  const params = {
    color: o.tint ?? (state.baked.has(key) ? 0xffffff : (FALLBACK[key] ?? 0xff00ff)),
    roughness: 1,
    metalness: def?.metal ? 1 : 0,
    aoMapIntensity: def?.aoIntensity ?? 1,
    ...(def?.mat || {}),
  };
  if (o.side != null) params.side = o.side;
  if (o.alphaTest != null) params.alphaTest = o.alphaTest;
  const m = new Ctor(params);
  m.name = `tex:${key}`;
  m.userData.textureKey = key;
  m.userData.tint = o.tint;
  if (def) {
    const world = o.world ? (o.world === 1 ? def.world : o.world) * (o.scale ?? 1) : 0;
    const q = Q();
    const lowQ = q === 'low';
    // world units one base-uv unit spans (mesh uvs follow TextureLib.info().world)
    const tileWorld = (o.world ? world : def.world) / (o.repeat ? Math.max(o.repeat[0], o.repeat[1]) : 1);
    let pom = null;
    if (def.pom && (o.pom ?? hiQ()) && !lowQ) {
      const [steps, minSteps] = POM_STEPS[q] || POM_STEPS.high;
      pom = { depth: def.pom.depth / tileWorld, fade: def.pom.fade || [280, 560], steps, minSteps, shadow: def.pom.shadow !== false };
    }
    const dk = def.detail === false ? null : (def.detail || DETAIL_OF[def.surface]);
    let detail = null;
    if (dk && (o.detail ?? !lowQ)) {
      const dkey = 'detail_' + dk;
      const dw = def.detailWorld || DETAILS[dkey]?.world || 24;
      detail = { tex: null, scale: tileWorld / dw, strength: def.detailStrength ?? 0.6, fade: [90, 360], key: dkey };
    }
    const grime = (o.grime ?? (def.grime ?? GRIME_SURF.has(def.surface))) && !lowQ;
    // ~1 m relief normal + ~8 m macro patches on masonry / ground (one extra tap; medium+)
    let mid = null;
    if ((o.mid ?? (def.mid ?? (GRIME_SURF.has(def.surface) && def.detail !== false))) && !lowQ) {
      // R5 (critic R4: lumpy/foil/caustics): faint joint-only relief, none on sand; +-8 % macro
      // albedo/roughness; matte floor 0.75 on plaster/stone except deliberately glossy keys
      const sand = def.surface === 'sand';
      const matte = ['plaster', 'rock', 'brick', 'concrete'].includes(def.surface) && !/polished|wet|zellige|brass/.test(key);
      mid = {
        tex: null, scale: tileWorld / 512, strength: def.midStrength ?? (sand ? 0 : 0.15),
        macroScale: tileWorld / 1200, macro: def.macro8 ?? (sand ? 0.035 : 0.12),
        rmin: def.midRoughMin ?? (matte ? 0.75 : 0),
      };
    }
    let layer = null;
    if (o.layer && DEFS[o.layer.key]) {
      const lw = DEFS[o.layer.key].world;
      layer = { ...o.layer, scale: tileWorld / lw };
    }
    if (SCANNED[key]) m.userData.scanScale = tileWorld / scanWorld(SCANNED[key]);
    const u = installPatch(m, {
      antiTile: (o.antiTile ?? !!def.antiTile) && !lowQ,   // 2 extra taps/map
      macro: o.macro != null ? [o.macro, o.macro * 0.4] : def.macro,
      macroScale: def.macroScale,
      blendDepth: def.blendDepth,
      world,
      repeat: o.repeat,
      offset: o.offset,
      pom, detail, mid, layer, grime, paint: !!o.paint, dust: o.dust ?? def.dust,
      wear: grime && ['plaster', 'rock', 'brick', 'concrete'].includes(def.surface) && !/polished|wet/.test(key),
      onGrime: requestGround,
    });
    if (detail) {
      if (!state.detailUsers.has(detail.key)) state.detailUsers.set(detail.key, new Set());
      state.detailUsers.get(detail.key).add(u);
      ensure(detail.key);
      u.atDetail.value = state.details.get(detail.key) || null;
    }
    if (mid && mid.strength > 0) {
      if (!state.detailUsers.has('detail_mid')) state.detailUsers.set('detail_mid', new Set());
      state.detailUsers.get('detail_mid').add(u);
      ensure('detail_mid');
      u.atMid.value = state.details.get('detail_mid') || null;
    }
    if (layer) {
      if (!state.layerUsers.has(layer.key)) state.layerUsers.set(layer.key, new Set());
      state.layerUsers.get(layer.key).add(u);
      ensureBake(layer.key);
      bindLayer(u, layer.key);
    }
    applyMaps(m, key);
  }
  // normalScale (def.normalScale, KTX2 v-mirror) is set by applyMaps
  if (!state.byKey.has(key)) state.byKey.set(key, new Set());
  state.byKey.get(key).add(m);
  return m;
}

export const TextureLib = {
  /** Resolves once every material/decal is baked. Accessing it starts the bake. */
  get ready() {
    if (!state.promise) {
      state.promise = generateAll().catch((e) => {
        console.error('[TextureLib] generation failed', e);
      });
    }
    return state.promise;
  },

  /** Optional: bake on this WebGLRenderer instead of World.renderer.renderer. */
  setRenderer(r) { state.renderer = r?.isWebGLRenderer ? r : r?.renderer || null; },
  /** Debug: sync the GPU after every bake so stats().perKey is real GPU time. */
  setProfile(on) { state.profile = !!on; },
  /** Bake every material during ready instead of on first use (labs, benchmarks). */
  setEager(on) { state.eager = !!on; },
  /** Allow 2048² hero bakes on ultra (default off; call before ready). */
  setHiRes(on) { state.hiRes = !!on; },
  /** Labs: world-space direction to the sun used by POM self-shadowing when there is no
   *  render pipeline (the game uses World.renderer.sunDir). */
  setSunDir(v) { SHARED.sunFallback.copy(v).normalize(); },
  /** Build the top-down ground field the grime masks read (default: World.map.root). */
  bakeGround(root = World.map?.root, renderer = resolveRenderer()) {
    const info = bakeGround(renderer, root);
    if (info) { state.stats.ground = info; groundQueued = true; }
    return info;
  },
  /** Bake these keys now (e.g. during a loading screen) so first use never hitches. */
  preload(keys) { for (const k of keys) ensure(k); },

  keys() { return Object.keys(DEFS); },

  material(key, opts = {}) {
    ensure(key);
    const o = normOpts(opts);
    const ck = key + JSON.stringify(o);
    let m = state.mats.get(ck);
    if (!m) { m = createMaterial(key, o); state.mats.set(ck, m); }
    return m;
  },

  maps(key) {
    ensureBake(key);
    const b = state.baked.get(key);
    if (!b) return {};
    return {
      map: b.map, normalMap: b.normalMap, roughnessMap: b.orm, aoMap: b.orm,
      metalnessMap: DEFS[key]?.metal ? b.orm : null, orm: b.orm,
    };
  },

  /** Authoring hints: world units covered by one tile, surface key, hero resolution. */
  info(key) {
    const d = DEFS[key];
    return d ? {
      world: d.world, surface: d.surface, hero: !!d.hero, metal: !!d.metal,
      alpha: !!d.mat?.alphaTest || !!d.mat?.transparent,
      pom: !!d.pom, pomDepth: d.pom?.depth ?? 0, tile: d.world,
    } : null;
  },

  decal(type) { ensure(type); return state.decals.get(type) || null; },
  /** Suggested quad size (world units) and placement hint for a decal type. */
  decalInfo(type) { const d = DECALS[type]; return d ? { size: d.worldSize || 4, place: d.place || 'any', aspect: d.aspect || 1 } : null; },
  decalTypes() { return Object.keys(DECALS); },
  detailNormal() { ensure('detail_normal'); return state.detail; },
  stats() { if (state.baker?.stages) state.stats.stages = state.baker.stages; return state.stats; },
};
