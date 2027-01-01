// Do sand and water fall as far with several cores as with one? Small worlds never use more than
// one, so these are wide.
//
//   node perf/cores.mjs                     this copy, one core against four
//   node perf/cores.mjs 3                   one core against three
//   node perf/cores.mjs 1 ../baseline       another copy on one core against this one on one core
//
// Prints how much further or less far things fell, and how sure that is: twice the standard
// error. It is TOO FAR OFF when the difference could be 0.9% or more, so that 1% can't slip
// through by luck. LOST means that particles vanished or came out of nothing. Exits with 1 then.
// Takes a minute or two.

import os from 'node:os';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';

const here = path.join(import.meta.dirname, '..'), args = process.argv.slice(2);
const other = args.find(a => existsSync(path.join(a, 'src'))) ?? here, cores = Number(args.find(a => /^\d+$/.test(a)) ?? 4);
const RUNS = 6, MOST = 0.009;
// Packed sand that falls two ticks a step comes loose in lumps, so that takes many more runs.
const LUMPY = ['block', 'landing'], LUMPY_RUNS = 30, LUMPY_UNTIL = 0.6;
const SCENES = ['loose', 'block', 'landing', 'sinking'];

async function measure(root, n, scene, ticks, seed, isLumpy) {
    const load = file => import(pathToFileURL(path.join(path.resolve(root), file)));
    const { World } = await load('src/sim/world.js'), { step } = await load('src/sim/step.js'), { TYPE: T } = await load('src/elements.js');
    const got = [];
    for (const type of scene === 'sinking' || isLumpy ? [T.SAND] : [T.SAND, T.WATER]) {
        const name = type === T.SAND ? 'sand' : 'water', w = new World(1280, scene === 'landing' ? 500 : 400, seed * 7919, n > 1);
        const crew = n > 1 ? await (await load('perf/node-crew.mjs')).hire(w, n) : null;
        const box = (x0, y0, x1, y1, t, share) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (w.rand() < share) w.paint(y * w.width + x, x, y, t); };
        const look = () => { let count = 0, rows = 0; for (let i = 0; i < w.size; i++) if (w.cells[i] === type || (type === T.SAND && w.cells[i] === T.WET_SAND)) { count++; rows += (i / w.width) | 0; } return { count, row: rows / count }; };
        const run = seconds => { for (let k = Math.round(seconds * 120 / ticks); k > 0; k--) step(w, ticks); };
        let times;
        if (scene === 'loose') { box(0, 0, 1280, 60, type, 0.05); times = [0.4, 0.7]; }
        else if (scene === 'block') { box(0, 0, 1280, 150, type, 0.8); times = [0.3, 0.6]; }
        // Falls on a table, runs off its sides and lands on the floor.
        else if (scene === 'landing') { box(500, 350, 800, 400, T.STONE, 1); box(300, 30, 1000, 200, type, 0.8); times = [0.6, 1.2, 2.4]; }
        else { box(0, 200, 1280, 400, T.WATER, 1); box(0, 180, 1280, 200, type, 0.5); times = [0.5, 1]; }
        if (isLumpy) times = times.filter(at => at <= LUMPY_UNTIL);
        const start = look();
        let past = 0;
        for (const at of times) {
            run(at - past);
            past = at;
            const now = look();
            got.push({ name: `${name}, ${{ loose: 'a few grains', block: 'a wide block', landing: 'onto a table and off it', sinking: 'sinking in water' }[scene]}, ${ticks === 1 ? '1 tick ' : '2 ticks'}, after ${at} s`, value: now.row - start.row, lost: start.count - now.count });
        }
        crew?.dismiss();
    }
    return got;
}

if (!isMainThread) {
    parentPort.on('message', async work => parentPort.postMessage(await measure(...work)));
} else {
    const was = new Map(), now = new Map(), lost = new Set();
    const runs = (length, ...job) => Array.from({ length }, (_, k) => [...job, k]);
    const jobs = (root, n, seeds) => [
        ...SCENES.flatMap(scene => [1, 2].flatMap(ticks => runs(RUNS, scene, ticks, false))),
        ...LUMPY.flatMap(scene => runs(LUMPY_RUNS, scene, 2, true)),
    ].map(([scene, ticks, isLumpy, k]) => [root, n, scene, ticks, seeds + k + (isLumpy ? RUNS : 0), isLumpy]);
    // Several cores for one world leave none for a second one, so those worlds take turns.
    await collect(jobs(other, 1, 1), was, os.availableParallelism());
    await collect(jobs(here, cores, 101), now, cores > 1 ? 1 : os.availableParallelism());

    async function collect(todo, into, together) {
        await Promise.all(Array.from({ length: together }, () => new Promise((resolve, reject) => {
            const worker = new Worker(new URL(import.meta.url), { argv: args });
            const next = () => { const job = todo.shift(); if (job) worker.postMessage(job); else { worker.terminate(); resolve(); } };
            worker.on('message', results => {
                for (const { name, value, lost: gone } of results) {
                    into.set(name, [...into.get(name) ?? [], value]);
                    if (gone !== 0) lost.add(`${name}: ${gone}`);
                }
                next();
            });
            worker.once('error', reject);
            next();
        })));
    }

    const stats = list => {
        const mean = list.reduce((a, b) => a + b) / list.length;
        return { mean, error2: list.reduce((a, b) => a + (b - mean) ** 2, 0) / (list.length - 1) / list.length };
    };
    let bad = 0;
    console.log('cells fallen'.padEnd(58), other === here ? 'one core' : '   other', cores > 1 ? `${cores} cores` : '   this', ' difference');
    for (const [name, values] of [...was].sort(([a], [b]) => a < b ? -1 : 1)) {
        const a = stats(values), b = stats(now.get(name)), share = b.mean / a.mean - 1, unsure = 2 * Math.sqrt(a.error2 + b.error2) / a.mean;
        const off = !(Math.abs(share) + unsure < MOST);
        if (off) bad++;
        console.log(name.padEnd(58), a.mean.toFixed(2).padStart(8), b.mean.toFixed(2).padStart(7), `${(share * 100).toFixed(2).padStart(6)}% ±${(unsure * 100).toFixed(2)}`, off ? 'TOO FAR OFF' : '');
    }
    for (const line of lost) console.log('LOST', line);
    console.log(bad || lost.size ? `${bad} too far off, ${lost.size} with particles lost` : 'All fell equally far, well within 1%, and nothing got lost');
    process.exit(bad || lost.size ? 1 : 0);
}
