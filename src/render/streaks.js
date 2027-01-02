// Colors and streaks for particles in the air. Each one is drawn as a line along
// the path of its last tick, so a fast jet becomes a solid beam.
//
// Hot and very fast things add light to what is behind them. Where many overlap,
// the middle turns white and the edge keeps its color.

import { TYPE, BY_ID, STATE, STATE_OF, LOSES } from '../elements.js';
import { CHUNK_BITS } from '../sim/world.js';
import { LIT, RESTS } from '../sim/electric.js';
import { SPENT, X, Y, VX, VY, PX, PY, KIND, SHADE, LIFE, PATH, TEMP, POWER, FUSE, SLOT, DUST, BOLT, ARC, BURSTS, GROWS, FADES, SHINES, LANDED, LAMP } from '../sim/flying.js';
import { AFTERGLOW, LAMP_LASTS } from '../sim/light.js';

const GLOW_FROM = 0.3;   // share of top speed at which a jet starts to glow
const DIAMOND = 13;      // cells between the bright spots in a rocket flame
const LASER_FROM = 0.42; // above this, fire is a clean beam without bright spots

const REDDENS = 300, YELLOWS = 1200; // degrees between which grains hot from friction change color

export const HALO = 0.22; // share of its light that a glowing cell gives to those beside it

const light = new Float32Array(3);

// out takes the light, one cell at a time: mix, add and glow, see PixelLight in renderer.js
// and CardLight in card-renderer.js. touched marks the chunks it falls on.
export function drawStreaks(w, out, touched) {
    const { data: d, n } = w.flying, { width, height, chunksX } = w;
    for (let p = 0; p < n * SLOT; p += SLOT) {
        const kind = d[p + KIND];
        if (kind === BOLT) { drawBolt(w, out, touched, d, p); continue; }
        if ((kind & ~SPENT) === TYPE.LIGHT) { drawLight(w, out, touched, d, p); continue; }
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
            if (glow === 0) {
                touched[(y >> CHUNK_BITS) * chunksX + (x >> CHUNK_BITS)] = 1;
                // A grain with a short tail.
                const a = steps === 1 ? 1 : 0.12 + 0.88 * t * t;
                out.mix(x, y, r, g, b, STATE_OF[type] === STATE.GAS ? a * 0.5 : dust ? a * 0.8 : a);
                continue;
            }
            let k = glow;
            if (hot && rate > 0.1 && rate <= LASER_FROM) {
                const wave = Math.cos((path + speed * t) * Math.PI / DIAMOND);
                k *= 0.45 + 0.9 * wave ** 8;
            }
            light[0] = r * k * 0.55; light[1] = g * k * 0.55; light[2] = b * k * 0.55;
            out.glow(x, y, light[0], light[1], light[2]);
            touchAround(touched, x, y, width, height, chunksX);
        }
    }
}

// Marks the chunk of a cell that glows, and the next one where the halo reaches into it.
function touchAround(touched, x, y, width, height, chunksX) {
    const ex = x & 31, ey = y & 31, c = (y >> CHUNK_BITS) * chunksX + (x >> CHUNK_BITS);
    touched[c] = 1;
    if (ex === 0 && x > 0) touched[c - 1] = 1; else if (ex === 31 && x < width - 1) touched[c + 1] = 1;
    if (ey === 0 && y > 0) touched[c - chunksX] = 1; else if (ey === 31 && y < height - 1) touched[c + chunksX] = 1;
}

// --- Light ---

