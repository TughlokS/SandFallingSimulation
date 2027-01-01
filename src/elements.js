// Every material is defined here once. The simulation, the renderer and the
// menus all read this table, so a new element or color only changes this file.

export const STATE = { AIR: 0, POWDER: 1, LIQUID: 2, GAS: 3, FIRE: 4, STATIC: 5, SPARK: 6, LIGHT: 7 };

export const TYPE = {
    EMPTY: 0, SAND: 1, WATER: 2, STONE: 3, FIRE: 4, WOOD: 5, SMOKE: 6, STEAM: 7,
    ACID: 8, OIL: 9, WOOD_OILED: 10, LAVA: 11, ASH: 12, NANOBOT: 13, GRAVEL: 14, GLASS: 15,
    WET_SAND: 16, SLUDGE: 17, ICE: 18, NITROGEN: 19,
    STEEL: 20, MOLTEN_METAL: 21, ELECTRIC: 22, LIGHT: 23 // ids stop at 31, see World.packCell
};

// aka: other words the search in the library finds it by. Its picture is icons/<key>.svg.
// byproduct: other materials turn into it by themselves, so the library and the wheel leave it out.
// rarity: 1 to 5, common to legendary. Only for the look of its card, see card-facts.js.
// life: [min, max] steps a new particle starts with.
//   fire, gases, nanobot, electricity: steps left to live. Gases stay below 256, see OILY
//   oil, wood, oiled wood: burn timer, 0 = not burning
//   wood, sand, gravel, ash: below 0 is what has soaked in, see OILY
//   acid: strength, from 8 (pure) to 1 (mostly water)
// maxFall: top falling speed, in sixteenths of a cell per tick (16 = 120 cells a second).
// hard: how well it stands up to being shot at. Stone has 60. From 100 on, no explosion breaks it.
// brittle: [degrees, share of its hardness that is left when it is colder than that]
// tough: gas breaks it only where it is brittle
// shot: how it behaves when shot from the jet. Pairs are [gentlest, full force].
//   top: speed at full force, in cells per tick (50 = 6000 cells a second)
//   limit: share of the force that it gets at most, 1 when left out. Everything says that is 100%.
//   rub: degrees it gains from friction at top speed
//   hot: [degrees when slow, degrees gained at top speed], for what is hot by itself
//   punch: how well one particle breaks hard things at top speed
//   mass: how well it throws loose things around
//   heat: joules one particle passes on. A joule warms water by a quarter of a degree.
//   flow: particles per tick      width: of the nozzle      spread: of the cone, in radians
//   drag: speed lost per tick     lift: share of gravity it feels, negative rises
//   bounce: speed kept off a wall     blast: chance of taking neighbor cells along
//   fuse: ticks in flight before gas, fire and nano bots go back to moving by themselves
//   reach: cells a bolt gets, for electricity. It doesn't fly, it is there at once.
//   beam: what bolts join into at high force, see focusOf in jet.js
//     hot: [degrees when it starts to form, degrees gained when it is one line]      joules: per tick, once it is one line
//   light: for light, see light.js. Its speed is the same at any force.
//     hot: [degrees at no force, degrees gained evenly, degrees gained by force ** the last number]
//     joules: [at no force, gained by force ** the last number], for one particle
//   gentle: what it does when it is too weak to break anything
//   wear: chance that a grain is ground to dust when it breaks something
// acid: [strength it takes to dissolve one particle, chance per reaction].
// wire: [strength a charge loses per cell, joules a full one of 1000 leaves in each]. Only
// what has this conducts, see electric.js.
// clear: [share of light lost in each cell, most radians it turns there], for what light goes through
// mirror: [share of light kept in a bounce, the same when it glows], for what light bounces off
// smother: how well it puts out flames it touches.
// grain: how strongly the per-particle shade darkens the color.
// heat: how it takes up, passes on and loses heat. Temperatures are in degrees Celsius.
//   start: temperature of a new particle, 20 when left out
//   c: joules that make one particle one degree hotter. Air, gas and fire have none.
//   k: how well it conducts      stir: how much faster its own currents carry heat
//   most: joules it passes on to more of the same at once, 30 when left out
//   hops: heat also jumps this many cells at once inside a metal, see hop in thermal.js
//   air: share of the usual loss to the air
//   low, high: [where it changes, joules the change takes, what it becomes]
//   fire: temperatures at which it lights from a flame, lights by itself, and burns
//   reacts: temperature at which something else happens to it, see react in thermal.js
//   cracks: [degrees, chance per pass] when it is this hot and gets wet, or meets a gas
//     this much colder than itself
//   flameMax: a plain flame gets it no hotter than this
//   spares: what it gets no hotter than a plain flame would, however hot it is itself
//   gone: joules from a jet that destroy one particle outright
//   gas: what a gas gives to things it touches, or takes from them when it is cold
//     rate: joules per degree      most: joules at once      cost: life it loses per joule
//     stops: things already this warm, or this cold, get nothing
// soak: what liquids do inside it.
//   dry: what it is without any
//   water, oil: how it takes them up
//     holds: units at most, see DROP      full: what it becomes when it is at least half full
//     levels: how far they spread down, sideways and up. Infinity is on and on, 0 is never.
//     speed: share of the difference it passes on per visit      drinks: units per visit
//     keeps: units that never leave it again
//   clings: share of what it can hold that it never hands to another material. Keep it above
//     1 - 1 / levels up, or water runs in circles: down through gravel, and up again in the sand.
//   leaks: liquid seeps out where its side is open      burns: temperature of its flames when oily
const SAND_SOAKS = {
    dry: TYPE.SAND, clings: 0.82, burns: 480,
    water: { holds: 84, levels: [20, 10, 5], speed: 0.6, drinks: 12, full: TYPE.WET_SAND },
    oil: { holds: 72, levels: [12, 5, 3], speed: 0.25, drinks: 5 }
};
const ASH_SOAKS = {
    dry: TYPE.ASH, clings: 0.77, burns: 900,
    water: { holds: 144, levels: [8, 5, 4], speed: 0.3, drinks: 1.5, full: TYPE.SLUDGE },
    oil: { holds: 144, levels: [8, 5, 4], speed: 0.2, drinks: 3 }
};
const GRAVEL_SOAKS = {
    dry: TYPE.GRAVEL, clings: 0, leaks: true, burns: 800,
    water: { holds: 96, levels: [Infinity, Infinity, 0], speed: 0.9, drinks: 40, keeps: 8 },
    oil: { holds: 96, levels: [Infinity, Infinity, 0], speed: 0.35, drinks: 14, keeps: 20 }
};
const WOOD_SOAKS = {
    dry: TYPE.WOOD, clings: 1,
    water: { holds: 72, levels: [4, 4, 4], speed: 0.1, drinks: 0.6 },
    oil: { holds: 96, levels: [20, 20, 20], speed: 0.5, drinks: 6, full: TYPE.WOOD_OILED }
};
// What a porous cell holds is in World.life: 0 is dry, -a is a units of water, and
// -(OILY + a) is a units of oil. In a burning grain the oil is above 0. For wood, above 0
// is the time it still burns.
export const OILY = 256;
export const DROP = 240; // units in one particle of liquid
export const isDamp = life => life < 0 && life >= -OILY;
export const isOily = life => life < -OILY || life > OILY; // of a grain, also while it burns

