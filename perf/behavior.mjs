// Does this copy of the game still behave like another one? Runs the same small scenes in both,
// with other random numbers each time, and compares what comes out:
//
//   git worktree add ../baseline 7fc2e94
//   node perf/behavior.mjs ../baseline
//
// CHANGED means that the difference is more than 1% and more than chance explains, or that
// there was nothing left to measure. Exits with 1 then.

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const RUNS = 24;
const here = path.join(import.meta.dirname, '..'), other = process.argv[2];
if (isMainThread && !other) { console.log('Usage: node perf/behavior.mjs <folder of the other copy>'); process.exit(1); }

async function measure(root, firstSeed) {
    const load = file => import(pathToFileURL(path.join(path.resolve(root), 'src', file)));
    const { World } = await load('sim/world.js'), { step } = await load('sim/step.js'), { TYPE: T, BURNS, MAX_FALL, BY_ID } = await load('elements.js');
    const box = (w, x0, y0, width, height, type, share = 1) => {
        for (let y = y0; y < y0 + height; y++) for (let x = x0; x < x0 + width; x++) if (share === 1 || w.rand() < share) w.paint(y * w.width + x, x, y, type);
    };
    const run = (w, seconds, ticks = 1) => { for (let i = 0; i < Math.round(seconds * 120 / ticks); i++) step(w, ticks); };
    const each = (w, type, visit) => { for (let i = 0; i < w.size; i++) if (w.cells[i] === type) visit(i % w.width, (i / w.width) | 0, i); };
    const row = (w, type) => { let n = 0, sum = 0; each(w, type, (x, y) => { n++; sum += y; }); return sum / n; };
    const spread = (w, type) => { let n = 0, sum = 0, squares = 0; each(w, type, x => { n++; sum += x; squares += x * x; }); return Math.sqrt(squares / n - (sum / n) ** 2); };
    const heat = (w, type) => { let n = 0, sum = 0; each(w, type, (x, y, i) => { n++; sum += w.temp[i]; }); return sum / n; };
    const secondsUntil = (w, done, most = 60) => { let s = 0; while (s < most && !done(w)) { run(w, 0.1); s += 0.1; } return s; };
    const burns = w => w.cells.some((t, i) => BURNS[t] !== 0 && w.life[i] > 0) || w.count(T.FIRE) > 0;

    const got = {}, note = (name, value) => (got[name] ??= []).push(value);
    for (let k = 0; k < RUNS; k++) {
        const make = () => new World(200, 150, (firstSeed + k) * 7919);
        // Loose grains in a deep shaft, so that all of them get to their top speed.
        for (const ticks of [1, 2]) for (let type = 0; type < MAX_FALL.length; type++) {
            if (MAX_FALL[type] === 0) continue;
            const w = new World(64, 960, (firstSeed + k) * 7919), name = `${BY_ID[type].label}, ${ticks === 1 ? '1 tick' : '2 ticks'} a step`;
            box(w, 0, 0, 64, 20, type, 0.05);
            const start = row(w, type);
            run(w, 0.4, ticks);
            note(`${name}: cells fallen in 0.4 s`, row(w, type) - start);
            run(w, 0.6, ticks);
            const early = row(w, type);
            run(w, 0.4, ticks);
            note(`${name}: top speed, cells a second`, (row(w, type) - early) / 0.4);
        }
        for (const [name, type] of [['sand', T.SAND], ['water', T.WATER], ['molten metal', T.MOLTEN_METAL]]) {
            const w = make();
            box(w, 70, 10, 60, 40, type, 0.8);
            run(w, 0.4);
            note(`${name} in a block: cells fallen in 0.4 s`, row(w, type) - 29.5);
            if (type === T.MOLTEN_METAL) continue;
            run(w, 5);
            note(`${name}: height after 5 s`, 150 - row(w, type));
            note(`${name}: spread after 5 s`, spread(w, type));
        }
        for (const [name, type] of [['lava', T.LAVA], ['molten metal', T.MOLTEN_METAL]]) {
            const w = make();
            box(w, 0, 110, 200, 40, T.STONE);
            box(w, 60, 80, 80, 30, type);
            run(w, 4);
            note(`${name} on stone: degrees after 4 s`, heat(w, type));
            note(`${name} on stone: still liquid after 4 s`, w.count(type));
        }
        {
            const w = make();
            box(w, 20, 70, 160, 10, T.STEEL);
            for (let y = 70; y < 80; y++) for (let x = 20; x < 40; x++) { w.temp[y * 200 + x] = 1200; w.markWarm(x, y); }
            run(w, 5);
            let sum = 0;
            for (let y = 70; y < 80; y++) sum += w.temp[y * 200 + 90];
            note('steel bar: degrees 50 cells from the hot end after 5 s', sum / 10);
        }
        for (const [name, type, fire] of [['wood', T.WOOD, 90], ['oil', T.OIL, 30]]) {
            const w = make();
            box(w, 60, 130, 60, 20, type);
            for (let t = 0; t < fire; t++) { for (let x = 60; x < 120; x++) if (w.cells[129 * 200 + x] === T.EMPTY) w.paint(129 * 200 + x, x, 129, T.FIRE); step(w); step(w); }
            note(`${name}: seconds it burns`, secondsUntil(w, v => !burns(v)));
        }
        {
            const w = make();
            box(w, 40, 90, 120, 60, T.WOOD);
            box(w, 80, 70, 40, 20, T.NANOBOT);
            const before = w.count(T.WOOD);
            note('swarm on wood: seconds until it is gone', secondsUntil(w, v => v.count(T.NANOBOT) === 0));
            note('swarm on wood: wood it takes away', before - w.count(T.WOOD));
        }
        {
            const w = make();
            box(w, 60, 50, 80, 50, T.NANOBOT);
            run(w, 1.4);
            note('swarm alone: first explosion, seconds', 1.4 + secondsUntil(w, v => v.count(T.NANOBOT) < 3900));
            note('swarm alone: seconds from there until it is gone', secondsUntil(w, v => v.count(T.NANOBOT) === 0));
        }
        {
            const w = make();
            box(w, 60, 90, 80, 50, T.STEAM);
            run(w, 1.5);
            note('steam: how high it is after 1.5 s', 150 - row(w, T.STEAM));
            note('steam: seconds until it is gone', 1.5 + secondsUntil(w, v => v.count(T.STEAM) === 0));
        }
    }
    return got;
}

