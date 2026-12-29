// Every material is defined here once. The simulation, the renderer and the
// menus all read this table, so a new element or color only changes this file.

export const STATE = { AIR: 0, POWDER: 1, LIQUID: 2, GAS: 3, FIRE: 4, STATIC: 5 };

export const TYPE = {
    EMPTY: 0, SAND: 1, WATER: 2, STONE: 3, FIRE: 4, WOOD: 5, SMOKE: 6, STEAM: 7,
    ACID: 8, OIL: 9, WOOD_OILED: 10, LAVA: 11, ASH: 12, NANOBOT: 13, GRAVEL: 14
};

// life: [min, max] steps a new particle starts with.
//   fire, smoke, steam, nanobot: steps left to live
//   lava: heat, from 1500 (hot) down to 0 (turns to stone)
//   stone, gravel: heat, melts above MELT_HEAT
//   oil, oiled wood: burn timer, 0 = not burning
// maxFall: top falling speed, in sixteenths of a cell per tick (16 = 120 cells a second).
// grain: how strongly the per-particle shade darkens the color.
export const ELEMENTS = [
    { id: TYPE.EMPTY, key: 'empty', label: 'Empty', color: [7, 7, 8], density: 0, state: STATE.AIR },
    { id: TYPE.SAND, key: 'sand', label: 'Sand', group: 'powder', color: [235, 200, 117], density: 10, state: STATE.POWDER, maxFall: 100 },
    { id: TYPE.GRAVEL, key: 'gravel', label: 'Gravel', group: 'powder', color: [150, 143, 130], density: 12, state: STATE.POWDER, maxFall: 112, grain: 2.4 },
    { id: TYPE.WATER, key: 'water', label: 'Water', group: 'liquid', color: [79, 164, 184], density: 5, state: STATE.LIQUID, maxFall: 100 },
    { id: TYPE.STONE, key: 'stone', label: 'Stone', group: 'static', color: [82, 79, 69], density: 100, state: STATE.STATIC },
    { id: TYPE.WOOD, key: 'wood', label: 'Wood', group: 'static', color: [139, 90, 43], density: 100, state: STATE.STATIC },
    { id: TYPE.FIRE, key: 'fire', label: 'Fire', group: 'special', color: [255, 69, 0], density: -1, state: STATE.FIRE, life: [80, 120], glow: true },
    { id: TYPE.SMOKE, key: 'smoke', label: 'Smoke', group: 'gas', color: [136, 136, 136], density: -2, state: STATE.GAS, life: [80, 120] },
    { id: TYPE.STEAM, key: 'steam', label: 'Steam', group: 'gas', color: [230, 230, 250], density: -1, state: STATE.GAS, life: [100, 100] },
    { id: TYPE.ACID, key: 'acid', label: 'Acid', group: 'liquid', color: [50, 205, 50], density: 6, state: STATE.LIQUID, maxFall: 96, glow: true },
    { id: TYPE.OIL, key: 'oil', label: 'Oil', group: 'liquid', color: [51, 51, 51], density: 2, state: STATE.LIQUID, maxFall: 80 },
    { id: TYPE.WOOD_OILED, key: 'wood-oiled', label: 'Oiled Wood', group: 'static', color: [74, 59, 42], density: 100, state: STATE.STATIC },
    { id: TYPE.LAVA, key: 'lava', label: 'Lava', group: 'liquid', color: [255, 100, 0], density: 50, state: STATE.LIQUID, maxFall: 56, life: [1200, 1800] },
    { id: TYPE.ASH, key: 'ash', label: 'Ash', group: 'powder', color: [160, 160, 160], density: 3, state: STATE.POWDER, maxFall: 12 },
    { id: TYPE.NANOBOT, key: 'nanobot', label: 'Nano Bot', group: 'special', color: [255, 50, 110], density: 15, state: STATE.LIQUID, life: [90, 90], glow: true }
];

export const GROUPS = ['powder', 'liquid', 'gas', 'static', 'special'];
export const MATERIALS = ELEMENTS.filter(e => e.id !== TYPE.EMPTY);
export const BY_KEY = Object.fromEntries(ELEMENTS.map(e => [e.key, e]));
export const BY_ID = [];
for (const e of ELEMENTS) BY_ID[e.id] = e;

export const cssColor = e => `rgb(${e.color.join(', ')})`;

// Flat lookup tables for the hot loops.
const size = 32;
export const DENSITY = new Int8Array(size);
export const STATE_OF = new Uint8Array(size);
export const MAX_FALL = new Int8Array(size);
export const LIFE_MIN = new Int16Array(size);
export const LIFE_RANGE = new Int16Array(size);
// 1 for cells other particles can move into: air, gas and fire.
export const OPEN = new Uint8Array(size);
for (const e of ELEMENTS) {
    DENSITY[e.id] = e.density;
    STATE_OF[e.id] = e.state;
    MAX_FALL[e.id] = e.maxFall ?? 0;
    if (e.life) {
        LIFE_MIN[e.id] = e.life[0];
        LIFE_RANGE[e.id] = e.life[1] - e.life[0];
    }
    OPEN[e.id] = e.state === STATE.AIR || e.state === STATE.GAS || e.state === STATE.FIRE ? 1 : 0;
}

export const MELT_HEAT = 400;
export const LAVA_MAX_HEAT = 1500;
export const SHADES = 30;