// What hot metal can lie on without melting it.
const METAL_SPARES = [TYPE.STONE, TYPE.GRAVEL, TYPE.GLASS];

export const ELEMENTS = [
    { id: TYPE.EMPTY, key: 'empty', label: 'Empty', color: [7, 7, 8], density: 0, state: STATE.AIR },
    { id: TYPE.SAND, key: 'sand', label: 'Sand', aka: 'desert beach', group: 'powder', rarity: 1, color: [235, 200, 117], density: 10, state: STATE.POWDER, maxFall: 100,
        acid: [7, 0.02], smother: 0.12, hard: 2, shot: { top: 30, rub: 400, punch: 12, wear: 0.7, mass: 8, flow: [6, 14], width: [5, 4], spread: [0.3, 0.035], drag: 0.004, bounce: 0.3 },
        heat: { c: 1.3, k: 0.2, high: [500, 340, TYPE.GLASS], flameMax: 480, gone: 14000 },
        soak: SAND_SOAKS },
    { id: TYPE.GRAVEL, key: 'gravel', label: 'Gravel', aka: 'rocks pebbles', group: 'powder', rarity: 1, color: [150, 143, 130], density: 12, state: STATE.POWDER, maxFall: 112, grain: 2.4,
        acid: [6, 0.04], smother: 0.04, hard: 3.5, shot: { top: 36, rub: 480, punch: 42, wear: 0.4, mass: 14, flow: [2, 5], width: [5, 3], spread: [0.26, 0.04], drag: 0.001, bounce: 0.35, blast: 0.4 },
        heat: { c: 1.4, k: 0.7, high: [850, 3060, TYPE.LAVA], flameMax: 800, gone: 16000 },
        soak: GRAVEL_SOAKS },
    { id: TYPE.WATER, key: 'water', label: 'Water', aka: 'rain', group: 'liquid', rarity: 1, color: [79, 164, 184], density: 5, state: STATE.LIQUID, maxFall: 100,
        clear: [0.01, 0], wire: [50, 16], hard: 1.5, shot: { top: 50, rub: 75, punch: 10, mass: 7, flow: [6, 9], width: [4, 1], spread: [0.22, 0.003], drag: 0.006, bounce: 0.25, gentle: 'Puts out fire' },
        heat: { c: 4.2, k: 0.6, stir: 3, low: [0, 80, TYPE.ICE], high: [100, 600, TYPE.STEAM], gone: 936 } },
    { id: TYPE.STONE, key: 'stone', label: 'Stone', aka: 'rock wall', group: 'static', rarity: 1, color: [76, 98, 138], density: 100, state: STATE.STATIC,
        acid: [6, 0.035], hard: 60,
        heat: { c: 2.2, k: 1.7, high: [850, 2400, TYPE.LAVA], cracks: [450, 0.01], flameMax: 800, gone: 23000 } },
    { id: TYPE.STEEL, key: 'steel', label: 'Steel', aka: 'metal iron', group: 'static', rarity: 3, color: [126, 138, 152], density: 100, state: STATE.STATIC, grain: 1.1,
        mirror: [0.92, 0.75], wire: [1.4, 28], acid: [6, 0.02], hard: 180, brittle: [-50, 0.25], tough: true,
        heat: { c: 3.9, k: 45, most: 600, hops: 6, air: 2, high: [1450, 2100, TYPE.MOLTEN_METAL], spares: METAL_SPARES, gone: 45000 } },
    { id: TYPE.WOOD, key: 'wood', label: 'Wood', aka: 'log tree', group: 'static', rarity: 1, color: [139, 90, 43], density: 100, state: STATE.STATIC,
        acid: [4, 0.07], hard: 18,
        heat: { c: 1.1, k: 0.12, fire: { flash: 300, auto: 350, burns: 950 }, gone: 2700 },
        soak: WOOD_SOAKS },
    { id: TYPE.FIRE, key: 'fire', label: 'Fire', aka: 'flame', group: 'special', rarity: 3, color: [255, 69, 0], density: -1, state: STATE.FIRE, life: [80, 120], glow: true,
        shot: { top: 50, limit: 0.85, hot: [1200, 4000], punch: 0, mass: 3, heat: [10, 24000], flow: [5, 12], width: [4, 1], spread: [0.32, 0.002], drag: 0.03, lift: -0.25, fuse: [8, 65], gentle: 'Sets wood on fire' },
        heat: { start: 1100 } },
    { id: TYPE.ELECTRIC, key: 'electricity', label: 'Electricity', aka: 'lightning spark', group: 'special', rarity: 5, color: [140, 180, 255], density: -1, state: STATE.SPARK, life: [12, 30], glow: true,
        shot: { top: 50, reach: [14, 700], beam: { hot: [3000, 24800], joules: 300000 }, punch: 0, mass: 0, heat: [30, 2600], flow: [0.6, 2.4], width: [2, 1], spread: [0.35, 0.02], drag: 0, lift: 0, gentle: 'Runs through metal and water' },
        heat: { start: 3000 } },
    { id: TYPE.LIGHT, key: 'light', label: 'Light', aka: 'laser beam sun lamp ray', group: 'special', rarity: 5, color: [255, 244, 214], density: -1, state: STATE.LIGHT, glow: true,
        shot: { top: 50, light: { hot: [200, 200, 29600, 15], joules: [4, 30000, 20] }, punch: 0, mass: 0, flow: [6, 6], width: [3, 2], spread: [0.1, 0.002], drag: 0, lift: 0, gentle: 'Warms what it hits' },
        heat: { start: 200 } },
    { id: TYPE.SMOKE, key: 'smoke', label: 'Smoke', aka: 'cloud', group: 'gas', rarity: 1, color: [136, 136, 136], density: -2, state: STATE.GAS, life: [80, 120], clear: [0.06, 0.1],
        shot: { top: 12, rub: 40, punch: 0, mass: 1.2, flow: [4, 10], width: [5, 4], spread: [0.4, 0.12], drag: 0.05, lift: -0.2, fuse: [12, 90] } },
    { id: TYPE.STEAM, key: 'steam', label: 'Steam', aka: 'vapor cloud', group: 'gas', rarity: 2, color: [230, 230, 250], density: -1, state: STATE.GAS, life: [120, 300], clear: [0.03, 0.14],
        shot: { top: 24, hot: [110, 70], punch: 5, mass: 4, heat: [25, 300], flow: [5, 11], width: [4, 2], spread: [0.36, 0.05], drag: 0.03, lift: -0.2, fuse: [12, 90], gentle: 'Drifts' },
        heat: { start: 105, gas: { rate: 0.2, stops: 95, most: 20, cost: 0.35 } } },
    { id: TYPE.NITROGEN, key: 'nitrogen', label: 'Nitrogen', aka: 'freeze snow', group: 'gas', rarity: 3, color: [150, 225, 246], density: 1, state: STATE.GAS, life: [160, 250], clear: [0.03, 0.08], smother: 0.6,
        shot: { top: 26, hot: [-190, 40], punch: 1.5, mass: 3, heat: [20, 500], flow: [5, 11], width: [4, 2], spread: [0.36, 0.05], drag: 0.03, lift: 0.15, fuse: [12, 90], gentle: 'Freezes water' },
        heat: { start: -190, gas: { rate: 0.2, stops: -150, most: 20, cost: 0.35 } } },
    { id: TYPE.ACID, key: 'acid', label: 'Acid', aka: 'corrosive', group: 'liquid', rarity: 3, color: [50, 205, 50], density: 6, state: STATE.LIQUID, maxFall: 96, glow: true, life: [8, 8],
        clear: [0.014, 0], wire: [30, 16], hard: 1.5, shot: { top: 44, rub: 70, punch: 9, mass: 7, flow: [5, 9], width: [4, 1.5], spread: [0.22, 0.01], drag: 0.006, bounce: 0.2, gentle: 'Dissolves slowly' },
        heat: { c: 3.9, k: 0.55, stir: 3, high: [110, 600, TYPE.STEAM], gone: 950 } },
    { id: TYPE.OIL, key: 'oil', label: 'Oil', aka: 'fuel', group: 'liquid', rarity: 2, color: [51, 51, 51], density: 2, state: STATE.LIQUID, maxFall: 80,
        acid: [3, 0.015], hard: 1.2, shot: { top: 40, rub: 130, punch: 5, mass: 6, flow: [5, 9], width: [4, 1.5], spread: [0.22, 0.015], drag: 0.006, bounce: 0.2, gentle: 'Soaks wood' },
        heat: { c: 1.6, k: 0.15, stir: 6, fire: { flash: 60, auto: 230, burns: 1100 }, gone: 420 } },
    { id: TYPE.WOOD_OILED, key: 'wood-oiled', label: 'Oiled Wood', byproduct: true, aka: 'log', group: 'static', rarity: 2, color: [74, 59, 42], density: 100, state: STATE.STATIC, life: [-OILY - 96, -OILY - 96],
        acid: [5, 0.05], hard: 16,
        heat: { c: 1.2, k: 0.14, fire: { flash: 200, auto: 320, burns: 1000 }, gone: 2700 },
        soak: WOOD_SOAKS },
    { id: TYPE.LAVA, key: 'lava', label: 'Lava', aka: 'magma volcano', group: 'liquid', rarity: 4, color: [255, 100, 0], density: 50, state: STATE.LIQUID, maxFall: 56,
        wire: [40, 12], hard: 7, shot: { top: 26, rub: 250, punch: 16, mass: 16, heat: [200, 7000], flow: [3, 7], width: [5, 3], spread: [0.2, 0.02], drag: 0.002, bounce: 0.1, blast: 0.2, gentle: 'Sets wood on fire' },
        heat: { start: 1250, c: 3.5, k: 0.6, stir: 5, air: 0.3, low: [850, 2400, TYPE.STONE], gone: 23000 } },
    { id: TYPE.MOLTEN_METAL, key: 'molten-metal', label: 'Molten Metal', aka: 'liquid steel', group: 'liquid', rarity: 4, color: [255, 176, 64], density: 70, state: STATE.LIQUID, maxFall: 70, glow: true,
        mirror: [0.75, 0.75], wire: [2, 20], hard: 9, shot: { top: 26, rub: 200, punch: 18, mass: 18, heat: [250, 8000], flow: [3, 7], width: [5, 3], spread: [0.2, 0.02], drag: 0.002, bounce: 0.1, blast: 0.2, gentle: 'Sets wood on fire' },
        heat: { start: 1600, c: 5.5, k: 30, stir: 1, air: 0.3, low: [1450, 2100, TYPE.STEEL], spares: METAL_SPARES, gone: 45000 } },
    { id: TYPE.ASH, key: 'ash', label: 'Ash', byproduct: true, aka: 'dust', group: 'powder', rarity: 1, color: [160, 160, 160], density: 3, state: STATE.POWDER, maxFall: 12,
        hard: 0.6, shot: { top: 16, rub: 80, punch: 0.8, mass: 2, flow: [5, 12], width: [5, 4], spread: [0.4, 0.1], drag: 0.03, lift: 0.3, bounce: 0.1 },
        heat: { c: 0.4, k: 0.08, reacts: 450, gone: 1000 },
        soak: ASH_SOAKS },
    { id: TYPE.NANOBOT, key: 'nanobot', label: 'Nano Bot', aka: 'robot swarm', group: 'special', rarity: 5, color: [255, 50, 110], density: 15, state: STATE.LIQUID, life: [90, 90], glow: true,
        acid: [4, 0.08], hard: 5, shot: { top: 36, rub: 130, punch: 10, mass: 8, flow: [1, 2], width: [4, 2], spread: [0.3, 0.02], drag: 0.04, lift: 0, fuse: [20, 70], bounce: 0.2, gentle: 'Eats what it hits' },
        heat: { c: 2.0, k: 5.0, reacts: 200 } },
    { id: TYPE.GLASS, key: 'glass', label: 'Glass', aka: 'window', group: 'static', rarity: 2, color: [178, 206, 204], density: 100, state: STATE.STATIC, grain: 0.6, glint: 50,
        clear: [0.006, 0], hard: 9,
        heat: { c: 2.0, k: 1.0, high: [1400, 1470, TYPE.LAVA], cracks: [100, 0.1], flameMax: 1300, gone: 20000 } },
    { id: TYPE.WET_SAND, key: 'wet-sand', label: 'Wet Sand', byproduct: true, aka: 'mud castle', group: 'powder', rarity: 2, color: [158, 122, 66], density: 11, state: STATE.POWDER, maxFall: 106, life: [-84, -84],
        wire: [80, 28], acid: [8, 0.015], smother: 0.3, hard: 3, shot: { top: 24, rub: 75, punch: 8, wear: 0.5, mass: 11, flow: [5, 11], width: [5, 4], spread: [0.24, 0.04], drag: 0.003, bounce: 0.05, gentle: 'Smothers fire' },
        heat: { c: 2.6, k: 2.0, gone: 15000 },
        soak: SAND_SOAKS },
    { id: TYPE.SLUDGE, key: 'sludge', label: 'Sludge', byproduct: true, aka: 'mud', group: 'liquid', rarity: 2, color: [66, 76, 94], density: 8, state: STATE.LIQUID, maxFall: 64, life: [-144, -144],
        wire: [70, 24], smother: 0.4, hard: 2.5, shot: { top: 20, rub: 70, punch: 3, mass: 12, flow: [5, 10], width: [5, 4], spread: [0.26, 0.05], drag: 0.008, bounce: 0, gentle: 'Smothers fire' },
        heat: { c: 3.2, k: 1.2, stir: 2, gone: 3500 },
        soak: ASH_SOAKS },
    { id: TYPE.ICE, key: 'ice', label: 'Ice', aka: 'frozen', group: 'static', rarity: 2, color: [150, 205, 240], density: 100, state: STATE.STATIC, clear: [0.02, 0.05], hard: 7,
        heat: { start: -80, c: 1.9, k: 2.2, high: [0, 80, TYPE.WATER], gone: 1150 } }
];

