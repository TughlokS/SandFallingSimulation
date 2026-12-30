// Every material is defined here once. The simulation, the renderer and the
// menus all read this table, so a new element or color only changes this file.

export const STATE = { AIR: 0, POWDER: 1, LIQUID: 2, GAS: 3, FIRE: 4, STATIC: 5 };

export const TYPE = {
    EMPTY: 0, SAND: 1, WATER: 2, STONE: 3, FIRE: 4, WOOD: 5, SMOKE: 6, STEAM: 7,
    ACID: 8, OIL: 9, WOOD_OILED: 10, LAVA: 11, ASH: 12, NANOBOT: 13, GRAVEL: 14, GLASS: 15,
    WET_SAND: 16, SLUDGE: 17, ICE: 18 // ids stop at 31, see World.packCell
};

// life: [min, max] steps a new particle starts with.
//   fire, smoke, steam, nanobot: steps left to live
//   oil, wood, oiled wood: burn timer, 0 = not burning
//   wood, oiled wood: below 0 it is damp and has to dry before it can burn
//   acid: strength, from 8 (pure) to 1 (mostly water)
// maxFall: top falling speed, in sixteenths of a cell per tick (16 = 120 cells a second).
// hard: how well it stands up to being shot at. Stone at 60 is the toughest.
// shot: how it behaves when shot from the jet. Pairs are [gentlest, full force].
//   top: speed at full force, in cells per tick (50 = 6000 cells a second)
//   punch: how well one particle breaks hard things at top speed
//   mass: how well it throws loose things around
//   heat: joules one particle passes on. A joule warms water by a quarter of a degree.
//   flow: particles per tick      width: of the nozzle      spread: of the cone, in radians
//   drag: speed lost per tick     lift: share of gravity it feels, negative rises
//   bounce: speed kept off a wall     blast: chance of taking neighbor cells along
//   fuse: ticks in flight before gas and fire go back to drifting
//   names: what the jet is called at low, middle and high force
//   gentle: what it does when it is too weak to break anything
//   wear: chance that a grain is ground to dust when it breaks something
// acid: [strength it takes to dissolve one particle, chance per reaction].
// smother: how well it puts out flames it touches.
// grain: how strongly the per-particle shade darkens the color.
// heat: how it takes up, passes on and loses heat. Temperatures are in degrees Celsius.
//   start: temperature of a new particle, 20 when left out
//   c: joules that make one particle one degree hotter. Air, gas and fire have none.
//   k: how well it conducts      stir: how much faster its own currents carry heat
//   air: share of the usual loss to the air
//   low, high: [where it changes, joules the change takes, what it becomes]
//   fire: temperatures at which it lights from a flame, lights by itself, and burns
//   reacts: temperature at which something else happens to it, see react in thermal.js
//   cracks: [temperature, chance per pass] when it is this hot and gets wet
//   flameMax: a plain flame gets it no hotter than this
//   gone: joules from a jet that destroy one particle outright
export const ELEMENTS = [
    { id: TYPE.EMPTY, key: 'empty', label: 'Empty', color: [7, 7, 8], density: 0, state: STATE.AIR },
    { id: TYPE.SAND, key: 'sand', label: 'Sand', group: 'powder', color: [235, 200, 117], density: 10, state: STATE.POWDER, maxFall: 100,
        acid: [7, 0.02], smother: 0.12, hard: 2, shot: { top: 30, punch: 12, wear: 0.7, mass: 8, flow: [6, 14], width: [5, 4], spread: [0.3, 0.035], drag: 0.004, bounce: 0.3, names: ['Sand spray', 'Sandblaster', 'Abrasive jet'] },
        heat: { c: 1.3, k: 0.2, high: [500, 340, TYPE.GLASS], flameMax: 480, gone: 14000 } },
    { id: TYPE.GRAVEL, key: 'gravel', label: 'Gravel', group: 'powder', color: [150, 143, 130], density: 12, state: STATE.POWDER, maxFall: 112, grain: 2.4,
        acid: [6, 0.04], smother: 0.04, hard: 3.5, shot: { top: 36, punch: 42, wear: 0.4, mass: 14, flow: [2, 5], width: [5, 3], spread: [0.26, 0.04], drag: 0.001, bounce: 0.35, blast: 0.4, names: ['Gravel toss', 'Slingshot', 'Shotgun'] },
        heat: { c: 1.4, k: 0.7, high: [850, 3060, TYPE.LAVA], flameMax: 800, gone: 16000 } },
    { id: TYPE.WATER, key: 'water', label: 'Water', group: 'liquid', color: [79, 164, 184], density: 5, state: STATE.LIQUID, maxFall: 100,
        hard: 1.5, shot: { top: 50, punch: 10, mass: 7, flow: [6, 9], width: [4, 1], spread: [0.22, 0.003], drag: 0.006, bounce: 0.25, names: ['Garden hose', 'Pressure washer', 'Water cutter'], gentle: 'Puts out fire' },
        heat: { c: 4.2, k: 0.6, stir: 3, low: [0, 80, TYPE.ICE], high: [100, 600, TYPE.STEAM], gone: 936 } },
    { id: TYPE.STONE, key: 'stone', label: 'Stone', group: 'static', color: [82, 79, 69], density: 100, state: STATE.STATIC,
        acid: [6, 0.035], hard: 60,
        heat: { c: 2.2, k: 1.7, high: [850, 2400, TYPE.LAVA], cracks: [450, 0.01], flameMax: 800, gone: 23000 } },
    { id: TYPE.WOOD, key: 'wood', label: 'Wood', group: 'static', color: [139, 90, 43], density: 100, state: STATE.STATIC,
        acid: [4, 0.07], hard: 18,
        heat: { c: 1.1, k: 0.12, fire: { flash: 300, auto: 350, burns: 950 }, gone: 2700 } },
    { id: TYPE.FIRE, key: 'fire', label: 'Fire', group: 'special', color: [255, 69, 0], density: -1, state: STATE.FIRE, life: [80, 120], glow: true,
        shot: { top: 50, punch: 0, mass: 3, heat: [10, 24000], flow: [5, 12], width: [4, 1], spread: [0.32, 0.002], drag: 0.03, lift: -0.25, fuse: [8, 65], names: ['Flamethrower', 'Rocket jet', 'Laser'], gentle: 'Sets wood on fire' },
        heat: { start: 1100 } },
    { id: TYPE.SMOKE, key: 'smoke', label: 'Smoke', group: 'gas', color: [136, 136, 136], density: -2, state: STATE.GAS, life: [80, 120],
        shot: { top: 12, punch: 0, mass: 1.2, flow: [4, 10], width: [5, 4], spread: [0.4, 0.12], drag: 0.05, lift: -0.2, fuse: [12, 90], names: ['Smoke puff', 'Smoke machine', 'Smoke cannon'] } },
    { id: TYPE.STEAM, key: 'steam', label: 'Steam', group: 'gas', color: [230, 230, 250], density: -1, state: STATE.GAS, life: [120, 300],
        shot: { top: 24, punch: 5, mass: 4, heat: [25, 300], flow: [5, 11], width: [4, 2], spread: [0.36, 0.05], drag: 0.03, lift: -0.2, fuse: [12, 90], names: ['Kettle', 'Steam vent', 'Steam lance'], gentle: 'Drifts' },
        heat: { start: 105 } },
    { id: TYPE.ACID, key: 'acid', label: 'Acid', group: 'liquid', color: [50, 205, 50], density: 6, state: STATE.LIQUID, maxFall: 96, glow: true, life: [8, 8],
        hard: 1.5, shot: { top: 44, punch: 9, mass: 7, flow: [5, 9], width: [4, 1.5], spread: [0.22, 0.01], drag: 0.006, bounce: 0.2, names: ['Acid spray', 'Acid washer', 'Etching jet'], gentle: 'Dissolves slowly' },
        heat: { c: 3.9, k: 0.55, stir: 3, high: [110, 600, TYPE.STEAM], gone: 950 } },
    { id: TYPE.OIL, key: 'oil', label: 'Oil', group: 'liquid', color: [51, 51, 51], density: 2, state: STATE.LIQUID, maxFall: 80,
        acid: [3, 0.015], hard: 1.2, shot: { top: 40, punch: 5, mass: 6, flow: [5, 9], width: [4, 1.5], spread: [0.22, 0.015], drag: 0.006, bounce: 0.2, names: ['Oil spray', 'Fuel jet', 'Injector'], gentle: 'Soaks wood' },
        heat: { c: 1.6, k: 0.15, stir: 6, fire: { flash: 60, auto: 230, burns: 1100 }, gone: 420 } },
    { id: TYPE.WOOD_OILED, key: 'wood-oiled', label: 'Oiled Wood', group: 'static', color: [74, 59, 42], density: 100, state: STATE.STATIC,
        acid: [5, 0.05], hard: 16,
        heat: { c: 1.2, k: 0.14, fire: { flash: 200, auto: 320, burns: 1000 }, gone: 2700 } },
    { id: TYPE.LAVA, key: 'lava', label: 'Lava', group: 'liquid', color: [255, 100, 0], density: 50, state: STATE.LIQUID, maxFall: 56,
        hard: 7, shot: { top: 26, punch: 16, mass: 16, heat: [200, 7000], flow: [3, 7], width: [5, 3], spread: [0.2, 0.02], drag: 0.002, bounce: 0.1, blast: 0.2, names: ['Lava spill', 'Lava cannon', 'Thermal lance'], gentle: 'Sets wood on fire' },
        heat: { start: 1250, c: 3.5, k: 0.6, stir: 5, air: 0.3, low: [850, 2400, TYPE.STONE], gone: 23000 } },
    { id: TYPE.ASH, key: 'ash', label: 'Ash', group: 'powder', color: [160, 160, 160], density: 3, state: STATE.POWDER, maxFall: 12,
        hard: 0.6, shot: { top: 16, punch: 0.8, mass: 2, flow: [5, 12], width: [5, 4], spread: [0.4, 0.1], drag: 0.03, lift: 0.3, bounce: 0.1, names: ['Ash cloud', 'Dust blower', 'Dust cannon'] },
        heat: { c: 0.4, k: 0.08, reacts: 450, gone: 1000 } },
    { id: TYPE.NANOBOT, key: 'nanobot', label: 'Nano Bot', group: 'special', color: [255, 50, 110], density: 15, state: STATE.LIQUID, life: [90, 90], glow: true,
        acid: [4, 0.08], hard: 5, shot: { top: 36, punch: 10, mass: 8, flow: [1, 2], width: [4, 2], spread: [0.3, 0.02], drag: 0.002, bounce: 0.2, names: ['Nano swarm', 'Nano darts', 'Nano needle'], gentle: 'Eats what it hits' },
        heat: { c: 2.0, k: 5.0, reacts: 200 } },
    { id: TYPE.GLASS, key: 'glass', label: 'Glass', group: 'static', color: [178, 206, 204], density: 100, state: STATE.STATIC, grain: 0.6, glint: 50,
        hard: 9,
        heat: { c: 2.0, k: 1.0, high: [1400, 1470, TYPE.LAVA], cracks: [100, 0.1], gone: 20000 } },
    { id: TYPE.WET_SAND, key: 'wet-sand', label: 'Wet Sand', group: 'powder', color: [158, 122, 66], density: 11, state: STATE.POWDER, maxFall: 106,
        acid: [8, 0.015], smother: 0.3, hard: 3, shot: { top: 24, punch: 8, wear: 0.5, mass: 11, flow: [5, 11], width: [5, 4], spread: [0.24, 0.04], drag: 0.003, bounce: 0.05, names: ['Sand clods', 'Slurry pump', 'Slurry cutter'], gentle: 'Smothers fire' },
        heat: { c: 2.6, k: 2.0, high: [100, 250, TYPE.SAND], gone: 15000 } },
    { id: TYPE.SLUDGE, key: 'sludge', label: 'Sludge', group: 'liquid', color: [66, 76, 94], density: 8, state: STATE.LIQUID, maxFall: 64,
        smother: 0.4, hard: 2.5, shot: { top: 20, punch: 3, mass: 12, flow: [5, 10], width: [5, 4], spread: [0.26, 0.05], drag: 0.008, bounce: 0, names: ['Sludge splat', 'Mudslinger', 'Mud cannon'], gentle: 'Smothers fire' },
        heat: { c: 3.2, k: 1.2, stir: 2, high: [100, 400, TYPE.ASH], gone: 3500 } },
    { id: TYPE.ICE, key: 'ice', label: 'Ice', group: 'static', color: [150, 205, 240], density: 100, state: STATE.STATIC, hard: 7,
        heat: { start: -80, c: 1.9, k: 2.2, high: [0, 80, TYPE.WATER], gone: 1150 } }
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

// Heat. A stored temperature may run past the point where the material changes. What it
// runs over by is how far the melting or boiling has come. LOW and HIGH are the limits
// of the temperature it really has.
export const AMBIENT = 20;
export const MAX_TEMP = 4000; // copies hold eighths of a degree in 16 bits
export const START = new Float32Array(size).fill(AMBIENT);
export const CAP = new Float32Array(size); // 0: holds no heat of its own
export const LOW = new Float32Array(size).fill(-Infinity);
export const HIGH = new Float32Array(size).fill(Infinity);
// Stored temperatures at which a change is complete, and what comes out of it.
export const LOW_DONE = new Float32Array(size).fill(-Infinity), LOW_TO = new Uint8Array(size);
export const HIGH_DONE = new Float32Array(size).fill(Infinity), HIGH_TO = new Uint8Array(size);
export const FLAME_MAX = new Float32Array(size).fill(Infinity);
export const GONE_AT = new Float32Array(size).fill(Infinity);
// Fuel. BURNS is the temperature of its flames, and 0 for everything that can't burn.
const FLASH = new Float32Array(size).fill(Infinity);
export const AUTO = new Float32Array(size).fill(Infinity);
export const BURNS = new Float32Array(size);
export const ACTS = new Float32Array(size).fill(Infinity); // the lowest of these where anything happens
export const CRACKS_AT = new Float32Array(size).fill(Infinity), CRACKS = new Float32Array(size);
for (const { id, heat } of ELEMENTS) {
    if (!heat) continue;
    const { start = AMBIENT, c = 0, low, high, fire, flameMax, reacts = Infinity, cracks, gone } = heat;
    START[id] = start;
    CAP[id] = c;
    if (low) { LOW[id] = low[0]; LOW_DONE[id] = low[0] - low[1] / c; LOW_TO[id] = low[2]; }
    if (high) { HIGH[id] = high[0]; HIGH_DONE[id] = high[0] + high[1] / c; HIGH_TO[id] = high[2]; }
    if (fire) { FLASH[id] = fire.flash; AUTO[id] = fire.auto; BURNS[id] = fire.burns; }
    if (flameMax) FLAME_MAX[id] = flameMax;
    if (gone) GONE_AT[id] = gone;
    if (cracks) [CRACKS_AT[id], CRACKS[id]] = cracks;
    ACTS[id] = Math.min(HIGH_DONE[id], FLASH[id], reacts);
}

// How much heat moves in one pass over a warm chunk, in joules. Heat runs 120 times
// faster than in real life, with 30 passes a second.
//   pair: for every two materials, joules per degree between them. Read it at a << 5 | b.
//   limit: the most joules those two can pass on at once
//   air: joules per degree and open side, lost to the air      leak: lost to the background
//   flame: joules per degree a flame gives to what it touches
//   steam: joules per degree steam gives to what it settles on
// Huge worlds make half the passes and move twice as much in each.
const HEAT_SPEED = 120, PASSES = 30;
const PAIR_CAP = 0.22; // more than this share of the smaller particle's heat would overshoot
const LAVA_SELF = 0.4; // lava passes less heat to other lava, so it can form a crust
function heatRates(every) {
    const pair = new Float32Array(size * size), limit = new Float32Array(size * size).fill(30 * every);
    const air = new Float32Array(size), leak = new Float32Array(size);
    const pull = ({ k, stir = 1 }) => k * stir * 0.01 * HEAT_SPEED / PASSES * every;
    const solids = ELEMENTS.filter(e => e.heat?.c);
    for (const a of solids) {
        air[a.id] = 0.015 * every * (a.heat.air ?? 1);
        leak[a.id] = 0.0025 * every;
        for (const b of solids) {
            const ka = pull(a.heat), kb = pull(b.heat), at = a.id << 5 | b.id;
            const slow = a === b && a.id === TYPE.LAVA ? LAVA_SELF : 1;
            pair[at] = slow * Math.min(2 * ka * kb / (ka + kb), PAIR_CAP * Math.min(a.heat.c, b.heat.c));
        }
    }
    // Water and acid carry heat off faster.
    for (const wet of [TYPE.WATER, TYPE.ACID]) for (const { id } of solids) limit[wet << 5 | id] = limit[id << 5 | wet] = 60 * every;
    return { every, pair, limit, air, leak, flame: 0.016 * every, steam: 0.2 * every };
}
const HUGE = 600000; // cells
const RATES = heatRates(1), HUGE_RATES = heatRates(2);
export const heatRatesFor = cells => cells > HUGE ? HUGE_RATES : RATES;

export const HARD = new Float32Array(size);
export const ACID_COST = new Uint8Array(size); // 0: acid leaves it alone
export const ACID_RATE = new Float32Array(size);
export const SMOTHER = new Float32Array(size);
for (const e of ELEMENTS) {
    HARD[e.id] = e.hard ?? 0;
    [ACID_COST[e.id], ACID_RATE[e.id]] = e.acid ?? [0, 0];
    SMOTHER[e.id] = e.smother ?? 0;
}

export const SHADES = 30;
