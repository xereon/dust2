// Qasr walkable layout: every floor region, stair flight and vaulted passage. The kit derives
// walls, ledges, lintels, arches and roof masses from these footprints (see kit.js).
//
// Plan (Source units, x east / y north). Raiders start low in the dry riverbed (Wadi, z 0) in
// the south; Wardens start high in the Citadel (z 256) in the north.
//
//   West lane  Wadi -> West Ford -> Potters' Row (rising) -> Olive Steps -> Olive Yard
//              -> Fountain Gate (vaulted choke) -> Objective A (sunlit fountain court, z 96)
//   Mid        Wadi -> Steps (two flights with a dog-leg landing) -> Gatehouse arch -> Plaza
//              (z 128).  Tower Ledge (z 192) is the contested power position over the Plaza
//              and the mouth of Dyers' Lane.  Roof Stair climbs west to the Rooftops (z 224),
//              whose only exit is a one-way drop onto A.
//   Connector  Plaza -> Dyers' Lane -> Dye Steps -> Dye Alley (broken pipe, puddles) -> B west door
//   East lane  Wadi -> East Ford -> Awnings (rising market street) -> Spice Corner -> Souk Porch
//              -> Objective B (covered souk hall, z 64, columns + skylights)
//   Wardens    Citadel -> Rampart -> Rampart Stair -> A terraces (z 192 / 144) -> A
//              Citadel -> Tank Lane -> Caravan Stair -> Caravan Yard -> B north door
//              Citadel -> Citadel Lane -> Citadel Steps -> Plaza
import { rect, zy, zc } from './util.js';

// river cross-section (Source y): south slope s1..s0, gravel bed s0..n0 (d below), north slope n0..n1
export const RIVER = { s1: -2250, s0: -2185, n0: -2075, n1: -2010, d: 32 };
export const wadiZ = (y) => (y < RIVER.s1 || y > RIVER.n1 ? 0 : y < RIVER.s0 ? -RIVER.d * (RIVER.s1 - y) / (RIVER.s1 - RIVER.s0) : y < RIVER.n0 ? -RIVER.d : -RIVER.d * (RIVER.n1 - y) / (RIVER.n1 - RIVER.n0));

// floor levels
export const Z = { wadi: 0, a: 96, a1: 144, a2: 192, mid: 128, ledge: 192, roof: 224, b: 64, cit: 256 };

const PLAIN = { mat: 'plaster_white' };
// cornice profile on the street walls: a deep moulded band under the coping
const COR = { h: 14, out: 7 };