// SHOWN is what the library and the wheel show, in that order. MATERIALS are all there are.
export const GROUPS = { special: 'Special', gas: 'Gases', liquid: 'Liquids', powder: 'Powders', static: 'Solids' };
export const MATERIALS = Object.keys(GROUPS).flatMap(group => ELEMENTS.filter(e => e.group === group));
export const SHOWN = MATERIALS.filter(e => !e.byproduct);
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
// 1 for cells other particles can move into: air, gas, fire and sparks.
export const OPEN = new Uint8Array(size);
for (const e of ELEMENTS) {
    DENSITY[e.id] = e.density;
    STATE_OF[e.id] = e.state;
    MAX_FALL[e.id] = e.maxFall ?? 0;
    if (e.life) {
        LIFE_MIN[e.id] = e.life[0];
        LIFE_RANGE[e.id] = e.life[1] - e.life[0];
    }
    OPEN[e.id] = e.state === STATE.POWDER || e.state === STATE.LIQUID || e.state === STATE.STATIC ? 0 : 1;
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
export const SPARED = new Float32Array(size * size).fill(Infinity); // read it at hot << 5 | cold
export const GONE_AT = new Float32Array(size).fill(Infinity);
// BURNS is the temperature of its flames, and 0 for everything that can't burn. FUEL
// burns by itself, and grains only while there is oil in them.
export const FUEL = new Uint8Array(size);
const FLASH = new Float32Array(size).fill(Infinity);
export const AUTO = new Float32Array(size).fill(Infinity);
export const BURNS = new Float32Array(size);
export const ACTS = new Float32Array(size).fill(Infinity); // the lowest of these where anything happens
export const CRACKS_AT = new Float32Array(size).fill(Infinity), CRACKS = new Float32Array(size);
export const HOPS = new Uint8Array(size); // cells
export const GAS_STOPS = new Float32Array(size), GAS_MOST = new Float32Array(size), GAS_COST = new Float32Array(size);
for (const { id, heat } of ELEMENTS) {
    if (!heat) continue;
    const { start = AMBIENT, c = 0, low, high, fire, flameMax, reacts = Infinity, cracks, gone, gas, hops = 0 } = heat;
    START[id] = start;
    CAP[id] = c;
    HOPS[id] = hops;
    if (low) { LOW[id] = low[0]; LOW_DONE[id] = low[0] - low[1] / c; LOW_TO[id] = low[2]; }
    if (high) { HIGH[id] = high[0]; HIGH_DONE[id] = high[0] + high[1] / c; HIGH_TO[id] = high[2]; }
    if (fire) { FUEL[id] = 1; FLASH[id] = fire.flash; AUTO[id] = fire.auto; BURNS[id] = fire.burns; }
    if (flameMax) FLAME_MAX[id] = flameMax;
    if (gone) GONE_AT[id] = gone;
    if (cracks) [CRACKS_AT[id], CRACKS[id]] = cracks;
    if (gas) { GAS_STOPS[id] = gas.stops; GAS_MOST[id] = gas.most; GAS_COST[id] = gas.cost; }
    ACTS[id] = Math.min(HIGH_DONE[id], FLASH[id], reacts);
}
for (const { id, heat } of ELEMENTS) for (const cold of heat?.spares ?? []) SPARED[id << 5 | cold] = FLAME_MAX[cold];

// How much heat moves in one pass over a warm chunk, in joules. Heat runs 120 times
// faster than in real life, with 30 passes a second.
//   pair: for every two materials, joules per degree between them. Read it at a << 5 | b.
//   limit: the most joules those two can pass on at once
//   air: joules per degree and open side, lost to the air      leak: lost to the background
//   flame: joules per degree a flame gives to what it touches
//   gas: joules per degree between a gas and what it touches, 0 for gases that do nothing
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
        if (a.heat.most) limit[a.id << 5 | a.id] = a.heat.most * every;
        for (const b of solids) {
            const ka = pull(a.heat), kb = pull(b.heat), at = a.id << 5 | b.id;
            const slow = a === b && a.id === TYPE.LAVA ? LAVA_SELF : 1;
            pair[at] = slow * Math.min(2 * ka * kb / (ka + kb), PAIR_CAP * Math.min(a.heat.c, b.heat.c));
        }
    }
    // Water and acid carry heat off faster.
    for (const wet of [TYPE.WATER, TYPE.ACID]) for (const { id } of solids) limit[wet << 5 | id] = limit[id << 5 | wet] = 60 * every;
    const gas = Float64Array.from({ length: size }, (_, id) => (BY_ID[id]?.heat?.gas?.rate ?? 0) * every);
    return { every, pair, limit, air, leak, flame: 0.016 * every, gas };
}
const HUGE = 600000; // cells
const RATES = heatRates(1), HUGE_RATES = heatRates(2);
export const heatRatesFor = cells => cells > HUGE ? HUGE_RATES : RATES;

