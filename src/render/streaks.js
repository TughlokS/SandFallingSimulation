// Colors and streaks for particles in the air. Each one is drawn as a line along
// the path of its last tick, so a fast jet becomes a solid beam.
//
// Hot and very fast things add light to what is behind them. Where many overlap,
// the middle turns white and the edge keeps its color.

import { TYPE, BY_ID, STATE, STATE_OF, LOSES } from '../elements.js';
import { CHUNK_BITS } from '../sim/world.js';
import { LIT, RESTS } from '../sim/electric.js';
import { X, Y, VX, VY, PX, PY, KIND, SHADE, LIFE, PATH, TEMP, POWER, FUSE, SLOT, DUST, BOLT, ARC, BURSTS, GROWS, FADES } from '../sim/flying.js';

const GLOW_FROM = 0.3;   // share of top speed at which a jet starts to glow
const DIAMOND = 13;      // cells between the bright spots in a rocket flame
const LASER_FROM = 0.42; // above this, fire is a clean beam without bright spots

const REDDENS = 300, YELLOWS = 1200; // degrees between which grains hot from friction change color

const light = new Float32Array(3);

// Mix a color into a pixel. Returns the new pixel.
function mix(pixel, r, g, b, a) {
    const pr = pixel & 255, pg = (pixel >> 8) & 255, pb = (pixel >> 16) & 255;
    return 255 << 24 | (pb + (b - pb) * a) << 16 | (pg + (g - pg) * a) << 8 | (pr + (r - pr) * a);
}
function add(pixel, r, g, b) {
    const pr = (pixel & 255) + r, pg = ((pixel >> 8) & 255) + g, pb = ((pixel >> 16) & 255) + b;
    return 255 << 24 | (pb > 255 ? 255 : pb) << 16 | (pg > 255 ? 255 : pg) << 8 | (pr > 255 ? 255 : pr);
}