export function build(K) {
  /** River section strips between x0..x1 from ySouth to yNorth (see WADI below). */
  const river = (id, x0, x1, ys, yn, o = {}, bank = false) => {
    const base = { wallMat: 'plaster_wall', cornice: COR, ...o };
    const wallS = { wallMats: { s: 'stone_wall' }, tops: { s: 150, ...(o.tops || {}) } };
    if (bank) K.region(id + '_bank', zc(rect(x0, ys, x1, RIVER.s1), Z.wadi), { mat: 'sand_floor', ...base, ...wallS, base: { h: 14, out: 4, mat: 'stone_block' } });
    const first = bank ? {} : wallS;
    K.region(id + '_slope_s', zy(rect(x0, RIVER.s1, x1, RIVER.s0), RIVER.s1, Z.wadi, RIVER.s0, Z.wadi - RIVER.d), { mat: 'sand_blend', ...base, ...first, base: false });
    K.region(id + '_bed', zc(rect(x0, RIVER.s0, x1, RIVER.n0), Z.wadi - RIVER.d), { mat: 'gravel', ...base, base: false });
    K.region(id + '_slope_n', zy(rect(x0, RIVER.n0, x1, RIVER.n1), RIVER.n0, Z.wadi - RIVER.d, RIVER.n1, Z.wadi), { mat: 'sand_blend', ...base, base: false });
    K.region(id, zc(rect(x0, RIVER.n1, x1, yn), Z.wadi), { mat: 'paving_setts', ...base, base: { h: 14, out: 4, mat: 'stone_block' } });
  };
  const ochre = { h: 44, mat: 'plaster_white#ochre' };
  const blue = { h: 40, mat: 'plaster_white#blue' };
  const green = { h: 40, mat: 'plaster_white#green' };

  // ======================================================================== WADI (Raider spawn)
  // A dry riverbed running east-west across the south of the town. Cross-section (south to
  // north): sandy south bank (Raider spawn) -> worn slope -> gravel channel 20u down -> slope
  // -> paved quay along the town wall. The fords carry the same section west and east, and
  // the bed runs on out of bounds both ways (seen, not walkable).
  river('wadi', -700, 700, -2550, -1850, { top: 330, paint: ochre }, true);
  river('ford_w', -1500, -700, -2250, -1950, { top: 320 });
  river('ford_e', 700, 1400, -2250, -1950, { top: 320 });
  river('wadi_far_w', -2900, -1500, -2250, -1950, { top: 150, tops: { n: 260 }, nav: false, decor: false });
  river('wadi_far_e', 1400, 2900, -2250, -1950, { top: 150, tops: { n: 260 }, nav: false, decor: false });
  K.clip([-1510, -2250, -40], [-1500, -1950, 600]);
  K.clip([1400, -2250, -40], [1410, -1950, 600]);

  // ======================================================================== WEST LANE -> A
  K.region('potters', zy(rect(-1500, -1950, -1160, -1100), -1950, 0, -1100, 48), {
    mat: 'paving_setts', top: 380, wallMat: 'ochre_plaster', cornice: COR, paint: blue,
  });
  K.stairs('olive_st', [[-1500, -1100], [-1160, -1100], [-1160, -950], [-1500, -950]], 48, Z.a, 3,
    { mat: 'stone_block', tops: { e: 390, w: 390 }, wallMats: { e: 'plaster_white', w: 'plaster_white' } });
  K.region('a_yard', zc([[-1700, -950], [-1500, -950], [-1160, -950], [-1100, -950], [-1100, -250], [-1520, -250], [-1700, -250]], Z.a), {
    mat: 'cobblestone', top: 420, tops: { n: 470 }, wallMat: 'plaster_white', cornice: COR, paint: green,
  });
  // Fountain Gate: a deep vaulted passage through the court's south range (the A choke)
  K.region('a_gate', zc(rect(-1700, -250, -1520, -100), Z.a), {
    arch: { spring: Z.a + 120, crown: Z.a + 178 }, wallMat: 'stone_block', archMat: 'stone_block', ringMat: 'arch_stone', mat: 'flagstone',
  });

  // ======================================================================== OBJECTIVE A
  // lower court (fountain) with a stair notch, two terraces stepping up toward the Wardens
  K.region('a_court', zc([[-1900, -100], [-1700, -100], [-1520, -100], [-1000, -100], [-1000, 600], [-1500, 600], [-1500, 480],
    [-1650, 480], [-1650, 600], [-1900, 600]], Z.a), {
    mat: 'flagstone', top: 470, tops: { e: 400 }, wallMat: 'limewash', cornice: COR, paint: ochre, windows: 'arched',
  });
  K.stairs('a_st1', [[-1650, 480], [-1500, 480], [-1500, 600], [-1650, 600]], Z.a, Z.a1, 3, { mat: 'stone_block' });
  K.region('a_terr1', zc([[-1900, 600], [-1650, 600], [-1500, 600], [-1000, 600], [-1000, 850], [-1250, 850], [-1300, 850],
    [-1300, 730], [-1450, 730], [-1450, 850], [-1900, 850]], Z.a1), {
    mat: 'flagstone', top: 520, wallMat: 'plaster_white', cornice: COR, riserMat: 'stone_block', edgeMat: 'stone_block',
  });
  K.stairs('a_st2', [[-1450, 730], [-1300, 730], [-1300, 850], [-1450, 850]], Z.a1, Z.a2, 3, { mat: 'stone_block' });
  // shaded loggia at the east end of the first terrace
  K.region('a_loggia', zc(rect(-1250, 850, -1000, 1100), Z.a1), {
    mat: 'zellige', ceil: Z.a1 + 150, ceilMat: 'cedar', top: 560, wallMat: 'plaster_white', base: false,
    beams: { dir: 'y', step: 64, w: 8, h: 9, mat: 'cedar' },
  });
  K.region('a_terr2', zc(rect(-1900, 850, -1250, 1100), Z.a2), {
    mat: 'flagstone', top: 600, wallMat: 'stone_block', cornice: COR, edgeMat: 'stone_block',
  });
  K.stairs('ramp_st', [[-1500, 1100], [-1300, 1100], [-1300, 1250], [-1500, 1250]], Z.a2, Z.cit, 4,
    { mat: 'stone_block', tops: { e: 640, w: 640 }, wallMats: { e: 'stone_block', w: 'stone_block' } });

  // ======================================================================== ROOFTOPS (mid -> A, one-way)
  K.stairs('roof_st', [[-450, 60], [-450, -100], [-650, -100], [-650, 60]], Z.mid, Z.roof, 6,
    { mat: 'stone_block', tops: { n: 470, s: 470 }, wallMats: { n: 'plaster_white', s: 'plaster_white' } });
  K.region('roof_run', zc(rect(-1000, -100, -650, 200), Z.roof), {
    mat: 'concrete_floor', top: Z.roof + 46, tops: { n: Z.roof + 150, e: Z.roof + 150 }, wallMat: 'plaster_white',
    capW: 12, base: { h: 6, out: 2, mat: 'plaster_trim' }, decor: false, rooftop: true,
  });

  // ======================================================================== MID
  K.stairs('mid_st1', [[-110, -1850], [110, -1850], [110, -1600], [-110, -1600]], Z.wadi, 64, 4,
    { mat: 'stone_block', tops: { e: 360, w: 360 }, wallMats: { e: 'plaster_white', w: 'plaster_white' }, paint: blue });
  K.region('mid_land', zc(rect(-110, -1600, 330, -1380), 64), { mat: 'paving_setts', top: 420, wallMat: 'plaster_white', cornice: COR, paint: blue });
  K.stairs('mid_st2', [[110, -1380], [330, -1380], [330, -1130], [110, -1130]], 64, Z.mid, 4,
    { mat: 'stone_block', tops: { e: 440, w: 440 }, wallMats: { e: 'plaster_white', w: 'plaster_white' }, paint: blue });
  K.region('mid_alley', zc(rect(110, -1130, 330, -1050), Z.mid), { mat: 'paving_setts', top: 470, wallMat: 'plaster_white' });
  K.region('gatehouse', zc(rect(110, -1050, 330, -850), Z.mid), {
    arch: { spring: Z.mid + 150, crown: Z.mid + 240 }, wallMat: 'stone_block', archMat: 'stone_block', ringMat: 'arch_stone', mat: 'flagstone',
  });
  K.region('mid', zc([[-450, -850], [110, -850], [330, -850], [450, -850], [450, -450], [300, -450], [300, -420], [230, -420],
    [230, -280], [300, -280], [300, 50], [450, 50], [450, 250], [-450, 250]], Z.mid), {
    mat: 'paving_setts', top: 500, tops: { s: 560 }, wallMat: 'plaster_white', cornice: COR, paint: ochre,
  });
  K.region('tower_ledge', zc(rect(300, -450, 450, 50), Z.ledge), {
    mat: 'stone_block', top: 600, wallMat: 'stone_block', edgeMat: 'stone_block', riserMat: 'stone_block',
  });
  K.stairs('tower_st', [[230, -280], [230, -420], [300, -420], [300, -280]], Z.mid, Z.ledge, 4, { mat: 'stone_block' });
  K.stairs('cit_st', [[-330, 250], [-80, 250], [-80, 650], [-330, 650]], Z.mid, Z.cit, 8,
    { mat: 'stone_block', tops: { e: 560, w: 600 }, wallMats: { e: 'stone_block', w: 'plaster_white' } });
  K.region('cit_lane', zc(rect(-330, 650, -80, 980), Z.cit), { mat: 'flagstone', top: 640, wallMat: 'stone_block', merlons: true });
  // vaulted gate passages through the citadel's thick curtain wall
  const gate = { mat: 'flagstone', arch: { spring: Z.cit + 150, crown: Z.cit + 236 }, wallMat: 'stone_block', archMat: 'stone_block', ringMat: 'arch_stone' };
  K.region('cit_gate_s', zc(rect(-330, 980, -80, 1100), Z.cit), gate);
  K.region('cit_gate_w', zc(rect(-660, 1250, -550, 1500), Z.cit), gate);
  K.region('cit_gate_e', zc(rect(550, 1150, 660, 1350), Z.cit), gate);

  // ======================================================================== CITADEL (Warden spawn)
  K.region('citadel', zc(rect(-550, 1100, 550, 1650), Z.cit), {
    mat: 'flagstone', top: 720, wallMat: 'stone_block', merlons: { w: 26, gap: 30, h: 24, d: 26 }, base: { h: 18, out: 6, mat: 'stone_block' },
  });
  K.region('rampart', zc(rect(-1500, 1250, -660, 1500), Z.cit), {
    mat: 'flagstone', top: 560, tops: { n: 720 }, wallMat: 'stone_block', merlons: true,
  });
  K.region('tank_lane', zc(rect(660, 1150, 1550, 1350), Z.cit), {
    mat: 'paving_setts', top: 600, tops: { n: 660 }, wallMat: 'plaster_white', cornice: COR, paint: green,
  });
  K.stairs('b_st', [[1300, 800], [1550, 800], [1550, 1150], [1300, 1150]], Z.b, Z.cit, 12,
    { mat: 'stone_block', tops: { e: 560, w: 560 }, wallMats: { e: 'plaster_white', w: 'plaster_white' } });
  K.region('caravan', zc(rect(1300, 540, 1800, 800), Z.b), {
    mat: 'cobblestone', top: 470, wallMat: 'ochre_plaster', cornice: COR, paint: ochre, windows: 'arched',
  });

  // ======================================================================== OBJECTIVE B: the souk hall
  K.region('souk_n', zc(rect(1450, 500, 1650, 540), Z.b), { mat: 'polished_stone', ceil: Z.b + 150, wallMat: 'stone_block', base: false });
  K.region('souk', zc(rect(1150, -200, 1950, 500), Z.b), {
    mat: 'polished_stone#warm', ceil: Z.b + 248, ceilTop: Z.b + 320, ceilMat: 'cedar', latticeMat: 'cedar', wallMat: 'plaster_wall#warm', base: { h: 22, out: 3, mat: 'tile_wall' },
    skylights: [
      { x0: 1256, y0: -120, x1: 1400, y1: 24, step: 24 }, { x0: 1704, y0: -120, x1: 1848, y1: 24, step: 24 },
      { x0: 1256, y0: 280, x1: 1400, y1: 424, step: 24 }, { x0: 1704, y0: 280, x1: 1848, y1: 424, step: 24 },
      { x0: 1464, y0: 64, x1: 1640, y1: 240, step: 22 },
    ],
    beams: { dir: 'y', step: 100, w: 10, h: 12, mat: 'cedar' },
  });
  K.region('souk_s', zc(rect(1500, -240, 1700, -200), Z.b), { mat: 'polished_stone', ceil: Z.b + 150, wallMat: 'stone_block', base: false });
  K.region('souk_w', zc(rect(1100, 50, 1150, 200), Z.b), { mat: 'polished_stone', ceil: Z.b + 136, wallMat: 'stone_block', base: false });

  // ======================================================================== EAST LANE -> B
  K.region('awnings', zy(rect(1100, -1950, 1400, -1250), -1950, 0, -1250, 48), {
    mat: 'paving_setts', top: 400, wallMat: 'plaster_white', cornice: COR, paint: blue, vary: true,
  });
  K.region('spice', zc(rect(1100, -1250, 1750, -950), 48), { mat: 'cobblestone', top: 430, wallMat: 'ochre_plaster', cornice: COR, paint: ochre });
  K.region('b_porch', zy(rect(1450, -950, 1750, -240), -950, 48, -240, Z.b), {
    mat: 'paving_setts', top: 450, wallMat: 'plaster_white', cornice: COR, paint: green,
  });

  // ======================================================================== CONNECTOR: Dyers' Lane
  K.region('dyers', zc(rect(450, -800, 860, -620), Z.mid), { mat: 'paving_setts', top: 480, wallMat: 'plaster_white', cornice: COR, paint: blue });
  K.stairs('dye_st', [[960, -620], [960, -800], [860, -800], [860, -620]], Z.b, Z.mid, 4,
    { mat: 'stone_block', tops: { n: 480, s: 480 }, wallMats: { n: 'plaster_white', s: 'plaster_white' } });
  K.region('dye_alley', zc(rect(960, -800, 1100, 200), Z.b), { mat: 'cobblestone', top: 430, wallMat: 'plaster_wall', cornice: COR, paint: ochre });
}

