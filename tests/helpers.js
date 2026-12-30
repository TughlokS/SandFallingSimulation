import assert from 'node:assert/strict';
import { World } from '../src/sim/world.js';
import { step } from '../src/sim/step.js';
import { TYPE, START, BURNS, MATERIALS } from '../src/elements.js';

export const make = (w = 100, h = 60, seed = 7) => new World(w, h, seed);
// A box of fresh particles, whatever was there before.
export function box(w, x0, y0, width, height, type, life) {
    for (let y = y0; y < y0 + height; y++) for (let x = x0; x < x0 + width; x++) {
        const i = y * w.width + x;
        w.set(i, x, y, type, START[type]);
        if (life !== undefined) w.life[i] = life;
    }
}
// n is in sixtieths of a second. Set w.coarse to run the slow-device steps.
export const run = (w, n) => { for (let i = 0; i < n; i++) if (w.coarse) step(w, 2); else { step(w); step(w); } };
export const at = (w, x, y) => w.cells[y * w.width + x];
export const particles = w => w.cells.reduce((n, t) => n + (t ? 1 : 0), 0);
// Chunks that still cost time, because something in them moves or soaks or because they are warm.
export const awakeCount = w => w.nextAwake.reduce((n, a) => n + a, 0) + warmCount(w) + w.seeping.reduce((n, a) => n + a, 0);
export function meanRow(w, type) {
    let sum = 0, n = 0;
    w.cells.forEach((t, i) => { if (t === type) { sum += Math.floor(i / w.width); n++; } });
    return sum / n;
}
export const temp = (w, x, y) => w.temp[y * w.width + x];
export const warmCount = w => w.warm.reduce((n, a) => n + a, 0);

// A box of one material at a temperature of its own.
export function hotBox(w, x0, y0, width, height, type, degrees) {
    box(w, x0, y0, width, height, type);
    for (let y = y0; y < y0 + height; y++) for (let x = x0; x < x0 + width; x++) {
        w.temp[y * w.width + x] = degrees;
        w.markWarm(x, y);
    }
}
const FROM = Number(process.env.SEED ?? 0); // try other random runs with SEED=1, SEED=2 and so on
// Run in both speeds, with a few seeds each. work gets a function that makes a world,
// and a text that says which run this is.
export function each(work, seeds = 4) {
    for (const coarse of [false, true]) for (let seed = 1; seed <= seeds; seed++) {
        work((width, height) => Object.assign(make(width, height, seed * 7919 + FROM), { coarse }), `${coarse ? 'coarse ' : ''}seed ${seed}`);
    }
}
// Nothing gets out to the air or the background, so heat only moves around.
export function insulate(w) {
    const none = new Float32Array(32);
    w.heatRates = { ...w.heatRates, air: none, leak: none };
}

// Seconds until something is true, or Infinity after `most` of them. always runs 60 times a second.
export function secondsUntil(w, most, done, always = () => {}) {
    for (let t = 0; t < most * 60; t++) {
        if (done(w)) return t / 60;
        always(w);
        run(w, 1);
    }
    return Infinity;
}
export const between = (v, low, high, where) => assert.ok(v >= low && v <= high, `${v}, not ${low} to ${high}, ${where}`);
// A row of flames that never goes out.
export function flames(w, x0, x1, y) {
    for (let x = x0; x < x1; x++) if (at(w, x, y) === TYPE.EMPTY) w.set(y * w.width + x, x, y, TYPE.FIRE);
}
export const isBurning = (w, i) => BURNS[w.cells[i]] !== 0 && w.life[i] > 0;
export const burning = w => w.cells.reduce((n, t, i) => n + (isBurning(w, i) ? 1 : 0), 0);
export const wood = w => w.count(TYPE.WOOD) + w.count(TYPE.WOOD_OILED);
export const hottest = (w, type) => w.cells.reduce((most, t, i) => t === type ? Math.max(most, w.temp[i]) : most, -Infinity);

// Every material on top of every other one comes to rest, and then costs nothing. This takes
// a while, so the two halves are in files of their own and run at the same time.
const MOST = 400; // seconds. A block of molten metal is the slowest to cool.
export function neverRest(half) {
    const never = [];
    for (const a of MATERIALS) for (const b of MATERIALS) if (a.id < b.id === (half === 1)) {
        const w = make(40, 40, a.id * 32 + b.id + 5);
        box(w, 6, 20, 28, 8, a.id);
        box(w, 6, 28, 28, 8, b.id);
        let seconds = 0;
        while ((awakeCount(w) || w.flying.n) && seconds < MOST) { run(w, 60); seconds++; }
        if (seconds === MOST) never.push(`${a.key} on ${b.key}`);
    }
    return never;
}
