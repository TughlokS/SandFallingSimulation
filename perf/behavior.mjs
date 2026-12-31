// Does this copy of the game still behave like another one? Runs the same small scenes in both,
// with other random numbers each time, and compares what comes out:
//
//   git worktree add ../baseline 7fc2e94
//   node perf/behavior.mjs ../baseline          everything, about a minute on four cores
//   node perf/behavior.mjs ../baseline fires    only one part: falling, others, fires or swarms
//
// CHANGED means that the difference is more than 1% and more than chance explains, or that
// there was nothing left to measure. Exits with 1 then.

import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';

// Fires and swarms depend on chance far more than the rest, so they get more runs.
const RUNS = { falling: 24, others: 24, fires: 96, swarms: 96 };
const JOB = { falling: 4, others: 12, fires: 12, swarms: 24 }; // runs one worker does in one go
const here = path.join(import.meta.dirname, '..'), [other, only] = process.argv.slice(2);
if (isMainThread && (!other || (only && !RUNS[only]))) { console.log(`Usage: node perf/behavior.mjs <folder of the other copy> [${Object.keys(RUNS).join(' | ')}]`); process.exit(1); }

async function measure(root, part, firstSeed, runs) {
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

    const got = {}, note = (name, value) => (got[name] ??= []).push(value);
    const parts = { falling, others, fires, swarms };
    for (let k = 0; k < runs; k++) parts[part]((width, height) => new World(width, height, (firstSeed + k) * 7919));
    return got;

    // Loose grains in a deep shaft, so that all of them get to their top speed.
    function falling(make) {
        for (const ticks of [1, 2]) for (let type = 0; type < MAX_FALL.length; type++) {
            if (MAX_FALL[type] === 0) continue;
            const w = make(64, 960), name = `${BY_ID[type].label}, ${ticks === 1 ? '1 tick' : '2 ticks'} a step`;
            box(w, 0, 0, 64, 20, type, 0.05);
            const start = row(w, type);
            run(w, 0.4, ticks);
            note(`${name}: cells fallen in 0.4 s`, row(w, type) - start);
            run(w, 0.6, ticks);
            const early = row(w, type);
            run(w, 0.4, ticks);
            note(`${name}: top speed, cells a second`, (row(w, type) - early) / 0.4);
        }
    }

    function others(make) {
        for (const [name, type] of [['sand', T.SAND], ['water', T.WATER], ['molten metal', T.MOLTEN_METAL]]) {
            const w = make(200, 150);
            box(w, 70, 10, 60, 40, type, 0.8);
            run(w, 0.4);
            note(`${name} in a block: cells fallen in 0.4 s`, row(w, type) - 29.5);
            if (type === T.MOLTEN_METAL) continue;
            run(w, 5);
            note(`${name}: height after 5 s`, 150 - row(w, type));
            note(`${name}: spread after 5 s`, spread(w, type));
        }
        for (const [name, type] of [['lava', T.LAVA], ['molten metal', T.MOLTEN_METAL]]) {
            const w = make(200, 150);
            box(w, 0, 110, 200, 40, T.STONE);
            box(w, 60, 80, 80, 30, type);
            run(w, 4);
            note(`${name} on stone: degrees after 4 s`, heat(w, type));
            note(`${name} on stone: still liquid after 4 s`, w.count(type));
        }
        {
            const w = make(200, 150);
            box(w, 20, 70, 160, 10, T.STEEL);
            for (let y = 70; y < 80; y++) for (let x = 20; x < 40; x++) { w.temp[y * 200 + x] = 1200; w.markWarm(x, y); }
            run(w, 5);
            let sum = 0;
            for (let y = 70; y < 80; y++) sum += w.temp[y * 200 + 90];
            note('steel bar: degrees 50 cells from the hot end after 5 s', sum / 10);
        }
        {
            const w = make(200, 150);
            box(w, 60, 50, 80, 50, T.NANOBOT);
            run(w, 1.4);
            note('swarm alone: first explosion, seconds', 1.4 + secondsUntil(w, v => v.count(T.NANOBOT) < 3900));
            note('swarm alone: seconds from there until it is gone', secondsUntil(w, v => v.count(T.NANOBOT) === 0));
        }
        {
            const w = make(200, 150);
            box(w, 60, 90, 80, 50, T.STEAM);
            run(w, 1.5);
            note('steam: how high it is after 1.5 s', 150 - row(w, T.STEAM));
            note('steam: seconds until it is gone', 1.5 + secondsUntil(w, v => v.count(T.STEAM) === 0));
        }
    }

    // A block of wood, and oil in a bowl of stone, both lit all along the top. When the last ember
    // dies is mostly luck. How long one piece burns, and when 90% of the burning is done, is not.
    function fires(make) {
        for (const ticks of [1, 2]) for (const [name, type, lit] of [['wood', T.WOOD, 1.5], ['oil', T.OIL, 1]]) {
            const w = make(100, 70), surface = 49 * 100, was = new Uint8Array(w.size), burned = [];
            box(w, 0, 50, 100, 20, type === T.OIL ? T.STONE : T.EMPTY);
            box(w, 20, 50, 60, type === T.OIL ? 8 : 20, type);
            const before = w.count(type);
            let started = 0, all = 0, now = 1;
            for (let t = 0; t < 60 * 60 && (t < lit * 60 || now > 0 || w.count(T.FIRE) > 0); t++) {
                if (t < lit * 60) for (let x = 20; x < 80; x++) if (w.cells[surface + x] === T.EMPTY) w.paint(surface + x, x, 49, T.FIRE);
                run(w, 1 / 60, ticks);
                now = 0;
                for (let i = 0; i < w.size; i++) {
                    const on = BURNS[w.cells[i]] !== 0 && w.life[i] > 0 ? 1 : 0;
                    started += on & ~was[i];
                    now += was[i] = on;
                }
                burned.push(all += now);
            }
            const line = `${name} on fire, ${ticks === 1 ? '1 tick' : '2 ticks'} a step`;
            // Oil flows, so count what is gone. Wood stays, so count what lit, also when it went out again.
            note(`${line}: seconds a piece burns`, all / 60 / (type === T.OIL ? before - w.count(type) : started));
            note(`${line}: seconds until 90% is over`, (burned.findIndex(n => n >= 0.9 * all) + 1) / 60);
            note(`${line}: seconds until all is over`, burned.length / 60);
            note(`${line}: pieces gone`, before - w.count(type));
        }
        // How fast a fire runs along a plank that is lit at one end.
        for (const ticks of [1, 2]) {
            const w = make(200, 50), caught = new Uint8Array(w.size);
            box(w, 10, 30, 180, 4, T.WOOD);
            let early = 0, all = 0;
            for (let t = 0; t < 20 * 60; t++) {
                if (t < 90) for (let x = 10; x < 30; x++) if (w.cells[29 * 200 + x] === T.EMPTY) w.paint(29 * 200 + x, x, 29, T.FIRE);
                run(w, 1 / 60, ticks);
                for (let i = 0; i < w.size; i++) if (caught[i] === 0 && w.cells[i] === T.WOOD && w.life[i] > 0) { caught[i] = 1; all++; }
                if (t === 8 * 60 - 1) early = all;
            }
            note(`plank, ${ticks === 1 ? '1 tick' : '2 ticks'} a step: pieces that catch fire a second`, (all - early) / 12);
        }
    }

    // A swarm all over the top of a wide block, so that luck with a few bots doesn't matter.
    function swarms(make) {
        for (const ticks of [1, 2]) {
            const w = make(120, 80), line = `swarm on wood, ${ticks === 1 ? '1 tick' : '2 ticks'} a step`;
            box(w, 0, 30, 120, 50, T.WOOD);
            box(w, 0, 24, 120, 6, T.NANOBOT);
            const before = w.count(T.WOOD);
            let bots = 0;
            for (let t = 1; t <= 120; t++) {
                run(w, 1 / 60, ticks);
                bots += w.count(T.NANOBOT);
                if (t === 30 || t === 60 || t === 120) note(`${line}: wood gone after ${t / 60} s`, before - w.count(T.WOOD));
            }
            note(`${line}: bots, mean over 2 s`, bots / 120);
        }
    }
}