// Soaking. Tables with 64 entries are for a material and a liquid. Read them at
// type | IN_WATER or type | IN_OIL.
export const IN_WATER = 0, IN_OIL = size;
export const POROUS = new Uint8Array(size);
export const DRY_AS = Uint8Array.from({ length: size }, (_, type) => type);
export const CLINGS = new Float32Array(size), LEAKS = new Uint8Array(size);
export const HOLDS = new Uint8Array(2 * size), FULL_AS = new Uint8Array(2 * size), KEEPS = new Uint8Array(2 * size);
export const SOAK_SPEED = new Float32Array(2 * size), DRINKS = new Float32Array(2 * size);
// How much fuller, as a share, a cell has to be to pass anything on.
export const STEP_DOWN = new Float32Array(2 * size), STEP_SIDE = new Float32Array(2 * size), STEP_UP = new Float32Array(2 * size);
for (const { id, soak } of ELEMENTS) {
    if (!soak) continue;
    POROUS[id] = 1;
    DRY_AS[id] = soak.dry;
    CLINGS[id] = soak.clings;
    LEAKS[id] = soak.leaks ? 1 : 0;
    if (soak.burns) { BURNS[id] = soak.burns; AUTO[id] = AUTO[TYPE.OIL]; }
    for (const [at, { holds, levels, speed, drinks, keeps = 0, full = soak.dry }] of [[id | IN_WATER, soak.water], [id | IN_OIL, soak.oil]]) {
        HOLDS[at] = holds;
        FULL_AS[at] = full;
        KEEPS[at] = keeps;
        SOAK_SPEED[at] = speed;
        DRINKS[at] = drinks;
        [STEP_DOWN[at], STEP_SIDE[at], STEP_UP[at]] = levels.map(n => 1 / n); // Infinity for never
    }
}

