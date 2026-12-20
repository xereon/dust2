#!/usr/bin/env python3
"""Fetch CC0 photoscanned PBR sets from Poly Haven and pack them for the game.

    python3 tools/texlab_scan.py [--only id,id] [--cache DIR]

For every set in SETS: ask api.polyhaven.com for real file URLs (never guessed), download
diffuse / nor_gl / arm / disp JPGs, and write assets/textures/<id>/
    albedo.webp  RGB  sRGB albedo
    normal.webp  RGB  OpenGL tangent-space normal (three.js convention)
    orm.webp     RGBA R = AO, G = roughness, B = metalness, A = height (1-99 % stretched)
plus meta.json (author, source, physical size, mean albedo luminance) and
assets/CREDITS.md. The ORM layout matches the procedural baker (src/art/gpu.js).
"""
import io, json, os, sys, urllib.request
from PIL import Image
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'textures')

# id -> (resolution, use)
SETS = {
    'white_stucco_02':           ('2k', 'lime plaster / whitewash walls'),
    'yellow_plaster':            ('1k', 'ochre render'),
    'stone_wall':                ('1k', 'rubble stone walls'),
    'sandstone_cracks':          ('1k', 'adobe / cracked mud render'),
    'sand_01':                   ('2k', 'desert sand ground'),
    'square_cobblestone':        ('2k', 'worn paving setts'),
    'red_sandstone_pavement':    ('2k', 'flagstone paving'),
    'cobblestone_floor_05':      ('1k', 'cobbled lanes'),
    'wood_planks_grey':          ('1k', 'weathered (silvered) wood planks'),
    'rusty_metal_02':            ('1k', 'rusty metal'),
    'terracotta_floor_tiles':    ('1k', 'terracotta floor tiles'),
    'clay_roof_tiles_02':        ('1k', 'clay roof tiles'),
    'yellow_bricks':             ('1k', 'tan brick'),
}

# ORM.a height convention (src/art/gpu.js): hMid + (h - mean) / hRange. Masonry and paving
# keys use hMid ~0.66-0.72 so fill-level layers (limewash reveal, dirt, dust, wet) only reach
# joints and recesses; flat renders and sand sit at 0.5.
HEIGHT = {  # set -> (mid, span)
    'sandstone_blocks_05': (0.68, 0.6), 'white_sandstone_blocks_02': (0.68, 0.6),
    'stone_wall': (0.66, 0.6), 'yellow_bricks': (0.66, 0.6), 'square_cobblestone': (0.68, 0.6),
    'red_sandstone_pavement': (0.7, 0.6), 'cobblestone_floor_05': (0.66, 0.6),
    'terracotta_floor_tiles': (0.65, 0.6), 'clay_roof_tiles_02': (0.62, 0.7),
    # flat render: a shallow height profile, as the procedural plaster bake has, so painted
    # layer reveals (brick / stone showing through the render) still fill
    'white_stucco_02': (0.5, 0.3), 'yellow_plaster': (0.5, 0.35), 'sandstone_cracks': (0.55, 0.45),
}
ORM_MAX = 1024   # AO / roughness / metal / height are low-frequency: 1K even for 2K sets (VRAM)

UA = {'User-Agent': 'texlab-scan/1.0'}


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
        return r.read()


def fetch(url, cache):
    p = os.path.join(cache, url.rsplit('/', 1)[1])
    if not os.path.exists(p):
        open(p, 'wb').write(get(url))
    return Image.open(p)