/** Callout zones (Source boxes): [key, x0, y0, z0, x1, y1, z1, display name]. */
export const CALLOUTS = [
  ['wadi', -700, -2550, -20, 700, -1850, 200, 'Wadi'],
  ['ford_w', -1500, -2250, -20, -700, -1950, 200, 'West Ford'],
  ['potters', -1500, -1950, -20, -1160, -1100, 220, "Potters' Row"],
  ['olive_yard', -1700, -1100, 30, -1100, -250, 260, 'Olive Yard'],
  ['fountain_gate', -1700, -250, 80, -1520, -100, 300, 'Fountain Gate'],
  ['a_court', -1900, -100, 80, -1000, 600, 320, 'Fountain Court'],
  ['terraces', -1900, 600, 130, -1250, 1100, 360, 'Terraces'],
  ['loggia', -1250, 600, 130, -1000, 1100, 320, 'Loggia'],
  ['rampart', -1500, 1100, 180, -550, 1500, 420, 'Rampart'],
  ['citadel', -550, 1100, 240, 550, 1650, 420, 'Citadel'],
  ['cit_steps', -330, 250, 110, -80, 1100, 420, 'Citadel Steps'],
  ['steps', -110, -1850, -20, 330, -1050, 300, 'Steps'],
  ['gatehouse', 110, -1050, 110, 330, -850, 300, 'Gatehouse'],
  ['plaza', -450, -850, 110, 300, 250, 330, 'Plaza'],
  ['tower', 300, -450, 110, 450, 250, 360, 'Tower Ledge'],
  ['roof_stair', -650, -100, 110, -450, 60, 360, 'Roof Stair'],
  ['rooftops', -1000, -100, 200, -650, 200, 420, 'Rooftops'],
  ['dyers', 450, -800, 40, 960, -620, 300, "Dyers' Lane"],
  ['dye_alley', 960, -800, 40, 1150, 200, 260, 'Dye Alley'],
  ['ford_e', 700, -2250, -20, 1400, -1950, 200, 'East Ford'],
  ['awnings', 1100, -1950, -20, 1400, -1250, 220, 'Awnings'],
  ['spice', 1100, -1250, 30, 1750, -950, 240, 'Spice Corner'],
  ['porch', 1450, -950, 30, 1750, -200, 260, 'Souk Porch'],
  ['souk', 1150, -240, 40, 1950, 540, 320, 'Souk'],
  ['caravan', 1300, 540, 40, 1800, 800, 260, 'Caravan Yard'],
  ['caravan_stair', 1300, 800, 40, 1550, 1150, 420, 'Caravan Stair'],
  ['tank_lane', 550, 1150, 240, 1550, 1350, 420, 'Tank Lane'],
];
