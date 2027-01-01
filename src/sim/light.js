// Light. It is never in the grid: every particle of it flies in World.flying, straight and
// always equally fast, until it leaves the screen, is used up or has shone for two seconds.
//
// What it meets decides what happens. Clear things (`clear` in elements.js) let it through and
// take a share of it in every cell. Metal (`mirror`) sends it back. Everything else soaks it
// up. What is taken becomes heat, and heat does the rest, see thermal.js.
//
// It only runs where things in the air move, outside of the big loops of a step, so one core
// does all of it. Passing by wakes no chunk, only heat does.

import { TYPE, BY_ID, LIFE_MIN, OPEN, CAP, GONE_AT, AMBIENT, MAX_TEMP, HIGH, DIMS, SCATTERS, MIRRORS, MIRRORS_HOT } from '../elements.js';
import { X, Y, VX, VY, PX, PY, POWER, KIND, SHADE, LIFE, FUSE, PATH, TEMP, SLOT, SPENT, LANDED, LEFT, LAMP } from './flying.js';
import { settle } from './thermal.js';
import { vaporize, isFalling } from './impact.js';
import { embers } from './blast.js';

const { shot } = BY_ID[TYPE.LIGHT];
const BRUSH_SPEED = 12;  // cells per tick. From the jet it is as fast as anything gets
const LASTS = 240;       // ticks. The fullest jet makes 6 a tick, so MOST is enough for all it can have in the air
const MOST = 1500;       // at once. World.flying has room for 6,000, and lightning needs more than half of it
export const AFTERGLOW = 16, LAMP_LASTS = 60; // ticks that a ray from the brush is still seen where it ended, and that the brush glows after it let go
const FAINT = 0.03;      // share of its strength at which it is gone
const SPOTS = 8;         // what is clear takes its heat in one of so many cells, and then so many times as much
const LIGHTS_FROM = 500; // degrees from which it lights fuel like a flame does
const MOST_OF_GAP = 0.8; // one hit gets a cell no closer than this to the heat of the light
const SPARKS = 0.15;     // chance of glowing bits where it cuts
const GLOWS = 500;       // degrees from which a mirror gets worse
const TOO_STRONG = [MAX_TEMP, 27500]; // degrees of light between which metal reflects less and less, down to nothing. The jet has the second at 99.5%
const CHARGES = 8;       // cells around a nano bot that weak light recharges too, by one hit of so many

export const isClear = type => OPEN[type] !== 0 || DIMS[type] !== 0;

function add(w, x, y, vx, vy, joules, degrees, gap = 0) {
    const f = w.flying;
    if (f.lights >= MOST) return -1;
    const p = f.add(x, y, vx, vy, TYPE.LIGHT, gap, joules, LASTS, degrees);
    if (p >= 0) f.lights++;
    return p;
}

// The jet, for one tick. Its rays keep their places beside each other and only sway a little.
// With a random place for each, the beam would flicker.
const SWAYS = 2 * Math.PI / 180; // for each tick, so once in one and a half seconds
export function shootLight(w, x, y, dx, dy, flow, width, spread, joules, degrees) {
    const late = w.flying.shots++ === 1, gap = Math.max(0.0001, Math.min(0.99, 2 * spread / Math.round(flow))); // 0 is for loose light
    const many = Math.round(flow), sway = Math.sin(w.steps * SWAYS) / 2;
    for (let k = 0; k < many; k++) {
        const place = (2 * (k + sway) + 1) / many - 1; // from -1 to 1
        const turn = place * spread, cos = Math.cos(turn) * shot.top, sin = Math.sin(turn) * shot.top, side = place * (width - 1) / 2;
        const px = Math.max(0, Math.min(w.width - 0.01, x - dy * side)), py = Math.max(0, Math.min(w.height - 0.01, y + dx * side));
        const p = add(w, px, py, dx * cos - dy * sin, dx * sin + dy * cos, joules, degrees, gap);
        if (p < 0) return;
        // When two ticks go at once, the jet shoots twice before them. What belongs to the second
        // one waits for a tick, or both would fly on top of each other with a gap behind them.
        if (late) w.flying.data[p + FUSE] = LASTS + 1;
    }
}

// --- The brush and the fill tool, with the weakest light there is ---

const BRUSH_FLOW = [1, 13]; // particles a tick, for the smallest and the largest brush
const LARGEST = 50;         // cells
const { hot: [BRUSH_TEMP], joules: [BRUSH_JOULES] } = shot.light;

