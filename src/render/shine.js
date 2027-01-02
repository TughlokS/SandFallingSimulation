// The soft light that hot things cast on the cells around them, for drawing without a
// graphics card. card-renderer.js does the same in its shaders, with the same numbers.
//
// It is worked out in blocks of 4x4 cells. Every block gets the average of what its cells
// shed, from the table SHEDS. That is then blurred sideways and up and down, and laid over
// the picture with soft steps between the blocks. Nothing here changes the world.

import { CHUNK } from '../sim/world.js';
import { TABLES } from './colors.js';

const { SHEDS, GLOW_LEVELS, GLOWS_FROM, GLOWS_FULLY } = TABLES;

export const BLOCK = 4; // cells
// Shares of a block that reach it and the next ones to each side. With the soft steps it ends
// within 24 cells, so the light of a chunk never gets further than the chunks beside it.
export const SPREAD = [32, 28, 19, 10, 4, 1];
export const SPREAD_SUM = SPREAD.reduce((sum, v, k) => sum + (k === 0 ? v : 2 * v), 0);
const FAR = SPREAD.length - 1;

export class Shine {
    constructor(world) {
        this.world = world;
        this.wide = Math.ceil(world.width / BLOCK);
        this.high = Math.ceil(world.height / BLOCK);
        const values = this.wide * this.high * 3;
        this.shed = new Uint8Array(values);
        this.half = new Uint8Array(values); // blurred sideways only
        this.light = new Uint8Array(values);
        this.hot = new Uint8Array(world.chunkCount); // chunks that shed light
        this.any = false;
    }

    // Take in the chunks that changed.
    gather(dirty) {
        const { hot, world: { warm, chunkCount } } = this;
        let any = 0, news = false;
        for (let c = 0; c < chunkCount; c++) {
            if (dirty[c] && (warm[c] || hot[c])) { hot[c] = this.gatherChunk(c); news = true; }
            any |= hot[c];
        }
        this.any = any !== 0;
        if (this.any && news) this.blur();
    }

    gatherChunk(c) {
        const { shed, wide, world: { cells, temp, width, height, chunksX } } = this;
        const x0 = c % chunksX * CHUNK, y0 = (c / chunksX | 0) * CHUNK, x1 = Math.min(width, x0 + CHUNK), y1 = Math.min(height, y0 + CHUNK);
        const perDegree = (GLOW_LEVELS - 1) / (GLOWS_FULLY - GLOWS_FROM);
        let any = 0;
        for (let by = y0; by < y1; by += BLOCK) for (let bx = x0; bx < x1; bx += BLOCK) {
            let redBlue = 0, green = 0; // sums of two colors in one number
            for (let y = by, bottom = Math.min(y1, by + BLOCK); y < bottom; y++) {
                for (let i = y * width + bx, end = y * width + Math.min(x1, bx + BLOCK); i < end; i++) {
                    const degrees = temp[i];
                    if (degrees <= GLOWS_FROM) continue;
                    const level = degrees >= GLOWS_FULLY ? GLOW_LEVELS - 1 : (degrees - GLOWS_FROM) * perDegree | 0;
                    const light = SHEDS[cells[i] * GLOW_LEVELS + level];
                    redBlue += light & 0xff00ff; green += light >> 8 & 255;
                }
            }
            const at = (by / BLOCK * wide + bx / BLOCK) * 3;
            shed[at] = (redBlue & 0xffff) >> 4; shed[at + 1] = green >> 4; shed[at + 2] = redBlue >> 20;
            any |= shed[at];
        }
        return any === 0 ? 0 : 1;
    }

    // Sideways and then up and down, in the rows of chunks that any light gets to.
    blur() {
        const { shed, half, light, hot, wide, high, world: { chunksX, chunksY } } = this, row = wide * 3, tall = CHUNK / BLOCK;
        const shines = cy => cy >= 0 && cy < chunksY && hot.subarray(cy * chunksX, (cy + 1) * chunksX).includes(1);
        const rows = Array.from({ length: chunksY }, (_, cy) => shines(cy));
        for (let cy = 0; cy < chunksY; cy++) {
            const from = cy * tall, to = Math.min(high, from + tall);
            if (!rows[cy]) half.fill(0, from * row, to * row);
            else for (let y = from; y < to; y++) for (let x = 0; x < wide; x++) spread(shed, half, (y * wide + x) * 3, 3, 3, x, wide);
        }
        for (let cy = 0; cy < chunksY; cy++) {
            const from = cy * tall, to = Math.min(high, from + tall);
            if (!rows[cy - 1] && !rows[cy] && !rows[cy + 1]) light.fill(0, from * row, to * row);
            else for (let y = from; y < to; y++) spread(half, light, y * row, row, row, y, high);
        }
    }