export const HARD = new Float32Array(size);
export const BRITTLE_AT = new Float32Array(size).fill(-Infinity), BRITTLE = new Float32Array(size), TOUGH = new Uint8Array(size);
export const ACID_COST = new Uint8Array(size); // 0: acid leaves it alone
export const ACID_RATE = new Float32Array(size);
export const SMOTHER = new Float32Array(size);
// How light gets on with it, see light.js. 0 for what is neither clear nor a mirror.
export const DIMS = new Float32Array(size), SCATTERS = new Float32Array(size), MIRRORS = new Float32Array(size), MIRRORS_HOT = new Float32Array(size);
export const LOSES = new Float32Array(size), WIRE_HEAT = new Float32Array(size); // 0: does not conduct
for (const e of ELEMENTS) {
    HARD[e.id] = e.hard ?? 0;
    if (e.brittle) [BRITTLE_AT[e.id], BRITTLE[e.id]] = e.brittle;
    TOUGH[e.id] = e.tough ? 1 : 0;
    [ACID_COST[e.id], ACID_RATE[e.id]] = e.acid ?? [0, 0];
    SMOTHER[e.id] = e.smother ?? 0;
    if (e.clear) [DIMS[e.id], SCATTERS[e.id]] = e.clear;
    if (e.mirror) [MIRRORS[e.id], MIRRORS_HOT[e.id]] = e.mirror;
    if (e.wire) [LOSES[e.id], WIRE_HEAT[e.id]] = e.wire;
}

export const SHADES = 30;