// It flies away from the middle, to all sides. ticks is how long that brush was held.
export function radiate(w, x, y, size, ticks = 1) {
    const [least, most] = BRUSH_FLOW, flow = (least + (most - least) * Math.min(1, size / LARGEST)) * ticks;
    lightLamp(w, x, y, size);
    const many = Math.floor(flow + w.rand()), from = w.rand();
    for (let k = 0; k < many; k++) {
        const angle = (k + from + w.rand() * 0.8) / many * Math.PI * 2; // evenly to all sides
        const far = Math.sqrt(w.rand()) * size / 2, ux = Math.cos(angle), uy = Math.sin(angle);
        release(w, x + 0.5 + ux * far, y + 0.5 + uy * far, ux, uy);
    }
}

// The glow at the brush, which fades out after it let go. It is only for show. Quick taps
// keep the same one lit, so that it doesn't flash.
function lightLamp(w, x, y, size) {
    if (x < 0 || x >= w.width || y < 0 || y >= w.height || !isClear(w.cells[y * w.width + x])) return;
    const { flying } = w, d = flying.data;
    for (let p = 0; p < flying.n * SLOT; p += SLOT) {
        if (d[p + KIND] !== TYPE.LIGHT || d[p + SHADE] !== LAMP || Math.hypot(d[p + X] - x, d[p + Y] - y) > size + 20) continue;
        d[p + X] = x + 0.5;
        d[p + Y] = y + 0.5;
        d[p + LIFE] = size;
        d[p + FUSE] = LAMP_LASTS;
        flying.version++;
        return;
    }
    const p = add(w, x + 0.5, y + 0.5, 0, 0, size, BRUSH_TEMP);
    if (p < 0) return;
    d[p + SHADE] = LAMP;
    d[p + FUSE] = LAMP_LASTS;
}

// Nothing shines inside of what isn't clear.
export function release(w, x, y, ux, uy) {
    if (x < 0 || x >= w.width || y < 0 || y >= w.height || !isClear(w.cells[Math.floor(y) * w.width + Math.floor(x)])) return;
    add(w, x, y, ux * BRUSH_SPEED, uy * BRUSH_SPEED, BRUSH_JOULES, BRUSH_TEMP);
}

// --- On its way ---