    // Lay the light over a picture, and mark the chunks that got some.
    lay(pixels, touched) {
        if (!this.any) return;
        const { hot, world: { chunksX, chunksY } } = this;
        for (let cy = 0; cy < chunksY; cy++) for (let cx = 0; cx < chunksX; cx++) {
            let near = 0;
            for (let y = Math.max(0, cy - 1); y <= cy + 1 && y < chunksY; y++) {
                for (let x = Math.max(0, cx - 1); x <= cx + 1 && x < chunksX; x++) near |= hot[y * chunksX + x];
            }
            if (near !== 0 && this.layChunk(pixels, cx * CHUNK, cy * CHUNK)) touched[cy * chunksX + cx] = 1;
        }
    }

    layChunk(pixels, x0, y0) {
        const { light, wide, high, world: { width, height } } = this;
        const x1 = Math.min(width, x0 + CHUNK), y1 = Math.min(height, y0 + CHUNK);
        let any = false;
        // Cells between the middles of the same four blocks, in groups of up to 4x4.
        for (let gy = y0 - BLOCK / 2; gy < y1; gy += BLOCK) {
            const by = gy < 0 ? -1 : gy / BLOCK | 0;
            const top = Math.max(0, by) * wide, low = Math.min(high - 1, by + 1) * wide;
            for (let gx = x0 - BLOCK / 2; gx < x1; gx += BLOCK) {
                const bx = gx < 0 ? -1 : gx / BLOCK | 0, left = Math.max(0, bx), right = Math.min(wide - 1, bx + 1);
                const a = (top + left) * 3, b = (top + right) * 3, c = (low + left) * 3, d = (low + right) * 3;
                if ((light[a] | light[b] | light[c] | light[d]) === 0) continue; // red is the strongest
                any = true;
                // Weights are in eighths, so whole numbers are enough: light is 64 times what it is.
                const from = Math.max(x0, gx), to = Math.min(x1, gx + BLOCK), u = (from - gx) * 2 + 1;
                for (let y = Math.max(y0, gy), bottom = Math.min(y1, gy + BLOCK); y < bottom; y++) {
                    const v = (y - gy) * 2 + 1, o = 8 - v;
                    const r0 = light[a] * o + light[c] * v, r1 = light[b] * o + light[d] * v - r0;
                    const g0 = light[a + 1] * o + light[c + 1] * v, g1 = light[b + 1] * o + light[d + 1] * v - g0;
                    const b0 = light[a + 2] * o + light[c + 2] * v, b1 = light[b + 2] * o + light[d + 2] * v - b0;
                    let r = r0 * 8 + r1 * u, g = g0 * 8 + g1 * u, bl = b0 * 8 + b1 * u;
                    for (let i = y * width + from, end = y * width + to; i < end; i++) {
                        const pixel = pixels[i], pr = pixel & 255, pg = pixel >> 8 & 255, pb = pixel >> 16 & 255;
                        // What is bright already gets less of it, so nothing burns out.
                        pixels[i] = 255 << 24 | pb + share(bl * (255 - pb) >> 6) << 16 | pg + share(g * (255 - pg) >> 6) << 8 | pr + share(r * (255 - pr) >> 6);
                        r += 2 * r1; g += 2 * g1; bl += 2 * b1;
                    }
                }
            }
        }
        return any;
    }
}

const share = v => v + 128 + (v >> 8) >> 8; // v / 255, rounded

// Blur `values` values from `start` on, each with those `next` further on and back. They are at
// place n of `count` along the way that is blurred.
const [S0, S1, S2, S3, S4, S5] = SPREAD;
function spread(from, to, start, next, values, n, count) {
    const end = start + values;
    if (n >= FAR && n < count - FAR) {
        const n2 = 2 * next, n3 = 3 * next, n4 = 4 * next, n5 = 5 * next;
        for (let k = start; k < end; k++) {
            to[k] = (from[k] * S0 + (from[k - next] + from[k + next]) * S1 + (from[k - n2] + from[k + n2]) * S2 +
                (from[k - n3] + from[k + n3]) * S3 + (from[k - n4] + from[k + n4]) * S4 + (from[k - n5] + from[k + n5]) * S5) / SPREAD_SUM;
        }
        return;
    }
    for (let k = start; k < end; k++) { // near the edge of the world
        let sum = from[k] * S0;
        for (let far = 1; far <= FAR; far++) {
            if (n >= far) sum += from[k - far * next] * SPREAD[far];
            if (n + far < count) sum += from[k + far * next] * SPREAD[far];
        }
        to[k] = sum / SPREAD_SUM;
    }
}
