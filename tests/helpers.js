import { World } from '../src/sim/world.js';
import { step } from '../src/sim/step.js';

export const make = (w = 100, h = 60, seed = 7) => new World(w, h, seed);
export function box(w, x0, y0, width, height, type, life) {
    for (let y = y0; y < y0 + height; y++) for (let x = x0; x < x0 + width; x++) {
        const i = y * w.width + x;
        w.set(i, x, y, type);
        if (life !== undefined) w.life[i] = life;
    }
}
// n is in sixtieths of a second. Set w.coarse to run the slow-device steps.
export const run = (w, n) => { for (let i = 0; i < n; i++) if (w.coarse) step(w, 2); else { step(w); step(w); } };
export const at = (w, x, y) => w.cells[y * w.width + x];
export const heat = (w, x, y) => w.life[y * w.width + x];
export const particles = w => w.cells.reduce((n, t) => n + (t ? 1 : 0), 0);
export const awakeCount = w => w.nextAwake.reduce((n, a) => n + a, 0);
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
// Run in both speeds, with a few seeds each. work gets a function that makes a world,
// and a text that says which run this is.
export function each(work, seeds = 4) {
    for (const coarse of [false, true]) for (let seed = 1; seed <= seeds; seed++) {
        work((width, height) => Object.assign(make(width, height, seed * 7919), { coarse }), `${coarse ? 'coarse ' : ''}seed ${seed}`);
    }
}
// Nothing gets out to the air or the background, so heat only moves around.
export function insulate(w) {
    const none = new Float32Array(32);
    w.heatRates = { ...w.heatRates, air: none, leak: none };
}
