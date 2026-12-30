// How long one tick takes and how much garbage it leaves, scene by scene. Run it on
// two copies of the game on the same machine and compare:
//
//   node --expose-gc tests/speed.js            this copy
//   node --expose-gc tests/speed.js ../other   another copy
//   node --expose-gc tests/speed.js . lava     only scenes with "lava" in their name

import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, '..'));
const only = process.argv[3] ?? '';
const load = file => import(pathToFileURL(path.join(root, 'src', file)));
const { World } = await load('sim/world.js');
const { step } = await load('sim/step.js');
const { shoot } = await load('sim/jet.js');
const { TYPE: T } = await load('elements.js');

const W = 860, H = 360; // a 3440x1440 screen
const ROUNDS = 3;

const box = (w, x0, y0, width, height, type) => {
    for (let y = y0; y < y0 + height; y++) for (let x = x0; x < x0 + width; x++) w.set(y * w.width + x, x, y, type);
};
const lake = (bed, liquid) => w => { box(w, 0, 160, W, 200, bed); box(w, 0, 100, W, 60, liquid); };
// Flames that last for the first ticks.
const flames = (w, y, ticks) => {
    if (w.steps < ticks) for (let x = 0; x < W; x++) if (w.cells[y * W + x] === T.EMPTY) w.set(y * W + x, x, y, T.FIRE);
};
const jets = w => {
    if (w.steps === 0) box(w, 400, 0, 60, H, T.STONE);
    for (const type of [T.FIRE, T.WATER, T.LAVA, T.SAND, T.STEAM]) shoot(w, 20, 30 + type * 25, 1, 0, 0.8, type);
};

// [name, fill, ticks before measuring, ticks to measure, run before every tick]
const SCENES = [
    ['sand at rest', w => box(w, 0, 60, W, 300, T.SAND), 120, 480],
    ['falling sand', w => { for (let y = 0; y < 200; y++) for (let x = y % 2; x < W; x += 2) w.set(y * W + x, x, y, T.SAND); }, 20, 120],
    ['lava pool', w => box(w, 0, 60, W, 300, T.LAVA), 120, 120],
    ['lake on sand', lake(T.SAND, T.WATER), 240, 480],
    ['the same lake 60 s later', lake(T.SAND, T.WATER), 7200, 480],
    ['oil lake on wood', lake(T.WOOD, T.OIL), 240, 480],
    ['wet sand drying', w => box(w, 0, 20, W, 340, T.WET_SAND), 240, 480],
    ['water through gravel', w => { box(w, 0, 160, W, 200, T.GRAVEL); box(w, 0, 60, W, 100, T.WATER); }, 60, 480],
    ['burning wood', w => box(w, 0, 160, W, 200, T.WOOD), 600, 240, w => flames(w, 159, 200)],
    ['burning oil', w => box(w, 0, 260, W, 100, T.OIL), 600, 240, w => flames(w, 259, 100)],
    // Every chunk is warm in this one, so nearly all of the time goes to heat.
    ['whole screen of hot stone', w => { box(w, 0, 0, W, H, T.STONE); if (w.temp) { w.temp.forEach((_, i) => { w.temp[i] = 300 + 200 * w.rand(); }); w.warm.fill(1); } }, 20, 240],
    ['five jets on stone', () => {}, 60, 120, jets],
    ...(T.ICE ? [['whole screen of ice', w => box(w, 0, 0, W, H, T.ICE), 120, 240]] : []),
    ...(T.STEEL ? [['whole screen of hot steel', w => { box(w, 0, 0, W, H, T.STEEL); w.temp.forEach((_, i) => { w.temp[i] = 300 + 200 * w.rand(); }); w.warm.fill(1); }, 20, 240]] : []),
    ...(T.NITROGEN ? [['nitrogen over a lake', w => { box(w, 0, 200, W, 160, T.WATER); box(w, 0, 100, W, 100, T.NITROGEN); }, 20, 240]] : []),
    ...(T.ELECTRIC ? [['lightning into steel', w => box(w, 60, 0, W - 60, H, T.STEEL), 60, 240, w => shoot(w, 20, 180, 1, 0, 1, T.ELECTRIC)]] : [])
];

for (const [name, fill, before, ticks, each = () => {}] of SCENES) {
    if (!name.includes(only)) continue;
    let best = Infinity, bytes = Infinity, awake = 0;
    for (let round = 0; round < ROUNDS; round++) {
        const w = new World(W, H, 5);
        fill(w);
        for (let t = 0; t < before; t++) { each(w); step(w); }
        globalThis.gc?.();
        const heap = process.memoryUsage().heapUsed, start = performance.now();
        for (let t = 0; t < ticks; t++) { each(w); step(w); }
        best = Math.min(best, (performance.now() - start) / ticks);
        bytes = Math.min(bytes, Math.max(0, (process.memoryUsage().heapUsed - heap) / ticks));
        awake = w.nextAwake.reduce((n, a) => n + a, 0);
    }
    console.log(name.padEnd(26), `${best.toFixed(2)} ms`.padStart(9), `${bytes.toFixed(0)} bytes`.padStart(12), `${awake} awake`.padStart(11));
}
