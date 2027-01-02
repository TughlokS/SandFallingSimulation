// The color of every cell. Everything that can be worked out ahead is in tables of packed
// colors, which both ways of drawing read: renderer.js here, card-renderer.js on the
// graphics card.

import { TYPE, ELEMENTS, SHADES, CAP, BURNS, LOW, HIGH, OILY, IN_WATER, IN_OIL, POROUS, DRY_AS, HOLDS } from '../elements.js';

const LIFT = 6;      // brightness added before the shade is taken away
const GRAIN = 0.7;   // default strength of the shade
const GLOWS_FROM = 450, GLOWS_FULLY = 1450; // degrees
const GLOW_ONLY = 720;   // from here on a hot thing shows nothing of its own color any more
// Lava and molten metal start with the color that stone and steel have when they melt, so
// nothing jumps when one turns into the other.
const LAVA_DARK = LOW[TYPE.LAVA], LAVA_BRIGHT = 1250;
const MOLTEN_DARK = LOW[TYPE.MOLTEN_METAL], MOLTEN_BRIGHT = 1650;

const clamp = v => v < 0 ? 0 : v > 255 ? 255 : v | 0;
const pack = (r, g, b) => (255 << 24 | clamp(b) << 16 | clamp(g) << 8 | clamp(r));

const COLOR = ELEMENTS.reduce((all, e) => { all[e.id] = e.color; return all; }, []);

// Colors for everything that isn't hot: PALETTE[type * SHADES + shade].
const PALETTE = new Int32Array(32 * SHADES);
for (const e of ELEMENTS) {
    for (let s = 0; s < SHADES; s++) {
        // A few cells of glass catch the light.
        const d = e.id === TYPE.EMPTY ? 0 : e.glint && s === 0 ? e.glint : LIFT - s * (e.grain ?? GRAIN);
        PALETTE[e.id * SHADES + s] = pack(e.color[0] + d, e.color[1] + d, e.color[2] + d);
    }
}
export const colorOf = (type, shade) => PALETTE[type * SHADES + shade];

// For pictures that stand still. n, from 0 to 1, picks one of its shades, or of the colors
// that it flickers through in the world.
const FLICKERS = {
    [TYPE.FIRE]: [pack(255, 240, 110), pack(255, 110, 20), pack(255, 110, 20), pack(165, 30, 10)],
    [TYPE.ELECTRIC]: [pack(240, 250, 255), pack(110, 200, 255), pack(80, 90, 230), pack(80, 90, 230)],
    [TYPE.LIGHT]: [pack(255, 255, 255), pack(255, 250, 232), pack(255, 236, 190), pack(255, 222, 150)]
};
export const stillColor = (type, n) => FLICKERS[type]?.[n * 4 | 0] ?? colorOf(type, n * SHADES | 0);
// Large hot areas are common, so lava and everything that glows also read from tables,
// with 64 steps from cold to glowing.
const LEVELS = 64;
function heatTable(colorAt) {
    const table = new Int32Array(LEVELS * SHADES);
    for (let level = 0; level < LEVELS; level++) {
        for (let s = 0; s < SHADES; s++) table[level * SHADES + s] = pack(...colorAt(level / (LEVELS - 1), s * GRAIN));
    }
    return table;
}
const levelOf = (degrees, dark, bright, levels = LEVELS) => degrees >= bright ? levels - 1 : degrees <= dark ? 0 : ((degrees - dark) * (levels - 1) / (bright - dark)) | 0;
const blend = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);

// What color heat has, whatever it is that is hot: dark red, orange, yellow, nearly white.
const HEAT_COLORS = [
    [450, [96, 14, 10]], [600, [142, 24, 12]], [720, [186, 40, 15]], [850, [226, 72, 22]], [980, [250, 112, 32]],
    [1120, [255, 158, 58]], [1280, [255, 198, 98]], [1450, [255, 232, 164]]
];
function colorOfHeat(degrees) {
    let k = 1;
    while (k < HEAT_COLORS.length - 1 && degrees > HEAT_COLORS[k][0]) k++;
    const [low, from] = HEAT_COLORS[k - 1], [high, to] = HEAT_COLORS[k];
    return blend(from, to, Math.max(0, Math.min(1, (degrees - low) / (high - low))));
}
// Solid things that are hot. At GLOWS_FROM they look as they do in PALETTE, grain and all, so
// the glow has no edge. While something melts, its stored temperature runs on, but it gets no
// hotter, and no brighter.
const GLOW_LEVELS = 128, SHIMMERS_FROM = 64;
const degreesAt = (level, type) => Math.max(LOW[type], Math.min(HIGH[type], GLOWS_FROM + (GLOWS_FULLY - GLOWS_FROM) * level / (GLOW_LEVELS - 1)));
const GLOWING = COLOR.map((_, type) => {
    const table = new Int32Array(GLOW_LEVELS * SHADES);
    for (let level = 0; level < GLOW_LEVELS; level++) for (let s = 0; s < SHADES; s++) {
        const degrees = degreesAt(level, type), way = Math.max(0, Math.min(1, (degrees - GLOWS_FROM) / (GLOW_ONLY - GLOWS_FROM)));
        const cold = PALETTE[type * SHADES + s], own = [cold & 255, cold >> 8 & 255, cold >> 16 & 255];
        table[level * SHADES + s] = pack(...blend(own, colorOfHeat(degrees).map(v => v + LIFT - s * GRAIN), way * way * (3 - 2 * way)));
    }
    return table;
});
// The light that one hot cell sheds on what is around it, see shine.js. It is a little
// redder than the cell, and grows fast with the temperature.
const SHINES_FROM = 500, SHINE = [0.85, 0.66, 0.4];
const SHEDS = new Int32Array(32 * GLOW_LEVELS);
for (const { id } of ELEMENTS) if (CAP[id] !== 0) for (let level = 0; level < GLOW_LEVELS; level++) {
    const degrees = degreesAt(level, id), t = Math.max(0, (degrees - SHINES_FROM) / (GLOWS_FULLY - SHINES_FROM));
    SHEDS[id * GLOW_LEVELS + level] = pack(...colorOfHeat(degrees).map((v, k) => v * v / 255 * SHINE[k] * t ** 1.3));
}
// Weak acid looks more like water.
const ACID = Array.from({ length: 9 }, (_, strength) => blend(COLOR[TYPE.WATER], COLOR[TYPE.ACID], Math.min(1, 0.3 + strength * 0.1)));