// One tick for one particle. It checks every cell, like fly1 in flight.js.
export function shine(w, p) {
    const d = w.flying.data, { cells, width, height } = w, joules = d[p + LIFE], degrees = d[p + TEMP];
    let vx = d[p + VX], vy = d[p + VY], x = d[p + X], y = d[p + Y], cx = Math.floor(x), cy = Math.floor(y);
    if (d[p + SHADE] >= LANDED) { // a ray that fades, or a lamp, which goes out when something falls on it
        if (--d[p + FUSE] <= 0 || (d[p + SHADE] === LAMP && !isClear(cells[cy * width + cx]))) d[p + KIND] |= SPENT;
        return;
    }
    if (d[p + FUSE] > LASTS) { d[p + FUSE] = LASTS; return; } // waits, see shootLight
    const reflects = Math.max(0, Math.min(1, (TOO_STRONG[1] - degrees) / (TOO_STRONG[1] - TOO_STRONG[0])));
    let power = d[p + POWER], alive = true, ends = 0, bounced = false;
    d[p + PX] = x;
    d[p + PY] = y;
    // Something was drawn or has flowed over it.
    if (cx >= 0 && cx < width && cy >= 0 && cy < height && MIRRORS[cells[cy * width + cx]] !== 0) { d[p + KIND] |= SPENT; return; }

    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(vx), Math.abs(vy))));
    for (let s = 0; s < steps; s++) {
        const nx = x + vx / steps, ny = y + vy / steps, tx = Math.floor(nx), ty = Math.floor(ny);
        if (tx === cx && ty === cy) { x = nx; y = ny; continue; }
        if (tx < 0 || tx >= width || ty < 0 || ty >= height) { alive = false; ends = LEFT; break; } // the top too
        let hx = tx, hy = ty, there = cells[ty * width + tx];
        // Not between two touching corners.
        if (tx !== cx && ty !== cy && isClear(there) && cy >= 0 && cy < height && cx >= 0 && cx < width) {
            const beside = cells[cy * width + tx];
            if (!isClear(beside) && !isClear(cells[ty * width + cx])) { hy = cy; there = beside; }
        }
        const j = hy * width + hx;
        if (isClear(there)) {
            const dims = DIMS[there];
            if (dims !== 0) {
                if (OPEN[there] === 0 && w.rand() * SPOTS < 1) warm(w, j, hx, hy, there, joules * power * dims * SPOTS, degrees);
                power *= 1 - dims;
                if (power < FAINT) { alive = false; break; }
                if (SCATTERS[there] !== 0) {
                    const turn = (w.rand() + w.rand() - 1) * SCATTERS[there], cos = Math.cos(turn), sin = Math.sin(turn), before = vx;
                    vx = vx * cos - vy * sin;
                    vy = before * sin + vy * cos;
                }
            }
        } else if (MIRRORS[there] !== 0 && reflects > 0) {
            const glows = Math.max(0, Math.min(1, (w.temp[j] - GLOWS) / (HIGH[TYPE.STEEL] - GLOWS)));
            const keeps = (MIRRORS[there] + (MIRRORS_HOT[there] - MIRRORS[there]) * glows) * reflects;
            warm(w, j, hx, hy, there, joules * power * (1 - keeps), degrees);
            power *= keeps;
            face(w, cx, cy, hx, hy, vx, vy);
            const back = 2 * (vx * faceX + vy * faceY);
            vx -= back * faceX;
            vy -= back * faceY;
            bounced = true;
            break; // the rest of the tick is lost, so that it is drawn as a straight line
        } else if (there === TYPE.NANOBOT && degrees < LIGHTS_FROM) {
            if (w.rand() * CHARGES < 1) recharge(w, hx, hy);
            alive = false;
            ends = LANDED;
            break;
        } else {
            const used = warm(w, j, hx, hy, there, joules * power, degrees);
            if (used === 1 || power * (1 - used) < FAINT) { alive = false; ends = LANDED; break; } // it keeps its strength, to be drawn with
            power *= 1 - used;
            if (w.rand() < SPARKS) embers(w, hx, hy, vx / shot.top, vy / shot.top, 0.2);
            if (hy !== ty) { s--; continue; } // the corner is gone, and now the way itself
        }
        x = nx;
        y = ny;
        cx = tx;
        cy = ty;
    }
    d[p + X] = x;
    d[p + Y] = y;
    d[p + VX] = vx;
    d[p + VY] = vy;
    d[p + FUSE] = Math.floor(d[p + FUSE]) - 1 + Math.min(0.99, 1 - power / d[p + POWER]); // and what it lost in this tick, for drawing
    d[p + POWER] = power;
    const loose = d[p + SHADE] === 0;
    d[p + PATH] = loose && bounced ? 0 : d[p + PATH] + Math.hypot(x - d[p + PX], y - d[p + PY]);
    d[p + SHADE] += ends;
    if (loose && ends !== 0) d[p + FUSE] = AFTERGLOW;
    else if (!alive || power < FAINT || d[p + FUSE] < 1) d[p + KIND] |= SPENT;
}

// Heat for one cell. Returns the share of it that was used: all, or less when the cell is gone.
// Light that is hotter than anything can get also boils things away bit by bit. Or a beam
// would end in the lava it makes, which takes it all up and stays.
function warm(w, j, x, y, there, joules, degrees) {
    const needs = Math.max(0, GONE_AT[there] - Math.max(0, w.temp[j] - AMBIENT) * CAP[there]);
    if (joules >= needs || (degrees > MAX_TEMP && w.rand() * needs < joules)) {
        vaporize(w, j, x, y, there);
        return Math.min(1, needs / joules);
    }
    const gap = degrees - w.seen(j);
    if (gap <= 0) return 1;
    w.temp[j] = Math.min(MAX_TEMP, w.temp[j] + Math.min(joules / CAP[there], gap * MOST_OF_GAP));
    w.markWarm(x, y);
    settle(w, j, x, y, degrees > LIGHTS_FROM);
    return 1;
}

// Nano bots live on weak light.
function recharge(w, x, y) {
    const { cells, life, width, height } = w, full = LIFE_MIN[TYPE.NANOBOT];
    for (let ny = Math.max(0, y - CHARGES); ny <= Math.min(height - 1, y + CHARGES); ny++) {
        for (let nx = Math.max(0, x - CHARGES); nx <= Math.min(width - 1, x + CHARGES); nx++) {
            const n = ny * width + nx;
            if (cells[n] !== TYPE.NANOBOT || life[n] <= 0 || (nx - x) ** 2 + (ny - y) ** 2 > CHARGES * CHARGES) continue;
            life[n] = full;
            w.wake(nx, ny);
        }
    }
}

// --- Mirrors ---