// Soft beams instead of lines. Its color goes from a lamp's to daylight to a warm white with the
// heat, and it has no branches, so that nobody takes it for lightning.
const LAMPLIGHT = [255, 212, 138], DAY = [255, 244, 220], SUN = [255, 230, 184], HEART = [255, 244, 220];
const WHITENS = [300, 1500], FILLS = [3000, 20000]; // degrees
const BODY = 0.42;       // how bright one ray of a jet is at full strength. Where they overlap they add up to white
const NARROW = 0.8, THIN = 1.7, EDGE = 1.6; // when there are many, cells from the middle of a ray to where it ends, and how many more at the full heat
const SOFT = 1.9;        // how many gaps to the next ray that is, so the edge of the whole beam is soft
const DIMS_BY = 9;       // cells between two rays at which the beam is half as bright
const WIDEST = 11, MANY = 250; // the most cells of that, for so many particles in the air. With more, rays get thinner, as each costs time
const RAY = 0.4, AROUND = 0.14; // brightness of a ray from the brush, and of what is beside it
const TAIL = 90, SHORT = 20; // cells it is long, and at least when there are many
const SPOT = 9, SMALL_SPOT = 7, LIT_UP = 0.2; // cells around where a jet or a ray of the brush lands, and how bright that is
const GLINT = 4;         // the same for where it bounces off
const LAMP_BRIGHT = 0.95, LAMP_WIDE = 20;
const toward = (v, [from, to]) => Math.max(0, Math.min(1, (v - from) / (to - from)));

function drawLight(w, out, touched, d, p) {
    const x1 = d[p + X], y1 = d[p + Y], doing = Math.floor(d[p + SHADE]), gap = d[p + SHADE] - doing;
    const white = toward(d[p + TEMP], WHITENS), full = toward(d[p + TEMP], FILLS);
    const tint = c => { const day = LAMPLIGHT[c] + (DAY[c] - LAMPLIGHT[c]) * white; return day + (SUN[c] - day) * full; };
    const r = tint(0), g = tint(1), b = tint(2);
    if (doing === LAMP) {
        const left = d[p + FUSE] / LAMP_LASTS, k = LAMP_BRIGHT * left * left;
        return drawSpot(w, out, touched, x1, y1, LAMP_WIDE + d[p + LIFE] * 0.55, r * k, g * k, b * k);
    }
    const speed = Math.hypot(d[p + VX], d[p + VY]), path = d[p + PATH];
    if (gap === 0) { // from the brush
        const k = (0.2 + 0.8 * d[p + POWER]) * (doing === SHINES ? 1 : (d[p + FUSE] / AFTERGLOW) ** 2), tail = Math.max(SHORT, TAIL * Math.min(1, MANY / w.flying.lights)), long = Math.min(path, tail);
        if (long > 0) drawRay(w, out, touched, x1 - d[p + VX] * long / speed, y1 - d[p + VY] * long / speed, x1, y1, k, long / tail, r, g, b);
        if (doing === LANDED) drawSpot(w, out, touched, x1, y1, SMALL_SPOT, r * k * 0.4, g * k * 0.4, b * k * 0.4);
        return;
    }
    const x0 = d[p + PX], y0 = d[p + PY], k = 0.1 + 0.9 * d[p + POWER];
    const before = 0.1 + 0.9 * Math.min(1, d[p + POWER] / (1 - d[p + FUSE] % 1)); // a tick ago
    drawBeam(w, out, touched, x0, y0, x1, y1, path, gap, full, before * BODY, k * BODY, r, g, b);
    if (doing === LANDED) drawSpot(w, out, touched, x1, y1, SPOT * (1 + full), r * k * LIT_UP, g * k * LIT_UP, b * k * LIT_UP);
    else if (doing === SHINES && path > 0 && Math.hypot(x1 - x0, y1 - y0) < speed * 0.99) drawSpot(w, out, touched, x1, y1, GLINT, r * k * LIT_UP, g * k * LIT_UP, b * k * LIT_UP);
}

