# Asset credits

All third-party assets in this folder are CC0 1.0 (public domain).

## Scanned props (assets/models/<id>/, src/map/props/gltf.js)

| Asset | Author(s) | Source | License |
|---|---|---|---|
| `cardboard_box_01` | Rahul Chaudhary | https://polyhaven.com/a/cardboard_box_01 | CC0 1.0 |
| `ceramic_vase_03` | James Ray Cock | https://polyhaven.com/a/ceramic_vase_03 | CC0 1.0 |
| `planter_pot_clay` | Amal Kumar | https://polyhaven.com/a/planter_pot_clay | CC0 1.0 |
| `plastic_crate_03` | Pacific Penguin | https://polyhaven.com/a/plastic_crate_03 | CC0 1.0 |
| `wicker_basket_01` | Kuutti Siitonen | https://polyhaven.com/a/wicker_basket_01 | CC0 1.0 |
| `wicker_basket_02` | Kuutti Siitonen | https://polyhaven.com/a/wicker_basket_02 | CC0 1.0 |
| `wooden_bucket_01` | James Ray Cock | https://polyhaven.com/a/wooden_bucket_01 | CC0 1.0 |
| `wooden_crate_02` | James Ray Cock, Jurita Burger | https://polyhaven.com/a/wooden_crate_02 | CC0 1.0 |
| `wooden_stool_01` | Kuutti Siitonen | https://polyhaven.com/a/wooden_stool_01 | CC0 1.0 |

The scanned props are Poly Haven's 1K glTF downloads, simplified with gltfpack 0.22 (`-si`, about 1-1.8k triangles each) and drawn instanced with our own MeshStandardMaterials. Procedural stand-ins are used if a model fails to load.

## Character cloth scans (assets/textures/char/) and weapon scans (assets/textures/weapons/)

<!-- TODO(owner): source set ids/authors for hessian_nd, leather_nd, linen_nd, twill_nd and
canvas_*, leather_*, paint_*, steel_*, polymer_* were lost when this file was regenerated;
the owning agents should re-add their rows. All are CC0 scans per their source comments. -->

Character cloth detail, packed as `*_nd.jpg` at 1024² (R,G = tangent-space normal XY, B = high-passed albedo luminance):

| File | Source library | Asset id | URL | License |
|---|---|---|---|---|
| `assets/textures/char/linen_nd.jpg` | ambientCG | Fabric036 | https://ambientcg.com/a/Fabric036 | CC0 1.0 |
| `assets/textures/char/leather_nd.jpg` | ambientCG | Leather014 | https://ambientcg.com/a/Leather014 | CC0 1.0 |
| `assets/textures/char/hessian_nd.jpg` | Poly Haven | hessian_380 | https://polyhaven.com/a/hessian_380 | CC0 1.0 |
| `assets/textures/char/twill_nd.jpg` | Poly Haven | denim_fabric_05 | https://polyhaven.com/a/denim_fabric_05 | CC0 1.0 |

Weapon / viewmodel-glove scans (assets/textures/weapons/), ambientCG 1K-JPG sets packed as `*_d.jpg` (albedo detail / roughness detail / chip mask) + `*_n.jpg` (OpenGL normal):

| Files | ambientCG asset | Source | License |
|---|---|---|---|
| `paint_d.jpg`, `paint_n.jpg` | PaintedMetal002 | https://ambientcg.com/view?id=PaintedMetal002 | CC0 1.0 |
| `steel_d.jpg`, `steel_n.jpg` | Metal038 | https://ambientcg.com/view?id=Metal038 | CC0 1.0 |
| `polymer_d.jpg`, `polymer_n.jpg` | Plastic006 | https://ambientcg.com/view?id=Plastic006 | CC0 1.0 |
| `leather_d.jpg`, `leather_n.jpg` | Leather026 | https://ambientcg.com/view?id=Leather026 | CC0 1.0 |
| `canvas_d.jpg`, `canvas_n.jpg` | Fabric030 | https://ambientcg.com/view?id=Fabric030 | CC0 1.0 |