export function drawStreaks(w, pixels, touched) {
    const { data: d, n } = w.flying, { width, height, chunksX } = w;
    for (let p = 0; p < n * SLOT; p += SLOT) {
        const kind = d[p + KIND];
        if (kind === BOLT) { drawBolt(w, pixels, touched, d, p); continue; }
        const type = kind & 31, dust = (kind & DUST) !== 0;
        const { shot, color } = BY_ID[type] ?? BY_ID[TYPE.STONE];
        const speed = Math.hypot(d[p + VX], d[p + VY]);
        const rate = shot && !dust ? Math.min(1, speed / shot.top) : 0;

        const x1 = d[p + X], y1 = d[p + Y], x0 = d[p + PX], y0 = d[p + PY];
        const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
        const hot = type === TYPE.FIRE || (type === TYPE.OIL && d[p + LIFE] > 0);
        const tone = 6 - d[p + SHADE] * 0.8;
        let r = color[0] + tone, g = color[1] + tone, b = color[2] + tone, glow = 0;

        if (type === TYPE.OIL) { r += 45; g += 36; b += 24; } // a sheen, or it would be lost on black
        if (hot && dust) { r = 255; g = 190; b = 90; }
        else if (hot) {
            // Orange flames, then a blue-white rocket flame, then a red-edged beam.
            const t = Math.min(1, rate / GLOW_FROM);
            r = 255; g = 90 + 90 * t; b = 20 + 110 * t;
            glow = rate > 0.08 ? 0.3 + 0.7 * t : 0;
            if (rate > LASER_FROM) { g = 70; b = 40; }
        } else if (type === TYPE.LAVA) { r = 255; g = 120; b = 20; glow = 0.35 + 0.4 * rate; }
        else if (type === TYPE.MOLTEN_METAL) { r = 255; g = 180; b = 80; glow = 0.45 + 0.4 * rate; }
        else if (rate > GLOW_FROM && (type === TYPE.WATER || type === TYPE.ACID || type === TYPE.STEAM || type === TYPE.NITROGEN)) {
            // Fast liquid and gas turn white with froth.
            const t = (rate - GLOW_FROM) / (1 - GLOW_FROM);
            r += (235 - r) * t * 0.35; g += (250 - g) * t * 0.35; b += (255 - b) * t * 0.35;
            glow = 0.3 * t;
        } else if (d[p + TEMP] > REDDENS && STATE_OF[type] === STATE.POWDER) {
            const t = Math.min(1, (d[p + TEMP] - REDDENS) / (YELLOWS - REDDENS));
            r += (255 - r) * t; g += (150 + 70 * t - g) * t; b += (40 + 60 * t - b) * t;
            if (t > 0.25) glow = 0.25 + 0.6 * t;
        }

        const path = d[p + PATH] - speed;
        for (let s = 1; s <= steps; s++) {
            const t = s / steps;
            const x = Math.floor(x0 + (x1 - x0) * t), y = Math.floor(y0 + (y1 - y0) * t);
            if (x < 0 || x >= width || y < 0 || y >= height) continue;
            const i = y * width + x;
            touched[(y >> CHUNK_BITS) * chunksX + (x >> CHUNK_BITS)] = 1;
            if (glow === 0) {
                // A grain with a short tail.
                const a = steps === 1 ? 1 : 0.12 + 0.88 * t * t;
                pixels[i] = mix(pixels[i], r, g, b, STATE_OF[type] === STATE.GAS ? a * 0.5 : dust ? a * 0.8 : a);
                continue;
            }
            let k = glow;
            if (hot && rate > 0.1 && rate <= LASER_FROM) {
                const wave = Math.cos((path + speed * t) * Math.PI / DIAMOND);
                k *= 0.45 + 0.9 * wave ** 8;
            }
            light[0] = r * k * 0.55; light[1] = g * k * 0.55; light[2] = b * k * 0.55;
            pixels[i] = add(pixels[i], light[0], light[1], light[2]);
            // A soft halo around it.
            const h = 0.22;
            if (x > 0) pixels[i - 1] = add(pixels[i - 1], light[0] * h, light[1] * h, light[2] * h);
            if (x < width - 1) pixels[i + 1] = add(pixels[i + 1], light[0] * h, light[1] * h, light[2] * h);
            if (y > 0) pixels[i - width] = add(pixels[i - width], light[0] * h, light[1] * h, light[2] * h);
            if (y < height - 1) pixels[i + width] = add(pixels[i + width], light[0] * h, light[1] * h, light[2] * h);
            // The halo may reach into the next chunk.
            const ex = x & 31, ey = y & 31, c = (y >> CHUNK_BITS) * chunksX + (x >> CHUNK_BITS);
            if (ex === 0 && x > 0) touched[c - 1] = 1; else if (ex === 31 && x < width - 1) touched[c + 1] = 1;
            if (ey === 0 && y > 0) touched[c - chunksX] = 1; else if (ey === 31 && y < height - 1) touched[c + chunksX] = 1;
        }
    }
}

// --- Lightning ---

// Light it adds at each distance from its middle: white, then sky blue, then violet.
const ARC_LIGHT = [[190, 225, 255], [48, 84, 175], [20, 30, 98], [9, 9, 48]];
const BEAM_LIGHT = [[255, 255, 255], [175, 230, 255], [70, 135, 255], [40, 74, 210], [25, 36, 145], [14, 16, 86], [6, 6, 40]];
const BURST = 8; // cells around the end of a beam
const FAINT = 4; // light that nobody would see

// A bolt grows out from where it starts, dim at first. Once it is there, light runs back along
// it, and then it fades. Many of them are at different points of this, so together they
// don't flash.
const GROWING = 0.4, BACK = 2; // brightness, and ticks for the light to run back
function brightness(when, left) {
    if (left > GROWS * (1 - when) + FADES) return 0; // not there yet
    const since = FADES - left - BACK * (1 - when);
    return since < 0 ? GROWING : 1 - 0.8 * since / FADES;
}

