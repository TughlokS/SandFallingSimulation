// Wet sand and sludge: what water makes of sand and ash.

import { TYPE, STATE, STATE_OF, DENSITY, OPEN } from '../elements.js';
import { fall, slideWay, speedBelow, FALLING } from './motion.js';

const SOAKS = 0.02;      // chance per reaction and touching water cell
const DRINKS = 0.35;     // chance that the water is used up by it
const DISSOLVES = 0.004; // the same for ash, which floats for a while first
const DRIES = 0.002;     // chance per reaction for wet sand in the open
const WICKS = 0.004;     // moisture rising into dry sand on top
const SLUDGE_DRIES = 0.0006;
const CREEPS = 0.07;     // chance per tick for sludge to move sideways
const CREEP_REACH = 12;

// Sand and ash next to water. Returns true if the particle changed.
export function soakUp(w, i, x, y, c, type) {
    const { cells, width } = w;
    let n = -1, nx = 0, ny = 0, count = 0;
    if (y > 0 && cells[i - width] === TYPE.WATER) { count++; n = i - width; nx = x; ny = y - 1; }
    if (y < w.height - 1 && cells[i + width] === TYPE.WATER) { count++; n = i + width; nx = x; ny = y + 1; }
    if (x > 0 && cells[i - 1] === TYPE.WATER) { count++; n = i - 1; nx = x - 1; ny = y; }
    if (x < width - 1 && cells[i + 1] === TYPE.WATER) { count++; n = i + 1; nx = x + 1; ny = y; }
    if (count === 0) return false;
    w.nextAwake[c] = 1;
    if (w.rand() >= (type === TYPE.SAND ? SOAKS : DISSOLVES) * count) return false;
    const speed = w.vy[i];
    w.set(i, x, y, type === TYPE.SAND ? TYPE.WET_SAND : TYPE.SLUDGE);
    w.vy[i] = speed;
    if (w.rand() < DRINKS) w.set(n, nx, ny, TYPE.EMPTY);
    return true;
}

// Is there water on any side?
function touchesWater(w, i, x, y) {
    const { cells, width } = w;
    return (y > 0 && cells[i - width] === TYPE.WATER) || (y < w.height - 1 && cells[i + width] === TYPE.WATER) ||
        (x > 0 && cells[i - 1] === TYPE.WATER) || (x < width - 1 && cells[i + 1] === TYPE.WATER);
}
const inTheOpen = (w, i, x, y) => (y > 0 && OPEN[w.cells[i - w.width]]) || (x > 0 && OPEN[w.cells[i - 1]]) ||
    (x < w.width - 1 && OPEN[w.cells[i + 1]]);

// Wet sand dries in the air. Moisture from deeper down rises to the surface, so in
// the end a whole pile dries. Next to water it stays wet, and may fall asleep.
export function dryWetSand(w, i, x, y, c) {
    const open = inTheOpen(w, i, x, y), under = y > 0 && w.cells[i - w.width] === TYPE.SAND;
    if ((!open && !under) || touchesWater(w, i, x, y)) return false;
    w.nextAwake[c] = 1;
    if (open && w.rand() < DRIES) { change(w, i, x, y, TYPE.SAND); return true; }
    if (!under || w.rand() >= WICKS) return false;
    change(w, i - w.width, x, y - 1, TYPE.WET_SAND);
    change(w, i, x, y, TYPE.SAND);
    return true;
}

function change(w, i, x, y, type) {
    const speed = w.vy[i];
    w.set(i, x, y, type);
    w.vy[i] = speed;
}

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
    if (w.reacting && inTheOpen(w, i, x, y) && !touchesWater(w, i, x, y)) {
        w.nextAwake[c] = 1;
        if (w.rand() < SLUDGE_DRIES) return change(w, i, x, y, TYPE.ASH);
    }
    if (fall(w, i, x, y, c, TYPE.SLUDGE) === FALLING) return;
    i = w.landed;
    y = (i / width) | 0;
    vy[i] = speedBelow(w, i);
    if (y === height - 1) return;
    const under = cells[i + width];
    if (STATE_OF[under] !== STATE.STATIC && DENSITY[under] < DENSITY[TYPE.SLUDGE]) {
        w.nextAwake[c] = 1;
        if (w.rand() < 0.3) w.move(i, x, y, i + width, x, y + 1);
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

// A puff of steam next to a cell, if there is room.
export function vent(w, n, x, y) {
    const { cells, width } = w;
    if (y > 0 && cells[n - width] === TYPE.EMPTY) w.set(n - width, x, y - 1, TYPE.STEAM);
    else if (x > 0 && cells[n - 1] === TYPE.EMPTY) w.set(n - 1, x - 1, y, TYPE.STEAM);
    else if (x < width - 1 && cells[n + 1] === TYPE.EMPTY) w.set(n + 1, x + 1, y, TYPE.STEAM);
}