// One ray of a jet. It gets wider on its way as the gap to the next one grows, and reaches
// over its neighbors. So together they are one even beam with a soft edge.
function drawBeam(w, out, touched, x0, y0, x1, y1, path, gap, full, k0, k1, r, g, b) {
    const { width, height, chunksX, flying } = w, dx = x1 - x0, dy = y1 - y0, flat = Math.abs(dx) >= Math.abs(dy);
    const from = flat ? x0 : y0, to = flat ? x1 : y1, length = Math.hypot(dx, dy), long = Math.abs(to - from);
    if (long === 0) return;
    const slant = length / long, crowd = Math.min(1, MANY / flying.lights), least = Math.max(NARROW, (THIN + EDGE * full) * Math.min(1, crowd * 2)) * slant, most = Math.max(least, WIDEST * crowd * crowd);
    const low = Math.min(from, to), high = Math.max(from, to), end = flat ? width : height;
    for (let a = Math.floor(low); a <= high && a < end; a++) { // every column, or row, that it crosses
        const covers = Math.min(a + 1, high) - Math.max(a, low); // it shares the first and the last one with other pieces
        const t = Math.max(0, Math.min(1, (a + 0.5 - from) / (to - from))), middle = flat ? y0 + dy * t : x0 + dx * t;
        const apart = gap * (path - length * (1 - t)), half = Math.min(most, Math.max(least, SOFT * apart * slant)), k = covers * (k0 + (k1 - k0) * t) / (1 + apart / DIMS_BY);
        const first = Math.max(0, Math.ceil(middle - half - 0.5)), last = Math.min((flat ? height : width) - 1, Math.floor(middle + half - 0.5));
        if (first > last) continue;
        const mark = c => { touched[((flat ? c : a) >> CHUNK_BITS) * chunksX + ((flat ? a : c) >> CHUNK_BITS)] = 1; };
        mark(first);
        mark(last); // less than a chunk further
        for (let c = first; c <= last; c++) {
            const share = (1 - Math.abs(c + 0.5 - middle) / half) * k;
            if (flat) out.add(a, c, r * share, g * share, b * share); else out.add(c, a, r * share, g * share, b * share);
        }
    }
}

// A ray from the brush: a bright head, and a tail that gets dimmer. part is how much of the tail there is yet.
function drawRay(w, out, touched, x0, y0, x1, y1, k, part, r, g, b) {
    const { width, height, chunksX } = w, dx = x1 - x0, dy = y1 - y0, flat = Math.abs(dx) >= Math.abs(dy), steps = Math.max(1, Math.ceil(flat ? Math.abs(dx) : Math.abs(dy)));
    for (let s = 1; s <= steps; s++) {
        const t = s / steps, x = Math.floor(x0 + dx * t), y = Math.floor(y0 + dy * t), a = k * (1 - part * (1 - t));
        for (let side = -1; side <= 1; side++) {
            const px = flat ? x : x + side, py = flat ? y + side : y;
            if (px < 0 || px >= width || py < 0 || py >= height) continue;
            const around = a * AROUND, heart = side === 0 ? a * RAY : 0;
            out.add(px, py, r * around + HEART[0] * heart, g * around + HEART[1] * heart, b * around + HEART[2] * heart);
            touched[(py >> CHUNK_BITS) * chunksX + (px >> CHUNK_BITS)] = 1;
        }
    }
}

// A round, soft glow.
function drawSpot(w, out, touched, cx, cy, wide, r, g, b) {
    const { width, height, chunksX } = w, brightest = Math.max(r, g, b);
    for (let y = Math.max(0, Math.floor(cy - wide)); y <= Math.min(height - 1, cy + wide); y++) for (let x = Math.max(0, Math.floor(cx - wide)); x <= Math.min(width - 1, cx + wide); x++) {
        const near = 1 - Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / wide, share = near * near;
        if (near <= 0 || share * brightest < 1) continue;
        out.add(x, y, r * share, g * share, b * share);
        touched[(y >> CHUNK_BITS) * chunksX + (x >> CHUNK_BITS)] = 1;
    }
}

// --- Lightning ---

// Light it adds at each distance from its middle: white, then sky blue, then violet.
const ARC_LIGHT = [[190, 225, 255], [48, 84, 175], [20, 30, 98], [9, 9, 48]];
const BEAM_LIGHT = [[255, 255, 255], [175, 230, 255], [70, 135, 255], [40, 74, 210], [25, 36, 145], [14, 16, 86], [6, 6, 40]];
const WEAK = [130, 185, 255]; // the middle of a beam that only starts to join, which turns white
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