const stats = list => {
    const mean = list.reduce((a, b) => a + b) / list.length;
    return { mean, error2: list.reduce((a, b) => a + (b - mean) ** 2, 0) / (list.length - 1) / list.length };
};
if (!isMainThread) {
    parentPort.on('message', async ([root, part, firstSeed, runs]) => parentPort.postMessage(await measure(root, part, firstSeed, runs)));
} else {
    // Every core takes jobs until none are left. Nothing here is timed, so they can't disturb each other.
    const got = [{}, {}], jobs = [];
    for (const part of only ? [only] : Object.keys(RUNS)) for (let k = 0; k < RUNS[part]; k += JOB[part]) {
        [here, other].forEach((root, copy) => jobs.push({ copy, at: jobs.length, work: [root, part, (copy ? 1001 : 1) + k, Math.min(JOB[part], RUNS[part] - k)] }));
    }
    const results = [], todo = jobs.toReversed();
    await Promise.all(Array.from({ length: Math.min(jobs.length, os.availableParallelism()) }, () => new Promise((resolve, reject) => {
        const worker = new Worker(new URL(import.meta.url));
        let job;
        const next = () => { job = todo.pop(); if (job) worker.postMessage(job.work); else { worker.terminate(); resolve(); } };
        worker.on('message', result => { results[job.at] = result; next(); });
        worker.once('error', reject);
        next();
    })));
    jobs.forEach(({ copy, at }) => { for (const [name, values] of Object.entries(results[at])) (got[copy][name] ??= []).push(...values); });
    const [now, was] = got;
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
