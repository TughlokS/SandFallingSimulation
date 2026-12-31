// Draws the world, one pixel per cell. The browser scales the canvas up. Only
// chunks that changed are drawn again.

import {
    TYPE, ELEMENTS, SHADES, CAP, BURNS, LOW, HIGH, OILY, IN_WATER, IN_OIL, POROUS, DRY_AS, HOLDS
} from '../elements.js';
import { CHUNK, CHUNK_BITS } from '../sim/world.js';
import { drawStreaks, drawCharge } from './streaks.js';

const LIFT = 6;      // brightness added before the shade is taken away
const GRAIN = 0.7;   // default strength of the shade
const GLOWS_FROM = 450, GLOWS_FULLY = 1000; // degrees
const LAVA_DARK = 740, LAVA_BRIGHT = 1250;  // stored temperatures, so lava darkens while it sets
const MOLTEN_DARK = 1000, MOLTEN_BRIGHT = 1650;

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
const levelOf = (degrees, dark, bright) => degrees >= bright ? LEVELS - 1 : degrees <= dark ? 0 : ((degrees - dark) * (LEVELS - 1) / (bright - dark)) | 0;
const GLOWING = COLOR.map(([r, g, b]) => heatTable((t, d) => {
    const lift = LIFT + 20 * t - d;
    return [r + (255 - r) * t + lift, g + (60 - g) * t + lift * 0.6, b + (20 - b) * t + lift * 0.4];
}));
const blend = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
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
function stain(type, life, shade) {
    const oily = life < -OILY, at = oily ? type | IN_OIL : type | IN_WATER;
    return STAIN[(at * STAINS + (((oily ? -life - OILY : -life) * (STAINS - 1) / HOLDS[at]) | 0)) * SHADES + shade];
}
const LAVA = heatTable((t, d) => [95 + 175 * t - d, 35 + 200 * t - d, 35 + 30 * t - d]);
const MOLTEN = heatTable((t, d) => [220 + 60 * t - d, 110 + 135 * t - d, 40 + 130 * t - d]);

// Steam and nitrogen thin out into the background as they age.
const THINS_FROM = 200; // life
const thinning = (color, least, most) => heatTable((t, d) => blend(COLOR[TYPE.EMPTY], color.map(v => v - d), least + (most - least) * t));
const THINS = COLOR.map(() => null);
THINS[TYPE.STEAM] = thinning(COLOR[TYPE.STEAM], 0.08, 0.8);
THINS[TYPE.NITROGEN] = thinning(COLOR[TYPE.NITROGEN], 0.1, 0.7);

// The heat view, like a thermal camera: blue is cold, room temperature is dark, and hot
// goes from red to white. Materials keep a hint of how bright they are, or a cold scene
// would be one dark patch.
const HEAT_STOPS = [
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
function heatColor(type, stored) {
    const degrees = stored < LOW[type] ? LOW[type] : stored > HIGH[type] ? HIGH[type] : stored;
    const k = (degrees - HEAT_FROM) / HEAT_STEP | 0;
    return HEAT[type * HEAT_STEPS + (k < 0 ? 0 : k >= HEAT_STEPS ? HEAT_STEPS - 1 : k)];
}

let seed = 1;
const flicker = () => { // 0 to 31, new for every cell and frame
    seed = Math.imul(seed, 1664525) + 1013904223 | 0;
    return seed >>> 27;
};

function glow(type, degrees, shade) {
    const level = levelOf(degrees, GLOWS_FROM, GLOWS_FULLY);
    const s = level > LEVELS / 2 ? (flicker() * SHADES) >> 5 : shade; // very hot things shimmer
    return GLOWING[type][level * SHADES + s];
}

function liveColor(type, life, shade, degrees) {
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

export class Renderer {
    constructor(canvas, world) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d', { alpha: false });
        this.world = world;
        this.heatView = false;
        this.resize();
    }

    showHeat(on) {
        this.heatView = on;
        this.world.redraw.fill(1);
    }

    resize() {
        const { width, height } = this.world;
        this.canvas.width = width;
        this.canvas.height = height;
        this.image = this.ctx.createImageData(width, height);
        this.pixels = new Int32Array(this.image.data.buffer);
        this.world.redraw.fill(1);
        this.streaked = new Uint8Array(this.world.chunkCount); // chunks with streaks on top
        this.dirty = new Uint8Array(this.world.chunkCount);    // chunks to send to the canvas
    }

    draw() {
        const w = this.world, { redraw, warm, chunkCount } = w, { dirty, streaked, heatView } = this;
        // Chunks that had streaks on them are drawn again, to wipe the old ones off.
        for (let c = 0; c < chunkCount; c++) {
            dirty[c] = redraw[c] | streaked[c] | (heatView ? warm[c] : 0);
            redraw[c] = streaked[c] = 0;
        }
        this.eachStrip((x0, y0, x1, y1) => heatView ? this.paintHeat(x0, y0, x1, y1) : this.paint(x0, y0, x1, y1));
        if (w.flying.n > 0 || w.litCount > 0) {
            drawStreaks(w, this.pixels, streaked);
            drawCharge(w, this.pixels, streaked);
            for (let c = 0; c < chunkCount; c++) dirty[c] |= streaked[c];
        }
        this.eachStrip((x0, y0, x1, y1) => this.ctx.putImageData(this.image, 0, 0, x0, y0, x1 - x0, y1 - y0));
    }

    // Join neighboring dirty chunks into strips, so there are fewer canvas calls.
    eachStrip(work) {
        const { width, height, chunksX, chunksY } = this.world, { dirty } = this;
        for (let cy = 0; cy < chunksY; cy++) {
            for (let cx = 0; cx < chunksX; cx++) {
                if (!dirty[cy * chunksX + cx]) continue;
                const first = cx;
                while (cx < chunksX && dirty[cy * chunksX + cx]) cx++;
                work(first * CHUNK, cy * CHUNK, Math.min(width, cx * CHUNK), Math.min(height, (cy + 1) * CHUNK));
            }
        }
    }

    paint(x0, y0, x1, y1) {
        const { cells, life, shade, temp, glows, width, chunksX } = this.world, pixels = this.pixels;
        const background = PALETTE[0];
        for (let y = y0; y < y1; y++) {
            const row = y * width, chunks = (y >> CHUNK_BITS) * chunksX;
            for (let i = row + x0, end = row + x1; i < end; i++) {
                const type = cells[i];
                if (type === TYPE.EMPTY) pixels[i] = background;
                else if (ALWAYS_LIVE[type] || (LIVE[type] && life[i] > 0)) pixels[i] = liveColor(type, life[i], shade[i], temp[i]);
                else if (temp[i] > GLOWS_FROM && CAP[type] !== 0) {
                    pixels[i] = glow(type, temp[i], shade[i]);
                    glows[chunks + ((i - row) >> CHUNK_BITS)] = 1; // it has to be drawn again when it has cooled
                } else pixels[i] = life[i] < 0 && POROUS[type] ? stain(type, life[i], shade[i]) : PALETTE[type * SHADES + shade[i]];
            }
        }
    }

    paintHeat(x0, y0, x1, y1) {
        const { cells, temp, width } = this.world, pixels = this.pixels;
        const background = PALETTE[0];
        for (let y = y0; y < y1; y++) {
            for (let i = y * width + x0, end = y * width + x1; i < end; i++) {
                const type = cells[i];
                pixels[i] = type === TYPE.EMPTY ? background : heatColor(type, temp[i]);
            }
        }
    }
}