function drawBolt(w, pixels, touched, d, p) {
    const { width, height, chunksX } = w, look = d[p + SHADE], profile = look === ARC ? ARC_LIGHT : BEAM_LIGHT;
    const x0 = d[p + PX], y0 = d[p + PY], x1 = d[p + X], y1 = d[p + Y], dx = x1 - x0, dy = y1 - y0;
    const lengthwise = Math.abs(dx) >= Math.abs(dy), steps = Math.max(1, Math.ceil(lengthwise ? Math.abs(dx) : Math.abs(dy)));
    const power = d[p + POWER] * (look === ARC ? brightness(d[p + LIFE], d[p + FUSE]) : 1);
    if (power === 0) return;
    let wide = profile.length - 1;
    while (wide > 0 && profile[wide][2] * power * power < FAINT) wide--;
    const shine = (x, y, light, k) => {
        if (x < 0 || x >= width || y < 0 || y >= height) return;
        const i = y * width + x;
        pixels[i] = add(pixels[i], light[0] * k, light[1] * k, light[2] * k);
        touched[(y >> CHUNK_BITS) * chunksX + (x >> CHUNK_BITS)] = 1;
    };
    for (let s = 0; s < steps; s++) {
        const x = Math.floor(x0 + dx * s / steps), y = Math.floor(y0 + dy * s / steps);
        // Light races along the beam in waves of two lengths. Its middle stays the same.
        const wave = look === ARC ? 1 : 0.75 + 0.2 * Math.sin(s * 0.31 - w.steps * 0.9) + 0.15 * Math.sin(s * 0.083 - w.steps * 0.37);
        shine(x, y, profile[0], power);
        for (let k = 1; k <= wide; k++) {
            const light = profile[k], much = power * power * wave; // a weak one is thin
            if (lengthwise) { shine(x, y - k, light, much); shine(x, y + k, light, much); }
            else { shine(x - k, y, light, much); shine(x + k, y, light, much); }
        }
    }
    if (look !== BURSTS) return;
    const cx = Math.floor(x1), cy = Math.floor(y1);
    for (let y = -BURST; y <= BURST; y++) for (let x = -BURST; x <= BURST; x++) {
        const t = 1 - Math.hypot(x, y) / BURST;
        if (t > 0) shine(cx + x, cy + y, BEAM_LIGHT[1], power * t * t);
    }
}

// What a charge looks like in a cell: bright veins on a dim blue glow. One tile, repeated.
const TILE = 128;
const VEINS = Float32Array.from({ length: TILE * TILE }, (_, i) => {
    const u = (i % TILE) * 2 * Math.PI / TILE, v = Math.floor(i / TILE) * 2 * Math.PI / TILE;
    const ridge = (a, b, bend, from) => {
        const jagged = 0.45 * Math.asin(Math.sin(9 * v + 4 * u + from)) + 0.3 * Math.asin(Math.sin(14 * u - 11 * v + from));
        return Math.max(0, 1 - 7 * Math.abs(Math.sin((a * u + b * v + bend * Math.sin(2 * v - u + from) + jagged) / 2)));
    };
    return Math.max(ridge(4, 2, 1.5, 0), 0.75 * ridge(-2, 4, 1.2, 2));
});

// Cells with a charge light up and fade.
export function drawCharge(w, pixels, touched) {
    const { cells, charge, lit, litCount, width, chunksX } = w;
    for (let k = 0; k < litCount; k++) {
        const i = lit[k], t = (charge[i] - RESTS) / LIT, x = i % width, y = (i / width) | 0;
        if (t <= 0) continue;
        touched[(y >> CHUNK_BITS) * chunksX + (x >> CHUNK_BITS)] = 1;
        if (LOSES[cells[i]] === 0) continue; // it has moved on
        // The veins last longer than the glow, and lie somewhere else in the next charge.
        const next = ((w.steps + charge[i]) >> 6) * 37, vein = VEINS[((y + next) % TILE) * TILE + (x + next * 3) % TILE], glow = t * t;
        pixels[i] = add(pixels[i], 35 * glow + 190 * vein * t, 65 * glow + 200 * vein * t, 70 * t + 90 * glow + 150 * vein * t);
    }
}
