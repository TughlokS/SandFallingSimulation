// Falling. Speeds are in sixteenths of a cell per tick, with 120 ticks a second.
//
// Gravity adds one unit per tick, which is 900 cells per second squared. With a
// cell as one centimeter, that is close to the real 9.8 meters per second squared.

import { STATE, STATE_OF, DENSITY, OPEN, MAX_FALL } from '../elements.js';

export const GRAVITY = 1;
export const UNIT = 16;

// Whole cells to move for a speed. The remainder becomes a chance of one more, so
// slow particles still move at the right average speed.
export const cellsFor = (w, speed) => (speed * w.ticks / UNIT + w.rand()) | 0;

// Things sink through liquids by one try a tick. When a step covers two ticks, they get the second
// one after everything had its first, see step.js. With two in a row, grains would slip past each
// other, and lift burning oil up into the air instead of covering it.
export function sinksOn(w, i, type) {
    if (w.ticks === 2) w.sinking.push(i << 5 | type);
}

export const FALLING = 1;  // moved, or is about to; nothing else to do this step
export const BLOCKED = 0;  // resting on something that isn't falling

// Accelerate and drop through open cells. Afterwards w.landed holds where the
// particle ended up and, after an impact, w.spare how many cells of movement it had left.
export function fall(w, i, x, y, c, type, thin = false) {
    const { cells, vy, width } = w;
    const room = w.height - 1 - y;
    w.landed = i;
    w.spare = 0;
    if (room === 0) return BLOCKED;
    if (!OPEN[cells[i + width]]) {
        if (keepsUp(w, i, i + width, thin)) {
            vy[i] = Math.min(vy[i] + GRAVITY * w.ticks, vy[i + width], MAX_FALL[type]);
            w.nextAwake[c] = 1;
            return FALLING;
        }
        w.spare = cellsFor(w, vy[i]);
        return BLOCKED;
    }

    const speed = Math.min(vy[i] + GRAVITY * w.ticks, MAX_FALL[type]);
    vy[i] = speed;
    w.nextAwake[c] = 1;
    const want = cellsFor(w, speed);
    if (want === 0) return FALLING;
    let n = 1;
    while (n < want && n < room && OPEN[cells[i + (n + 1) * width]]) n++;
    const to = i + n * width;
    w.move(i, x, y, to, x, y + n);
    w.landed = to;
    if (n === want) return FALLING;

    if (n < room && keepsUp(w, to, to + width, thin)) {
        vy[to] = Math.min(speed, vy[to + width]);
        return FALLING;
    }
    w.spare = want - n;
    return BLOCKED;
}

// Is the particle below falling too? Then this one follows it, so a stream stays
// together in the air. But if the one below is slow, this one hits it and gets
// pushed aside. Without that, a stream would stack up into a tower. Thin liquids
// follow slow ones too, or streams would spray apart.
function keepsUp(w, i, under, thin) {
    const speed = w.vy[under];
    return (speed >= UNIT || (thin && speed > 0 && w.vy[i] - speed < 8)) && STATE_OF[w.cells[under]] !== STATE.STATIC;
}

// The falling speed after hitting whatever is below: its speed, or 0 at rest.
export const speedBelow = (w, i) => i + w.width < w.size && STATE_OF[w.cells[i + w.width]] !== STATE.STATIC ? w.vy[i + w.width] : 0;

// Which way to slide off the particle below: -1, 1, or 0 when both are blocked.
export function slideWay(w, i, x, type) {
    const { cells, width } = w;
    const below = i + width, density = DENSITY[type];
    const a = x > 0 ? cells[below - 1] : -1, b = x < width - 1 ? cells[below + 1] : -1;
    const left = a >= 0 && (OPEN[a] === 1 || (STATE_OF[a] === STATE.LIQUID && DENSITY[a] < density));
    const right = b >= 0 && (OPEN[b] === 1 || (STATE_OF[b] === STATE.LIQUID && DENSITY[b] < density));
    return left && right ? (w.rand() < 0.5 ? -1 : 1) : left ? -1 : right ? 1 : 0;
}
