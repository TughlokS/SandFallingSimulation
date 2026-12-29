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
// hard: how well it stands up to being shot at. Stone at 60 is the toughest.
// shot: how it behaves when shot from the jet. Pairs are [gentlest, full force].
//   top: speed at full force, in cells per tick (50 = 6000 cells a second)
//   punch: how well one particle breaks hard things at top speed
//   mass: how well it throws loose things around
//   heat: warmth one particle passes on. Stone melts at 400 and vaporizes at 2200.
//   flow: particles per tick      width: of the nozzle      spread: of the cone, in radians
//   drag: speed lost per tick     lift: share of gravity it feels, negative rises
//   bounce: speed kept off a wall     blast: chance of taking neighbor cells along
//   fuse: ticks in flight before gas and fire go back to drifting
//   names: what the jet is called at low, middle and high force
//   gentle: what it does when it is too weak to break anything
// grain: how strongly the per-particle shade darkens the color.
export const ELEMENTS = [
    { id: TYPE.EMPTY, key: 'empty', label: 'Empty', color: [7, 7, 8], density: 0, state: STATE.AIR },
    { id: TYPE.SAND, key: 'sand', label: 'Sand', group: 'powder', color: [235, 200, 117], density: 10, state: STATE.POWDER, maxFall: 100,
        hard: 2, shot: { top: 30, punch: 12, mass: 8, flow: [6, 14], width: [5, 4], spread: [0.3, 0.035], drag: 0.004, bounce: 0.3, names: ['Sand spray', 'Sandblaster', 'Abrasive jet'] } },
    { id: TYPE.GRAVEL, key: 'gravel', label: 'Gravel', group: 'powder', color: [150, 143, 130], density: 12, state: STATE.POWDER, maxFall: 112, grain: 2.4,
        hard: 3.5, shot: { top: 36, punch: 42, mass: 14, flow: [2, 5], width: [5, 3], spread: [0.26, 0.04], drag: 0.001, bounce: 0.35, blast: 0.4, names: ['Gravel toss', 'Slingshot', 'Shotgun'] } },
    { id: TYPE.WATER, key: 'water', label: 'Water', group: 'liquid', color: [79, 164, 184], density: 5, state: STATE.LIQUID, maxFall: 100,
        hard: 1.5, shot: { top: 50, punch: 10, mass: 7, flow: [6, 9], width: [4, 1], spread: [0.22, 0.003], drag: 0.006, bounce: 0.25, names: ['Garden hose', 'Pressure washer', 'Water cutter'], gentle: 'Puts out fire' } },
    { id: TYPE.STONE, key: 'stone', label: 'Stone', group: 'static', color: [82, 79, 69], density: 100, state: STATE.STATIC,
        hard: 60 },
    { id: TYPE.WOOD, key: 'wood', label: 'Wood', group: 'static', color: [139, 90, 43], density: 100, state: STATE.STATIC,
        hard: 18 },
    { id: TYPE.FIRE, key: 'fire', label: 'Fire', group: 'special', color: [255, 69, 0], density: -1, state: STATE.FIRE, life: [80, 120], glow: true,
        shot: { top: 50, punch: 0, mass: 3, heat: [5, 2600], flow: [5, 12], width: [4, 1], spread: [0.32, 0.002], drag: 0.03, lift: -0.25, fuse: [8, 65], names: ['Flamethrower', 'Rocket jet', 'Laser'], gentle: 'Sets wood on fire' } },
    { id: TYPE.SMOKE, key: 'smoke', label: 'Smoke', group: 'gas', color: [136, 136, 136], density: -2, state: STATE.GAS, life: [80, 120],
        shot: { top: 12, punch: 0, mass: 1.2, flow: [4, 10], width: [5, 4], spread: [0.4, 0.12], drag: 0.05, lift: -0.2, fuse: [12, 90], names: ['Smoke puff', 'Smoke machine', 'Smoke cannon'] } },
    { id: TYPE.STEAM, key: 'steam', label: 'Steam', group: 'gas', color: [230, 230, 250], density: -1, state: STATE.GAS, life: [120, 300],
        shot: { top: 24, punch: 5, mass: 4, heat: [1, 60], flow: [5, 11], width: [4, 2], spread: [0.36, 0.05], drag: 0.03, lift: -0.2, fuse: [12, 90], names: ['Kettle', 'Steam vent', 'Steam lance'], gentle: 'Drifts' } },
    { id: TYPE.ACID, key: 'acid', label: 'Acid', group: 'liquid', color: [50, 205, 50], density: 6, state: STATE.LIQUID, maxFall: 96, glow: true,
        hard: 1.5, shot: { top: 44, punch: 9, mass: 7, flow: [5, 9], width: [4, 1.5], spread: [0.22, 0.01], drag: 0.006, bounce: 0.2, names: ['Acid spray', 'Acid washer', 'Etching jet'], gentle: 'Dissolves slowly' } },
    { id: TYPE.OIL, key: 'oil', label: 'Oil', group: 'liquid', color: [51, 51, 51], density: 2, state: STATE.LIQUID, maxFall: 80,
        hard: 1.2, shot: { top: 40, punch: 5, mass: 6, flow: [5, 9], width: [4, 1.5], spread: [0.22, 0.015], drag: 0.006, bounce: 0.2, names: ['Oil spray', 'Fuel jet', 'Injector'], gentle: 'Soaks wood' } },
    { id: TYPE.WOOD_OILED, key: 'wood-oiled', label: 'Oiled Wood', group: 'static', color: [74, 59, 42], density: 100, state: STATE.STATIC,
        hard: 16 },
    { id: TYPE.LAVA, key: 'lava', label: 'Lava', group: 'liquid', color: [255, 100, 0], density: 50, state: STATE.LIQUID, maxFall: 56, life: [1200, 1800],
        hard: 7, shot: { top: 26, punch: 16, mass: 16, heat: [30, 700], flow: [3, 7], width: [5, 3], spread: [0.2, 0.02], drag: 0.002, bounce: 0.1, blast: 0.2, names: ['Lava spill', 'Lava cannon', 'Thermal lance'], gentle: 'Sets wood on fire' } },
    { id: TYPE.ASH, key: 'ash', label: 'Ash', group: 'powder', color: [160, 160, 160], density: 3, state: STATE.POWDER, maxFall: 12,
        hard: 0.6, shot: { top: 16, punch: 0.8, mass: 2, flow: [5, 12], width: [5, 4], spread: [0.4, 0.1], drag: 0.03, lift: 0.3, bounce: 0.1, names: ['Ash cloud', 'Dust blower', 'Dust cannon'] } },
    { id: TYPE.NANOBOT, key: 'nanobot', label: 'Nano Bot', group: 'special', color: [255, 50, 110], density: 15, state: STATE.LIQUID, life: [90, 90], glow: true,
        hard: 5, shot: { top: 36, punch: 10, mass: 8, flow: [1, 2], width: [4, 2], spread: [0.3, 0.02], drag: 0.002, bounce: 0.2, names: ['Nano swarm', 'Nano darts', 'Nano needle'], gentle: 'Eats what it hits' } }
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

export const HARD = new Float32Array(size);
for (const e of ELEMENTS) HARD[e.id] = e.hard ?? 0;

export const MELT_HEAT = 400;
export const VAPOR_HEAT = 2200; // only a jet gets rock this hot
export const LAVA_MAX_HEAT = 1500;
export const SHADES = 30;
