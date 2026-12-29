// Draws the world, one pixel per cell. The browser scales the canvas up. Only
// chunks that changed are drawn again.

import { TYPE, ELEMENTS, SHADES, ROCK, LAVA_MAX_HEAT } from '../elements.js';
import { CHUNK } from '../sim/world.js';
import { drawStreaks } from './streaks.js';

const LIFT = 6;      // brightness added before the shade is taken away
const GRAIN = 0.7;   // default strength of the shade
const GLOW_HEAT = 200;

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
// Large hot areas are common, so lava and hot rock also read from tables, with
// 64 steps from cold to glowing.
const LEVELS = 64;
function heatTable(colorAt) {
    const table = new Int32Array(LEVELS * SHADES);
    for (let level = 0; level < LEVELS; level++) {
        for (let s = 0; s < SHADES; s++) table[level * SHADES + s] = pack(...colorAt(level / (LEVELS - 1), s * GRAIN));
    }
    return table;
}
const hotRock = ([r, g, b]) => heatTable((t, d) => {
    const lift = LIFT + 20 * t - d;
    return [r + (255 - r) * t + lift, g + (60 - g) * t + lift * 0.6, b + (20 - b) * t + lift * 0.4];
});
const HOT_ROCK = [];
for (const t of [TYPE.STONE, TYPE.GRAVEL, TYPE.GLASS]) HOT_ROCK[t] = hotRock(COLOR[t]);
const blend = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
// Weak acid looks more like water, and damp wood is darker.
const ACID = Array.from({ length: 9 }, (_, strength) => blend(COLOR[TYPE.WATER], COLOR[TYPE.ACID], Math.min(1, 0.3 + strength * 0.1)));
const DAMP = [];
for (const t of [TYPE.WOOD, TYPE.WOOD_OILED]) DAMP[t] = Array.from({ length: SHADES }, (_, s) => {
    const [r, g, b] = blend(COLOR[t], [30, 42, 60], 0.45);
    return pack(r - s * GRAIN, g - s * GRAIN, b - s * GRAIN);
});
const LAVA = heatTable((t, d) => [95 + 175 * t - d, 35 + 200 * t - d, 35 + 30 * t - d]);

// Steam thins out into the background as it ages.
const STEAM_FADE = 200; // life at which it starts to fade
const STEAM = heatTable((t, d) => COLOR[TYPE.STEAM].map((v, k) => COLOR[TYPE.EMPTY][k] + (v - d - COLOR[TYPE.EMPTY][k]) * (0.08 + 0.72 * t)));

let seed = 1;
const flicker = () => { // 0 to 31, new for every cell and frame
    seed = Math.imul(seed, 1664525) + 1013904223 | 0;
    return seed >>> 27;
};

function hotColor(type, life, shade) {
    if (life < 0 && DAMP[type]) return DAMP[type][shade];
    if (type === TYPE.STEAM) return STEAM[(life >= STEAM_FADE ? LEVELS - 1 : (life * (LEVELS - 1) / STEAM_FADE) | 0) * SHADES + shade];
    const f = flicker();
    if (ROCK[type]) {
        const level = life >= GLOW_HEAT ? LEVELS - 1 : (life * (LEVELS - 1) / GLOW_HEAT) | 0;
        const s = level > LEVELS / 2 ? (f * SHADES) >> 5 : shade; // very hot rock shimmers
        return HOT_ROCK[type][level * SHADES + s];
    }
    if (type === TYPE.LAVA) {
        const level = life >= LAVA_MAX_HEAT ? LEVELS - 1 : (life * (LEVELS - 1) / LAVA_MAX_HEAT) | 0;
        const s = shade - (f >> 1);
        return LAVA[level * SHADES + (s > 0 ? s : 0)];
    }
    if (type === TYPE.FIRE) {
        if (life > 80) return pack(255, 235 + f, 90 + f);
        if (life > 40) return pack(255, 95 + f, f >> 1);
        return pack(145 + f, 10 + f, 10);
    }
    if (type === TYPE.NANOBOT && life < 0) return f & 8 ? pack(255, 255, 255) : pack(255, 150, 60); // about to explode
    const [r, g, b] = type === TYPE.ACID ? ACID[life > 8 ? 8 : life < 0 ? 0 : life] : COLOR[type];
    if (type === TYPE.OIL || type === TYPE.WOOD_OILED) {
        const t = life <= 0 ? 0 : Math.min(1, life / (type === TYPE.OIL ? 90 : 300));
        return pack(r + 165 * t + f * 2, g + 55 * t + f, b - 15 * t);
    }
    const d = f - 12; // acid and nano bots shimmer while they move
    return pack(r + d, g + d, b + d);
}

const ALWAYS_HOT = new Uint8Array(32);
for (const t of [TYPE.FIRE, TYPE.LAVA, TYPE.ACID, TYPE.NANOBOT]) ALWAYS_HOT[t] = 1;
// These only when they are hot, burning, damp or fading.
const HOT_WHEN_ALIVE = new Uint8Array(32);
for (const t of [TYPE.STONE, TYPE.GRAVEL, TYPE.GLASS, TYPE.OIL, TYPE.WOOD, TYPE.WOOD_OILED, TYPE.STEAM]) HOT_WHEN_ALIVE[t] = 1;

export class Renderer {
    constructor(canvas, world) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d', { alpha: false });
        this.world = world;
        this.resize();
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
        const w = this.world, { redraw, chunkCount } = w, { dirty, streaked } = this;
        // Chunks that had streaks on them are drawn again, to wipe the old ones off.
        for (let c = 0; c < chunkCount; c++) {
            dirty[c] = redraw[c] | streaked[c];
            redraw[c] = streaked[c] = 0;
        }
        this.eachStrip((x0, y0, x1, y1) => this.paint(x0, y0, x1, y1));
        if (w.flying.n > 0) {
            drawStreaks(w, this.pixels, streaked);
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
        const { cells, life, shade, width } = this.world, pixels = this.pixels;
        const background = PALETTE[0];
        for (let y = y0; y < y1; y++) {
            for (let i = y * width + x0, end = y * width + x1; i < end; i++) {
                const type = cells[i];
                pixels[i] = type === TYPE.EMPTY ? background
                    : ALWAYS_HOT[type] || (HOT_WHEN_ALIVE[type] && life[i] !== 0 && (life[i] > 0 || type !== TYPE.OIL)) ? hotColor(type, life[i], shade[i])
                    : PALETTE[type * SHADES + shade[i]];
            }
        }
    }
}