def pack(aid, res, use, cache):
    files = json.loads(get(f'https://api.polyhaven.com/files/{aid}'))
    info = json.loads(get(f'https://api.polyhaven.com/info/{aid}'))
    url = lambda k: files[k][res]['jpg']['url']
    diff = fetch(url('Diffuse'), cache).convert('RGB')
    nrm = fetch(url('nor_gl'), cache).convert('RGB')
    arm = fetch(url('arm'), cache).convert('RGB')
    disp = fetch(url('Displacement'), cache).convert('L')
    size = diff.size
    nrm, arm, disp = (im.resize(size, Image.LANCZOS) if im.size != size else im for im in (nrm, arm, disp))
    d = np.asarray(disp, np.float32)
    lo, hi = np.percentile(d, 1), np.percentile(d, 99)
    h = np.clip((d - lo) / max(hi - lo, 1.0), 0, 1)
    mid, span = HEIGHT.get(aid, (0.5, 1.0))
    h = np.clip(mid + (h - h.mean()) * span, 0, 1)
    a = np.asarray(arm, np.uint8)
    orm = np.dstack([a[..., 0], a[..., 1], a[..., 2], (h * 255 + 0.5).astype(np.uint8)])
    orm = Image.fromarray(orm, 'RGBA')
    if orm.size[0] > ORM_MAX:
        orm = orm.resize((ORM_MAX, ORM_MAX), Image.LANCZOS)
    od = os.path.join(OUT, aid)
    os.makedirs(od, exist_ok=True)
    diff.save(os.path.join(od, 'albedo.webp'), 'WEBP', quality=86, method=6)
    nrm.save(os.path.join(od, 'normal.webp'), 'WEBP', quality=90, method=6)
    orm.save(os.path.join(od, 'orm.webp'), 'WEBP', quality=88, method=6)
    lin = (np.asarray(diff.resize((256, 256)), np.float32) / 255) ** 2.2
    lum = float((lin @ np.array([0.2126, 0.7152, 0.0722])).mean())
    meta = {
        'id': aid, 'res': res, 'use': use, 'size_px': size,
        'dimensions_mm': info.get('dimensions'), 'authors': list((info.get('authors') or {}).keys()),
        'source': f'https://polyhaven.com/a/{aid}', 'license': 'CC0 1.0',
        'albedo_mean_lum_linear': round(lum, 4), 'height_mean': round(float(h.mean()), 3),
    }
    json.dump(meta, open(os.path.join(od, 'meta.json'), 'w'), indent=1)
    kb = sum(os.path.getsize(os.path.join(od, f)) for f in os.listdir(od)) / 1024
    print(f'{aid:26s} {res} {size[0]}px  {kb:7.0f} KB  lum {lum:.3f}  {meta["authors"]}', flush=True)
    return meta


BEGIN, END = '<!-- texlab_scan:begin -->', '<!-- texlab_scan:end -->'


def credits(metas):
    """Rewrite only our marked section of assets/CREDITS.md; other agents' sections stay."""
    sec = [BEGIN, '## Photoscanned surface textures (assets/textures/<id>/, tools/texlab_scan.py)', '',
           'CC0 1.0 (public domain) from [Poly Haven](https://polyhaven.com), packed as albedo /',
           'OpenGL normal / ORM + height in alpha (WebP).', '',
           '| Asset | Used for | Author(s) | Source | License |', '|---|---|---|---|---|']
    for m in metas:
        sec.append(f"| `{m['id']}` ({m['res']}) | {m['use']} | {', '.join(m['authors'])} | {m['source']} | CC0 1.0 |")
    sec.append(END)
    path = os.path.join(ROOT, 'assets', 'CREDITS.md')
    cur = open(path).read() if os.path.exists(path) else '# Asset credits\n'
    if BEGIN in cur and END in cur:
        cur = cur[:cur.index(BEGIN)] + '\n'.join(sec) + cur[cur.index(END) + len(END):]
    else:
        cur = cur.rstrip('\n') + '\n\n' + '\n'.join(sec) + '\n'
    open(path, 'w').write(cur)


if __name__ == '__main__':
    args = sys.argv[1:]
    only = args[args.index('--only') + 1].split(',') if '--only' in args else None
    cache = args[args.index('--cache') + 1] if '--cache' in args else '/tmp/texlab_scan_cache'
    os.makedirs(cache, exist_ok=True)
    metas = []
    for aid, (res, use) in SETS.items():
        if only and aid not in only:
            continue
        metas.append(pack(aid, res, use, cache))
    if not only:
        credits(metas)
