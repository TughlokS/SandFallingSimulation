// Draws the world, one pixel per cell. The browser scales the canvas up. Only
// chunks that changed are drawn again. This is the way without a graphics card, see
// createRenderer in card-renderer.js.

import { TYPE, SHADES, CAP, POROUS } from '../elements.js';
import { CHUNK, CHUNK_BITS } from '../sim/world.js';
import { TABLES, liveColor, glow, stain, heatColor } from './colors.js';
import { HALO, drawStreaks, drawCharge, drawSparks } from './streaks.js';
import { Shine } from './shine.js';

const { PALETTE, ALWAYS_LIVE, LIVE, GLOWS_FROM } = TABLES;

const most = v => v > 255 ? 255 : v;

// Where drawStreaks and drawCharge put their light: straight into the pixels.
export class PixelLight {
    constructor(pixels, width, height) {
        this.pixels = pixels;
        this.width = width;
        this.height = height;
    }

    // Mix a color into a cell.
    mix(x, y, r, g, b, a) {
        const { pixels } = this, i = y * this.width + x, pixel = pixels[i];
        const pr = pixel & 255, pg = (pixel >> 8) & 255, pb = (pixel >> 16) & 255;
        pixels[i] = 255 << 24 | most(pb + (b - pb) * a) << 16 | most(pg + (g - pg) * a) << 8 | most(pr + (r - pr) * a);
    }

    // Add light to a cell.
    add(x, y, r, g, b) { this.addAt(y * this.width + x, r, g, b); }

    addAt(i, r, g, b) {
        const { pixels } = this, pixel = pixels[i];
        const pr = (pixel & 255) + r, pg = ((pixel >> 8) & 255) + g, pb = ((pixel >> 16) & 255) + b;
        pixels[i] = 255 << 24 | most(pb) << 16 | most(pg) << 8 | most(pr);
    }

    // The same, with a soft halo around it.
    glow(x, y, r, g, b) {
        const { width } = this, i = y * width + x, h = HALO;
        this.addAt(i, r, g, b);
        if (x > 0) this.addAt(i - 1, r * h, g * h, b * h);
        if (x < width - 1) this.addAt(i + 1, r * h, g * h, b * h);
        if (y > 0) this.addAt(i - width, r * h, g * h, b * h);
        if (y < this.height - 1) this.addAt(i + width, r * h, g * h, b * h);
    }
}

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
        this.light = new PixelLight(this.pixels, width, height);
        this.shine = new Shine(this.world);
        this.world.redraw.fill(1);
        this.streaked = new Uint8Array(this.world.chunkCount); // chunks with streaks or the light of hot things on top
        this.wasWarm = new Uint8Array(this.world.chunkCount);  // chunks that were warm at the last draw
        this.dirty = new Uint8Array(this.world.chunkCount);    // chunks to send to the canvas
    }

    draw() {
        const w = this.world, { redraw, warm, chunkCount } = w, { dirty, streaked, wasWarm, heatView } = this;
        // Chunks that had streaks on them are drawn again, to wipe the old ones off.
        for (let c = 0; c < chunkCount; c++) {
            dirty[c] = redraw[c] | streaked[c] | (heatView ? warm[c] | wasWarm[c] : 0); // once more when it has cooled
            wasWarm[c] = warm[c];
            redraw[c] = streaked[c] = 0;
        }
        this.eachStrip((x0, y0, x1, y1) => heatView ? this.paintHeat(x0, y0, x1, y1) : this.paint(x0, y0, x1, y1));
        if (!heatView) {
            this.shine.gather(dirty);
            this.shine.lay(this.pixels, streaked);
        }
        if (w.sparks.length > 0) drawSparks(w, this.light, streaked);
        if (w.flying.n > 0 || w.litCount > 0) {
            drawStreaks(w, this.light, streaked);
            drawCharge(w, this.light, streaked);
        }
        for (let c = 0; c < chunkCount; c++) dirty[c] |= streaked[c];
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
        const { cells, life, shade, temp, glows, width, chunksX } = this.world, { pixels } = this;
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