function drawBolt(w, out, touched, d, p) {
    const { width, height, chunksX } = w, look = d[p + SHADE], profile = look === ARC ? ARC_LIGHT : BEAM_LIGHT;
    const x0 = d[p + PX], y0 = d[p + PY], x1 = d[p + X], y1 = d[p + Y], dx = x1 - x0, dy = y1 - y0;
    const lengthwise = Math.abs(dx) >= Math.abs(dy), steps = Math.max(1, Math.ceil(lengthwise ? Math.abs(dx) : Math.abs(dy)));
    const power = d[p + POWER] * (look === ARC ? brightness(d[p + LIFE], d[p + FUSE]) : 1);
    if (power === 0) return;
    let wide = profile.length - 1;
    while (wide > 0 && profile[wide][2] * power * power < FAINT) wide--;
    const middle = look === ARC ? profile[0] : WEAK.map(c => c + (255 - c) * power);
    const along = d[p + PATH];
    const shine = (x, y, light, k) => {
        if (x < 0 || x >= width || y < 0 || y >= height) return;
        out.add(x, y, light[0] * k, light[1] * k, light[2] * k);
        touched[(y >> CHUNK_BITS) * chunksX + (x >> CHUNK_BITS)] = 1;
    };
    for (let s = 0; s < steps; s++) {
        const x = Math.floor(x0 + dx * s / steps), y = Math.floor(y0 + dy * s / steps);
        // Light races along the beam in waves of two lengths. Its middle stays the same.
        const wave = look === ARC ? 1 : 0.75 + 0.2 * Math.sin((along + s) * 0.31 - w.steps * 0.9) + 0.15 * Math.sin((along + s) * 0.083 - w.steps * 0.37);
        shine(x, y, middle, power);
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
export function drawCharge(w, out, touched) {
    const { cells, charge, lit, litCount, width, chunksX } = w;
    for (let k = 0; k < litCount; k++) {
        const i = lit[k], t = (charge[i] - RESTS) / LIT, x = i % width, y = (i / width) | 0;
        if (t <= 0) continue;
        touched[(y >> CHUNK_BITS) * chunksX + (x >> CHUNK_BITS)] = 1;
        if (LOSES[cells[i]] === 0) continue; // it has moved on
        // The veins last longer than the glow, and lie somewhere else in the next charge.
        const next = ((w.steps + charge[i]) >> 6) * 37, vein = VEINS[((y + next) % TILE) * TILE + (x + next * 3) % TILE], glow = t * t;
        out.add(x, y, 35 * glow + 190 * vein * t, 65 * glow + 200 * vein * t, 70 * t + 90 * glow + 150 * vein * t);
    }
}

// Lightning that waits while the game is paused, see sparks.js: four cells with a soft glow. It
// stands still and doesn't blink.
const SPARK = [[1, -1, 169, 192, 255], [0, 0, 246, 248, 255], [1, 1, 246, 248, 255], [0, 2, 169, 192, 255]], SPARK_GLOWS = 5; // cells
export function drawSparks(w, out, touched) {
    const { width, height, chunksX } = w;
    const isIn = (x, y) => x >= 0 && x < width && y >= 0 && y < height;
    for (const spark of w.sparks) {
        const x = spark.x - w.left, y = height - spark.up;
        for (let dy = -SPARK_GLOWS; dy <= SPARK_GLOWS + 1; dy++) for (let dx = -SPARK_GLOWS; dx <= SPARK_GLOWS + 1; dx++) {
            const k = 1 - Math.hypot(dx - 0.5, dy - 0.5) / SPARK_GLOWS;
            if (k <= 0 || !isIn(x + dx, y + dy)) continue;
            touched[((y + dy) >> CHUNK_BITS) * chunksX + ((x + dx) >> CHUNK_BITS)] = 1;
            out.add(x + dx, y + dy, 34 * k, 50 * k, 150 * k);
        }
        for (const [dx, dy, r, g, b] of SPARK) if (isIn(x + dx, y + dy)) out.mix(x + dx, y + dy, r, g, b, 1);
    }
}