const stats = list => {
    const mean = list.reduce((a, b) => a + b) / list.length;
    return { mean, error2: list.reduce((a, b) => a + (b - mean) ** 2, 0) / (list.length - 1) / list.length };
};
if (!isMainThread) {
    parentPort.postMessage(await measure(workerData.root, workerData.firstSeed));
} else {
    // Both at once. Nothing here is timed, so they can't disturb each other.
    const inWorker = (root, firstSeed) => new Promise((resolve, reject) => {
        const worker = new Worker(new URL(import.meta.url), { workerData: { root, firstSeed } });
        worker.once('message', resolve);
        worker.once('error', reject);
    });
    const [now, was] = await Promise.all([inWorker(here, 1), inWorker(other, 1001)]);
    let changed = 0;
    console.log('what'.padEnd(56), 'other'.padStart(8), 'this'.padStart(8), ' change');
    for (const name of Object.keys(was)) {
        const a = stats(was[name]), b = stats(now[name]), off = b.mean - a.mean, share = off === 0 ? 0 : off / Math.abs(a.mean);
        // Written so that NaN, from a material that is all gone, counts as changed.
        const same = Math.abs(share) <= 0.01 || Math.abs(off) <= 4 * Math.sqrt(a.error2 + b.error2);
        if (!same) changed++;
        console.log(name.padEnd(56), a.mean.toFixed(2).padStart(8), b.mean.toFixed(2).padStart(8), `${(share * 100).toFixed(1).padStart(6)}%`, same ? '' : 'CHANGED');
    }
    console.log(changed ? `${changed} changed` : 'All the same, as far as chance lets us see');
    process.exit(changed ? 1 : 0);
}