<!-- texlab_scan:begin -->
## Photoscanned surface textures (assets/textures/<id>/, tools/texlab_scan.py)

CC0 1.0 (public domain) from [Poly Haven](https://polyhaven.com), packed as albedo /
OpenGL normal / ORM + height in alpha (WebP).

| Asset | Used for | Author(s) | Source | License |
|---|---|---|---|---|
| `white_stucco_02` (2k) | lime plaster / whitewash walls | Dimitrios Savva | https://polyhaven.com/a/white_stucco_02 | CC0 1.0 |
| `yellow_plaster` (1k) | ochre render | Rob Tuytel | https://polyhaven.com/a/yellow_plaster | CC0 1.0 |
| `sandstone_blocks_05` (2k) | sandstone ashlar (citadel, hero walls) | Rob Tuytel | https://polyhaven.com/a/sandstone_blocks_05 | CC0 1.0 |
| `stone_wall` (1k) | rubble stone walls | Dario Barresi, Charlotte Baglioni | https://polyhaven.com/a/stone_wall | CC0 1.0 |
| `white_sandstone_blocks_02` (1k) | dressed arch / trim stone | Rob Tuytel | https://polyhaven.com/a/white_sandstone_blocks_02 | CC0 1.0 |
| `sandstone_cracks` (1k) | adobe / cracked mud render | Rob Tuytel | https://polyhaven.com/a/sandstone_cracks | CC0 1.0 |
| `sand_01` (2k) | desert sand ground | Rob Tuytel | https://polyhaven.com/a/sand_01 | CC0 1.0 |
| `square_cobblestone` (2k) | worn paving setts | Sơn Nguyễn | https://polyhaven.com/a/square_cobblestone | CC0 1.0 |
| `red_sandstone_pavement` (2k) | flagstone paving | Amal Kumar | https://polyhaven.com/a/red_sandstone_pavement | CC0 1.0 |
| `cobblestone_floor_05` (1k) | cobbled lanes | Rob Tuytel | https://polyhaven.com/a/cobblestone_floor_05 | CC0 1.0 |
| `wood_planks_grey` (1k) | weathered (silvered) wood planks | Rob Tuytel | https://polyhaven.com/a/wood_planks_grey | CC0 1.0 |
| `rusty_metal_02` (1k) | rusty metal | Rob Tuytel | https://polyhaven.com/a/rusty_metal_02 | CC0 1.0 |
| `terracotta_floor_tiles` (1k) | terracotta floor tiles | Dimitrios Savva | https://polyhaven.com/a/terracotta_floor_tiles | CC0 1.0 |
| `clay_roof_tiles_02` (1k) | clay roof tiles | Amal Kumar | https://polyhaven.com/a/clay_roof_tiles_02 | CC0 1.0 |
| `yellow_bricks` (1k) | tan brick | Rob Tuytel | https://polyhaven.com/a/yellow_bricks | CC0 1.0 |
<!-- texlab_scan:end -->

## Human body (assets/models/char/human.bin, human.json)
Baked by tools/mhbake.mjs (morph mix, finger curl, retarget to our skeleton, meshoptimizer LODs).
- MakeHuman 1.1 base mesh (`data/3dobjs/base.obj`), default skeleton and weights (`data/rigs/default.mhskel`, `default_weights.mhw`) and morph targets (`data/targets/macrodetails/*`, nose/chin/cheek/eyebrows/forehead/neck/torso) from https://github.com/makehumancommunity/makehuman — CC0 1.0 (LICENSE.md section C, LICENSE.ASSETS.md). Copyright holders at release: Data Collection AB, Joel Palmius, Jonas Hauquier.
- Simplification: meshoptimizer by Arseny Kapoulkine (MIT), used offline only.
