#!/usr/bin/env node
// Encode the packed scan sets (tools/texlab_scan.py output) to GPU-compressed KTX2 / Basis.
//
//   npm i --no-save ktx2-encoder@0.6.0      (once; or KTX2_ENCODER=/abs/node_modules/ktx2-encoder/dist/node/index.js)
//   node tools/texlab_ktx.mjs [set,set,...] [--keep-webp]
//
// albedo.webp -> albedo.ktx2  ETC1S (sRGB, perceptual)        -> BC1/BC7/ETC on the GPU
// normal.webp -> normal.ktx2  UASTC + RDO + zstd, normal mode -> BC7/ASTC/ETC2
// orm.webp    -> orm.ktx2     UASTC + RDO + zstd (alpha = height)
// All with full mip chains. VRAM drops ~5x against RGBA8 + mips (a 2K set ~10 MB instead of
// ~50 MB). The runtime (src/art/textures.js) prefers .ktx2 and falls back to the procedural
// bake; WebP sources are removed unless --keep-webp.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
// KTX2_ENCODER: path to ktx2-encoder's node entry when it is installed outside this repo
const { encodeToKTX2 } = await import(process.env.KTX2_ENCODER || 'ktx2-encoder');

const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const DIR = path.join(ROOT, 'assets', 'textures');
const args = process.argv.slice(2);
const keepWebp = args.includes('--keep-webp');
const only = args.find((a) => !a.startsWith('--'))?.split(',');

const OPTS = {
  albedo: { isUASTC: false, qualityLevel: 200, compressionLevel: 2, isPerceptual: true },
  normal: { isUASTC: true, isNormalMap: true, needSupercompression: true, enableRDO: true, rdoQualityLevel: 4, uastcLDRQualityLevel: 1, isPerceptual: false },
  orm: { isUASTC: true, needSupercompression: true, enableRDO: true, rdoQualityLevel: 2, isPerceptual: false },
};

// Python/PIL decodes WebP to raw RGBA (Node has no WebP decoder without native deps).
function decode(file) {
  const py = `import sys,numpy as np\nfrom PIL import Image\nim=Image.open(sys.argv[1]).convert('RGBA')\nsys.stdout.buffer.write(im.size[0].to_bytes(4,'little')+im.size[1].to_bytes(4,'little')+np.asarray(im).tobytes())`;
  const buf = execFileSync('python3', ['-c', py, file], { maxBuffer: 1 << 28 });
  return { width: buf.readUInt32LE(0), height: buf.readUInt32LE(4), data: new Uint8Array(buf.buffer, buf.byteOffset + 8, buf.length - 8) };
}

const sets = fs.readdirSync(DIR).filter((s) => fs.existsSync(path.join(DIR, s, 'meta.json')) && (!only || only.includes(s)));
for (const set of sets) {
  for (const name of ['albedo', 'normal', 'orm']) {
    const src = path.join(DIR, set, `${name}.webp`);
    const dst = path.join(DIR, set, `${name}.ktx2`);
    if (!fs.existsSync(src)) { if (!fs.existsSync(dst)) console.warn(`${set}/${name}: no source`); continue; }
    const img = decode(src);
    const t0 = Date.now();
    const out = await encodeToKTX2(new Uint8Array(1), { ...OPTS[name], generateMipmap: true, imageDecoder: async () => img });
    fs.writeFileSync(dst, out);
    if (!keepWebp) fs.unlinkSync(src);
    console.log(`${set}/${name}.ktx2 ${img.width}px ${(out.length / 1e6).toFixed(2)} MB ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
}
