// config.js — every tuning number and the five labyrinth themes in one place.
// The Lantern Labyrinth: carry a lantern through five procedurally grown
// mazes, gather three star shards and the brass key in each, and open the
// gate before the candle-clock runs down. Wisps patrol the corridors.

export const VIEW = { width: 1280, height: 800 };

// The maze viewport (left) and the side panel (right) inside the canvas.
export const MAZE_BOX = { x: 24, y: 92, w: 952, h: 684 };
export const PANEL = { x: 992, y: 92, w: 264, h: 684 };
export const HUD_H = 76;

export const PLAYER = {
  radiusCells: 0.30,      // collision radius, in cell units
  speedCells: 3.4,        // walking speed, cells per second
  dashMultiplier: 1.85,
  staminaMax: 100,
  staminaDrain: 42,       // per second while dashing
  staminaRegen: 26,       // per second while not dashing
  invulnerableSeconds: 2.2,
};

export const LANTERN = {
  lightCells: 3.1,        // bright radius around the bearer
  flareCells: 6.4,        // radius while flaring
  flareSeconds: 2.6,
  flareCooldown: 7,
  flareCost: 15,          // score points
  hintSeconds: 3.2,
  hintCost: 40,
  hintsPerRun: 6,
};

export const SCORE = {
  gem: 25,
  shard: 150,
  key: 200,
  gate: 300,
  heartBonus: 250,        // per heart left at victory
  timeBonusPerSecond: 4,  // per second left when a gate opens
  wispPenalty: 0,
};

export const RUN = { hearts: 3, shardsPerLevel: 3, gemsPerLevel: 14 };

// Five labyrinths, growing in size, loopiness, wisp count and time pressure.
// Each theme repaints walls, floor, fog and accents; names carry the story.
export const LEVELS = [
  {
    name: 'The Hedge Garden', cols: 15, rows: 11, loops: 5, wisps: 1,
    seconds: 150, wispSpeed: 1.55,
    story: 'Moonlit hedges hum with crickets. The first shards fell here.',
    theme: {
      sky: '#0a1a12', floorA: '#17301f', floorB: '#132a1b', floorLine: '#0d2014',
      wall: '#2e6b3e', wallTop: '#4c9a5c', wallDark: '#1c4527', speck: '#79c98a',
      fog: '4,14,8', accent: '#ffd76a', panel: '#0e2115',
    },
  },
  {
    name: 'The Stone Crypt', cols: 17, rows: 13, loops: 7, wisps: 2,
    seconds: 170, wispSpeed: 1.7,
    story: 'Cold flags, older names. Something drifts between the tombs.',
    theme: {
      sky: '#0b0e18', floorA: '#232838', floorB: '#1d2230', floorLine: '#141826',
      wall: '#4a5468', wallTop: '#6d7b96', wallDark: '#2c3446', speck: '#93a5c4',
      fog: '16,20,36', accent: '#ffd76a', panel: '#121627',
    },
  },
  {
    name: 'The Ember Cavern', cols: 21, rows: 15, loops: 10, wisps: 2,
    seconds: 195, wispSpeed: 1.85,
    story: 'The rock itself glows. Mind the heat — and the patrols.',
    theme: {
      sky: '#180b06', floorA: '#33200f', floorB: '#2b1a0c', floorLine: '#1d1107',
      wall: '#6e3a1e', wallTop: '#a85a2c', wallDark: '#45220f', speck: '#ffb066',
      fog: '34,18,8', accent: '#ffd76a', panel: '#221106',
    },
  },
  {
    name: 'The Frost Vault', cols: 23, rows: 17, loops: 12, wisps: 3,
    seconds: 215, wispSpeed: 2.0,
    story: 'Your breath fogs the lantern glass. The ice remembers feet.',
    theme: {
      sky: '#07121e', floorA: '#1b3247', floorB: '#162a3d', floorLine: '#0e1f30',
      wall: '#3d6a8c', wallTop: '#6fa8c9', wallDark: '#274a63', speck: '#c4e9ff',
      fog: '4,11,18', accent: '#ffd76a', panel: '#0b1d2c',
    },
  },
  {
    name: 'The Star Observatory', cols: 27, rows: 19, loops: 15, wisps: 3,
    seconds: 240, wispSpeed: 2.15,
    story: 'Above the clouds, the last gate waits under a turning sky.',
    theme: {
      sky: '#0d0820', floorA: '#271b47', floorB: '#21163d', floorLine: '#170f2c',
      wall: '#53408c', wallTop: '#7d63c4', wallDark: '#372a63', speck: '#c9b3ff',
      fog: '20,14,44', accent: '#ffd76a', panel: '#170f30',
    },
  },
];

export const WISP = {
  radiusCells: 0.34,
  catchCells: 0.52,       // touch distance that costs a heart
  sightCells: 4.5,        // path distance at which a wisp starts hunting
  huntMultiplier: 1.25,
  repathSeconds: 0.6,
};

export const BEST_KEY = 'lantern-labyrinth-best-v1';
