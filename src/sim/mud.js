// How wet sand and sludge move. What makes them wet is in soak.js.

import { TYPE, STATE, STATE_OF, DENSITY, OPEN, POROUS } from '../elements.js';
import { fall, slideWay, speedBelow, sinksOn, FALLING } from './motion.js';
import { sift } from './soak.js';

const CREEPS = 0.07;     // chance per tick for sludge to move sideways
const CREEP_REACH = 12;

// Wet sand sticks together: a grain only slides down a drop of two to four cells.
// How deep differs from grain to grain, which gives rough, steep walls.
export function sticks(w, i, x, y, way) {
    const drop = 2 + w.shade[i] % 3;
    for (let d = 2; d <= drop; d++) if (y + d >= w.height || !OPEN[w.cells[i + d * w.width + way]]) return true;
    return false;
}

// Sludge flows like thick mud.
export function updateSludge(w, i, x, y, c) {
    const { cells, vy, width, height } = w;
    if (fall(w, i, x, y, c, TYPE.SLUDGE) === FALLING) return;
    i = w.landed;
    y = (i / width) | 0;
    vy[i] = speedBelow(w, i);
    if (y === height - 1 || sift(w, i, x, y, c, TYPE.SLUDGE)) return;
    const under = cells[i + width];
    if (STATE_OF[under] !== STATE.STATIC && DENSITY[under] < DENSITY[TYPE.SLUDGE]) {
        w.nextAwake[c] = 1;
        const sinks = w.rand() < 0.3;
        if (sinks) w.move(i, x, y, i + width, x, y + 1);
        sinksOn(w, sinks ? i + width : i, TYPE.SLUDGE);
        return;
    }
    const way = slideWay(w, i, x, TYPE.SLUDGE);
    if (way !== 0) {
        w.nextAwake[c] = 1;
        if (w.rand() < 0.35 * w.ticks) w.move(i, x, y, i + width + way, x + way, y + 1);
        return;
    }
    creep(w, i, x, y, c);
}

function creep(w, i, x, y, c) {
    const first = w.rand() < 0.5 ? 1 : -1;
    const way = dropAhead(w, i, x, first) ? first : dropAhead(w, i, x, -first) ? -first : 0;
    if (way === 0) return;
    w.nextAwake[c] = 1;
    if (w.rand() < CREEPS * w.ticks) w.move(i, x, y, i + way, x + way, y);
}

function dropAhead(w, i, x, dir) {
    const { cells, width } = w;
    for (let d = 1; d <= CREEP_REACH; d++) {
        const nx = x + d * dir;
        if (nx < 0 || nx >= width || !OPEN[cells[i + d * dir]]) return false;
        if (OPEN[cells[i + d * dir + width]]) return true;
    }
    return false;
}

// A puff of steam from a cell, up through the grains on top of it or out at its side.
export function vent(w, n, x, y) {
    const { cells, width } = w;
    let up = n - width, top = y - 1;
    while (top >= 0 && POROUS[cells[up]] === 1 && STATE_OF[cells[up]] !== STATE.STATIC) { up -= width; top--; }
    if (top >= 0 && cells[up] === TYPE.EMPTY) w.set(up, x, top, TYPE.STEAM);
    else if (x > 0 && cells[n - 1] === TYPE.EMPTY) w.set(n - 1, x - 1, y, TYPE.STEAM);
    else if (x < width - 1 && cells[n + 1] === TYPE.EMPTY) w.set(n + 1, x + 1, y, TYPE.STEAM);
}