// Things that soaked something up get darker the more they hold, in 16 steps.
const STAINS = 16;
const STAIN = new Int32Array(64 * STAINS * SHADES);
const SOAKED = [ // dry, full of water, full of oil
    [TYPE.SAND, COLOR[TYPE.WET_SAND], [92, 72, 42]],
    [TYPE.ASH, COLOR[TYPE.SLUDGE], [70, 66, 62]],
    [TYPE.GRAVEL, [92, 94, 96], [68, 62, 54]],
    [TYPE.WOOD, [90, 68, 51], COLOR[TYPE.WOOD_OILED]]
];
for (const { id, grain = GRAIN } of ELEMENTS) {
    if (!POROUS[id]) continue;
    const [dry, wet, oily] = SOAKED.find(([type]) => type === DRY_AS[id]);
    for (const [liquid, full] of [[IN_WATER, wet], [IN_OIL, oily]]) for (let k = 0; k < STAINS; k++) for (let s = 0; s < SHADES; s++) {
        const d = LIFT - s * grain; // a little is seen at once
        STAIN[((id | liquid) * STAINS + k) * SHADES + s] = pack(...blend(COLOR[dry], full, Math.sqrt((k + 1) / STAINS)).map(v => v + d));
    }
}
export function stain(type, life, shade) {
    const oily = life < -OILY, at = oily ? type | IN_OIL : type | IN_WATER;
    return STAIN[(at * STAINS + (((oily ? -life - OILY : -life) * (STAINS - 1) / HOLDS[at]) | 0)) * SHADES + shade];
}
const melted = (from, bright) => heatTable((t, d) => blend(colorOfHeat(from).map(v => v + LIFT), bright, t).map(v => v - d));
const LAVA = melted(LAVA_DARK, [270, 235, 65]);
const MOLTEN = melted(MOLTEN_DARK, [280, 246, 186]);

// Steam and nitrogen thin out into the background as they age.
const THINS_FROM = 200; // life
const thinning = (color, least, most) => heatTable((t, d) => blend(COLOR[TYPE.EMPTY], color.map(v => v - d), least + (most - least) * t));
const THINS = COLOR.map(() => null);
THINS[TYPE.STEAM] = thinning(COLOR[TYPE.STEAM], 0.08, 0.8);
THINS[TYPE.NITROGEN] = thinning(COLOR[TYPE.NITROGEN], 0.1, 0.7);

// The heat view, like a thermal camera: blue is cold, room temperature is dark, and hot
// goes from red to white. Materials keep a hint of how bright they are, or a cold scene
// would be one dark patch.
export const HEAT_STOPS = [
    [-190, [170, 238, 255]], [-80, [120, 215, 255]], [0, [40, 105, 220]], [20, [44, 48, 66]], [60, [88, 42, 116]], [100, [150, 38, 128]],
    [300, [214, 50, 70]], [600, [244, 118, 28]], [950, [255, 200, 60]], [1300, [255, 255, 235]]
];
const HEAT_FROM = HEAT_STOPS[0][0], HEAT_TO = 1300, HEAT_STEP = 2; // degrees
const HEAT_STEPS = (HEAT_TO - HEAT_FROM) / HEAT_STEP + 1, HINT = 0.14;
const HEAT = new Int32Array(32 * HEAT_STEPS);
for (const { id, color: [r, g, b] } of ELEMENTS) {
    const hint = (0.3 * r + 0.6 * g + 0.1 * b - 110) * HINT;
    for (let k = 0, stop = 0; k < HEAT_STEPS; k++) {
        const degrees = HEAT_FROM + k * HEAT_STEP;
        if (degrees > HEAT_STOPS[stop + 1][0]) stop++;
        const [low, from] = HEAT_STOPS[stop], [high, to] = HEAT_STOPS[stop + 1];
        HEAT[id * HEAT_STEPS + k] = pack(...blend(from, to, (degrees - low) / (high - low)).map(v => v + hint));
    }
}
// Where a temperature is on a line on which all stops are equally far apart, 0 to 1, and the
// color there. The colors of the world differ a little, because each material adds its own brightness.
export function heatScaleAt(celsius) {
    const last = HEAT_STOPS.length - 1, degrees = Math.max(HEAT_FROM, Math.min(HEAT_TO, celsius));
    const stop = Math.min(last - 1, HEAT_STOPS.findLastIndex(([from]) => from <= degrees));
    const [low, from] = HEAT_STOPS[stop], [high, to] = HEAT_STOPS[stop + 1], part = (degrees - low) / (high - low);
    return { along: (stop + part) / last, color: blend(from, to, part) };
}