// A slanted mirror is a staircase of cells. So light bounces off the line that fits its surface
// best, within SEES cells of where it hits. Only what the light can get to counts, and what
// hangs together with the cell it hits, or the back of a thin wall would be in it too.
const SEES = 7, SIDE = 2 * SEES + 3, MIDDLE = (SIDE * SIDE - 1) / 2;
const OUTSIDE = 0, METAL = 1, FREE = 2, LIT = 3, SURFACE = 4;
const near = new Uint8Array(SIDE * SIDE), todo = new Int16Array(SIDE * SIDE);
const FOUR = [1, -1, SIDE, -SIDE], EIGHT = [...FOUR, SIDE + 1, SIDE - 1, -SIDE + 1, -SIDE - 1];
let faceX = 0, faceY = 0; // the way the mirror faces, with length 1

// cx, cy is the last cell before the mirror, and hx, hy the one that it hits.
export function face(w, cx, cy, hx, hy, vx, vy) {
    const { cells, width, height } = w;
    near.fill(OUTSIDE);
    for (let dy = -SEES; dy <= SEES; dy++) {
        const y = hy + dy;
        if (y < 0 || y >= height) continue;
        for (let dx = -SEES; dx <= SEES; dx++) {
            const x = hx + dx;
            if (x < 0 || x >= width || dx * dx + dy * dy > SEES * SEES) continue;
            near[MIDDLE + dy * SIDE + dx] = MIRRORS[cells[y * width + x]] !== 0 ? METAL : FREE;
        }
    }
    let n = 0;
    const from = MIDDLE + (cy - hy) * SIDE + cx - hx;
    near[from] = LIT;
    todo[n++] = from;
    while (n > 0) {
        const at = todo[--n];
        for (let k = 0; k < 4; k++) if (near[at + FOUR[k]] === FREE) { near[at + FOUR[k]] = LIT; todo[n++] = at + FOUR[k]; }
    }
    const isLit = at => near[at] === METAL && (near[at + 1] === LIT || near[at - 1] === LIT || near[at + SIDE] === LIT || near[at - SIDE] === LIT);
    let count = 0, sx = 0, sy = 0, xx = 0, xy = 0, yy = 0;
    near[MIDDLE] = SURFACE;
    todo[n++] = MIDDLE;
    while (n > 0) {
        const at = todo[--n], dx = at % SIDE - SEES - 1, dy = (at / SIDE | 0) - SEES - 1;
        count++;
        sx += dx; sy += dy;
        xx += dx * dx; xy += dx * dy; yy += dy * dy;
        for (let k = 0; k < 8; k++) if (isLit(at + EIGHT[k])) { near[at + EIGHT[k]] = SURFACE; todo[n++] = at + EIGHT[k]; }
    }
    if (count > 2) {
        const mx = sx / count, my = sy / count;
        const along = Math.atan2(2 * (xy / count - mx * my), xx / count - mx * mx - yy / count + my * my) / 2;
        faceX = -Math.sin(along);
        faceY = Math.cos(along);
        if (faceX * vx + faceY * vy > 0) { faceX = -faceX; faceY = -faceY; }
        if (faceX * vx + faceY * vy < 0) return { x: faceX, y: faceY };
    }
    const v = Math.hypot(vx, vy); // a speck: straight back
    faceX = -vx / v;
    faceY = -vy / v;
    return { x: faceX, y: faceY };
}

// --- For aiming ---

// What light on this line ends at, as { x, y }: a mirror or what soaks it up. Or else the first
// clear thing that it warms, or null.
export function lightHits(w, x, y, dx, dy) {
    const { cells, width, height } = w;
    let first = null, cx = Math.floor(x), cy = Math.floor(y);
    for (let far = 0.5; ; far += 0.5) {
        const tx = Math.floor(x + dx * far), ty = Math.floor(y + dy * far);
        if (tx === cx && ty === cy) continue;
        if (tx < 0 || tx >= width || ty < 0 || ty >= height) return first;
        const j = ty * width + tx, there = cells[j];
        if (tx !== cx && ty !== cy && cy >= 0 && cy < height && cx >= 0 && cx < width && !isClear(cells[cy * width + tx]) && !isClear(cells[ty * width + cx])) return { x: tx, y: cy };
        if (OPEN[there] === 0 && !isFalling(w, j, ty)) {
            if (DIMS[there] === 0) return { x: tx, y: ty };
            first ??= { x: tx, y: ty };
        }
        cx = tx;
        cy = ty;
    }
}
