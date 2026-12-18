// SIROCCO identity: every player-visible name in one place. Internal keys stay as they are
// ('T' = Raiders / attackers, 'CT' = Wardens / defenders, 'c4' = the breach charge,
// bombsites 'A' / 'B' = Objective A / B). UI code reads names from here, never hard-codes them.

export const GAME = {
  title: 'SIROCCO',
  tagline: 'Tactical assault · hill-town warfare',
  map: 'Qasr',
  mode: 'Breach',
  modeLong: 'Breach · Ranked rules',
};

export const TEAM = {
  T: { name: 'Raiders', short: 'RDR', role: 'Attack', emblem: 'emRaiders' },
  CT: { name: 'Wardens', short: 'WRD', role: 'Defend', emblem: 'emWardens' },
};
export const teamName = (t) => TEAM[t]?.name || String(t ?? '');
export const teamEmblem = (t) => (t === 'CT' ? 'emWardens' : 'emRaiders');

export const WIN_TEXT = { T: 'Raiders win', CT: 'Wardens win' };

// round-end reason lines (keys come from rules.js)
export const REASON_TEXT = {
  elimination: 'Opposing squad eliminated',
  bomb_exploded: 'Charge detonated',
  bomb_defused: 'Charge disarmed',
  time: 'Wardens hold the town',
};

export const OBJ = {
  charge: 'Breach charge',
  plant: 'Plant charge',
  planting: 'Planting charge',
  disarm: 'Disarm',
  disarming: 'Disarming charge',
  kit: 'Disarm kit',
  site: (s) => `Objective ${s}`,
};

/**
 * Original area names for the radar location line. Keys are whatever the map's callout
 * volumes use; unknown keys are title-cased so a new map works without touching this table.
 */
export const AREA = {
  tspawn: 'Raider Camp', t_spawn: 'Raider Camp', ct_spawn: 'Warden Post',
  a_site: 'Objective A', b_site: 'Objective B',
  t_ramp: 'Camp Ramp', suicide: 'Drop Lane', top_mid: 'Upper Souk', outside_long: 'Well Yard',
  long_doors: 'Gatehouse', long_corner: 'Gate Bend', blue: 'Blue Shutters', pit: 'Cistern', side_pit: 'Cistern Edge',
  long: 'Long Road', a_car: 'Cart Stop', a_ramp: 'Terrace Ramp', goose: 'Olive Nook', a_plat: 'Terrace',
  short: 'Stair Lane', catwalk: 'Roof Walk', xbox: 'Crate Stack', mid: 'Souk', mid_doors: 'Souk Arch',
  ct_mid: 'Warden Steps', under_a: 'Under Terrace', lower_tunnels: 'Lower Cellars', tunnel_stairs: 'Cellar Stairs',
  upper_tunnels: 'Upper Cellars', outside_tunnels: 'Cellar Mouth', b_plat: 'Chapel Steps', b_tunnel_exit: 'Cellar Exit',
  b_window: 'Arch Window', b_window_ct: 'Arch Window', b_doors: 'Courtyard Gate', mid_to_b: 'Souk Alley',
  tunnels: 'Cellars', lower_mid: 'Lower Souk',
};
export function areaName(key) {
  if (!key) return '';
  if (AREA[key]) return AREA[key];
  return String(key).replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Manufacturer line under each weapon in the buy menu. */
export const MAKER = {
  Kestrel: 'Kestrel Defense · Warden issue',
  Atlas: 'Atlas Arms · Raider workshop',
  Ferro: 'Ferro Armi · Mediterranean winds',
  Ondra: 'Ondra Works · precision steel',
};
export const makerOf = (name) => MAKER[String(name || '').split(' ')[0]] || '';