export function heatColor(type, stored) {
    const degrees = stored < LOW[type] ? LOW[type] : stored > HIGH[type] ? HIGH[type] : stored;
    const k = (degrees - HEAT_FROM) / HEAT_STEP | 0;
    return HEAT[type * HEAT_STEPS + (k < 0 ? 0 : k >= HEAT_STEPS ? HEAT_STEPS - 1 : k)];
}

let seed = 1;
const flicker = () => { // 0 to 31, new for every cell and frame
    seed = Math.imul(seed, 1664525) + 1013904223 | 0;
    return seed >>> 27;
};

export function glow(type, degrees, shade) {
    const level = levelOf(degrees, GLOWS_FROM, GLOWS_FULLY, GLOW_LEVELS);
    // Very hot things shimmer, more and more.
    const s = level < SHIMMERS_FROM ? shade : shade + (((flicker() * SHADES >> 5) - shade) * (level - SHIMMERS_FROM) / (GLOW_LEVELS - SHIMMERS_FROM) | 0);
    return GLOWING[type][level * SHADES + s];
}

export function liveColor(type, life, shade, degrees) {
    const thins = THINS[type];
    if (thins !== null) return thins[levelOf(life, 0, THINS_FROM) * SHADES + shade];
    const f = flicker();
    if (type === TYPE.LAVA || type === TYPE.MOLTEN_METAL) {
        const s = shade - (f >> 1), at = s > 0 ? s : 0;
        return type === TYPE.LAVA ? LAVA[levelOf(degrees, LAVA_DARK, LAVA_BRIGHT) * SHADES + at]
            : MOLTEN[levelOf(degrees, MOLTEN_DARK, MOLTEN_BRIGHT) * SHADES + at];
    }
    if (type === TYPE.FIRE) {
        if (life > 80) return pack(255, 235 + f, 90 + f);
        if (life > 40) return pack(255, 95 + f, f >> 1);
        return pack(145 + f, 10 + f, 10);
    }
    if (type === TYPE.ELECTRIC) return f < 6 ? pack(240, 250, 255) : f < 14 ? pack(110, 200, 255) : pack(50 + 2 * f, 60 + 2 * f, 215 + f); // few white, most violet
    if (type === TYPE.NANOBOT && life < 0) return f & 8 ? pack(255, 255, 255) : pack(255, 150, 60); // about to explode
    const [r, g, b] = type === TYPE.ACID ? ACID[life > 8 ? 8 : life < 0 ? 0 : life] : COLOR[type];
    if (BURNS[type] !== 0) {
        const t = life <= 0 ? 0 : Math.min(1, life / (type === TYPE.OIL ? 90 : 300));
        return pack(r + 165 * t + f * 2, g + 55 * t + f, b - 15 * t);
    }
    const d = f - 12; // acid and nano bots shimmer while they move
    return pack(r + d, g + d, b + d);
}

// Colors that change all the time, and those that do while something burns or fades.
const ALWAYS_LIVE = new Uint8Array(32);
for (const t of [TYPE.FIRE, TYPE.LAVA, TYPE.MOLTEN_METAL, TYPE.ACID, TYPE.NANOBOT, TYPE.ELECTRIC]) ALWAYS_LIVE[t] = 1;
const LIVE = new Uint8Array(32);
for (const { id } of ELEMENTS) if (THINS[id] || BURNS[id] !== 0) LIVE[id] = 1;

// Both ways of drawing read these. As exports of their own they would make paint a fifth slower.
export const TABLES = {
    COLOR, PALETTE, ACID, ALWAYS_LIVE, LIVE, LEVELS,
    GLOWING, SHEDS, GLOW_LEVELS, SHIMMERS_FROM, GLOWS_FROM, GLOWS_FULLY, LAVA, LAVA_DARK, LAVA_BRIGHT, MOLTEN, MOLTEN_DARK, MOLTEN_BRIGHT,
    STAIN, STAINS, THINS, THINS_FROM, HEAT, HEAT_FROM, HEAT_STEP, HEAT_STEPS
};
