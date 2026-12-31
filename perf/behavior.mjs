// Does this copy of the game still behave like another one? Runs the same small scenes in both,
// with other random numbers each time, and compares what comes out:
//
//   git worktree add ../baseline bd88b0f
//   node perf/behavior.mjs ../baseline          everything, about a minute on four cores,
//                                               and up to twice that when something looks changed
//   node perf/behavior.mjs ../baseline fires    only one part: falling, rules, others, fires or swarms
//
// CHANGED means that the difference is more than 1% and more than chance explains, or that
// there was nothing left to measure. Exits with 1 then.

import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';

// Fires and swarms depend on chance far more than the rest, so they get more runs.
const RUNS = { falling: 24, rules: 24, others: 24, fires: 96, swarms: 96 };
const JOB = { falling: 4, rules: 4, others: 12, fires: 6, swarms: 12 }; // runs one worker does in one go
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
    const parts = { falling, rules, others, fires, swarms };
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

    // One small scene for each rule that moves something or passes heat on, looked at while that rule
    // still decides how far it has come. Later everything lies at rest and looks the same.
    function rules(make) {
        for (const ticks of [1, 2]) {
            const say = (what, value) => note(`${what}, ${ticks === 1 ? '1 tick' : '2 ticks'}`, value);
            const warm = (w, x0, y0, width, height, degrees) => {
                for (let y = y0; y < y0 + height; y++) for (let x = x0; x < x0 + width; x++) { w.temp[y * w.width + x] = degrees; w.markWarm(x, y); }
            };
            const column = (w, type) => { let n = 0, sum = 0; each(w, type, x => { n++; sum += x; }); return sum / n; };
            let w = make(200, 50);
            box(w, 0, 10, 40, 40, T.WATER);
            run(w, 0.5, ticks);
            say('dam break: how far the water is after 0.5 s', column(w, T.WATER));
            say('dam break: how high it still is', 50 - row(w, T.WATER));
            w = make(60, 60);
            box(w, 0, 10, 60, 10, T.WATER);
            box(w, 0, 20, 60, 40, T.OIL);
            run(w, 0.5, ticks);
            say('water sinking in oil: depth after 0.5 s', row(w, T.WATER) - 14.5);
            // Drops that already shoot sideways.
            w = make(300, 60);
            box(w, 10, 5, 40, 10, T.WATER, 0.05);
            for (let i = 0; i < w.size; i++) if (w.cells[i] === T.WATER) w.vx[i] = 64;
            const from = column(w, T.WATER);
            run(w, 0.25, ticks);
            say('water thrown sideways: cells it got in 0.25 s', column(w, T.WATER) - from);
            for (const [name, type] of [['lava', T.LAVA], ['molten metal', T.MOLTEN_METAL]]) {
                w = make(300, 60);
                box(w, 130, 20, 40, 40, type);
                run(w, 0.6, ticks);
                say(`heap of ${name}: spread after 0.6 s`, spread(w, type));
                // A tank with a hole in its floor. How fast it drains shows how it flows when nothing pushes.
                w = make(120, 60);
                box(w, 0, 20, 57, 4, T.STONE);
                box(w, 63, 20, 57, 4, T.STONE);
                box(w, 0, 12, 120, 8, type);
                run(w, 1.5, ticks);
                let through = 0;
                each(w, type, (x, y) => { if (y > 23) through++; });
                say(`tank of ${name} with a hole: through after 1.5 s`, through);
            }
            // A little sludge on many small shelves creeps to their edges.
            w = make(400, 40);
            for (let x = 0; x < 400; x += 20) { box(w, x + 5, 20, 10, 2, T.STONE); box(w, x + 8, 19, 4, 1, T.SLUDGE); }
            run(w, 0.25, ticks);
            let stays = 0;
            each(w, T.SLUDGE, (x, y) => { if (y === 19) stays++; });
            say('sludge on shelves: still there after 0.25 s', stays);
            w = make(200, 50);
            box(w, 0, 40, 200, 10, T.LAVA);
            let flames = 0;
            for (let t = 0; t < 120; t++) { run(w, 1 / 60, ticks); flames += w.count(T.FIRE); }
            say('lava pool: flames, mean over 2 s', flames / 120);
            for (const [name, type] of [['smoke', T.SMOKE], ['steam', T.STEAM], ['nitrogen', T.NITROGEN]]) {
                w = make(200, 150);
                const y0 = type === T.NITROGEN ? 10 : 120;
                box(w, 80, y0, 40, 20, type, 0.3);
                const start = row(w, type);
                run(w, 0.8, ticks);
                say(`cloud of ${name}: rows it moved in 0.8 s`, Math.abs(row(w, type) - start));
                say(`cloud of ${name}: spread after 0.8 s`, spread(w, type));
            }
            w = make(300, 40);
            box(w, 130, 20, 40, 20, T.NITROGEN);
            run(w, 2, ticks);
            say('nitrogen on the floor: spread after 2 s', spread(w, T.NITROGEN));
            w = make(400, 40);
            box(w, 0, 0, 400, 4, T.STONE);
            box(w, 0, 4, 400, 16, T.STEAM);
            run(w, 1, ticks);
            say('steam under a roof: drops after 1 s', w.count(T.WATER));
            for (const [name, type] of [['stone', T.STONE], ['wood', T.WOOD]]) {
                w = make(100, 50);
                box(w, 0, 20, 100, 30, type);
                box(w, 0, 10, 100, 10, T.ACID);
                const before = w.count(type);
                run(w, 1, ticks);
                say(`acid on ${name}: eaten after 1 s`, before - w.count(type));
            }
            for (const [name, type, seconds] of [['water', T.WATER, 0.5], ['gravel', T.GRAVEL, 2]]) {
                w = make(60, 60);
                box(w, 0, 20, 60, 40, type);
                box(w, 0, 15, 60, 5, T.SAND);
                run(w, seconds, ticks);
                const deep = w.cells.reduce((sum, t, i) => t === T.SAND || t === T.WET_SAND ? [sum[0] + 1, sum[1] + ((i / 60) | 0)] : sum, [0, 0]);
                say(`sand sinking in ${name}: depth after ${seconds} s`, deep[1] / deep[0] - 17);
            }
            w = make(60, 60);
            box(w, 0, 30, 60, 30, T.SAND);
            box(w, 0, 20, 60, 10, T.WATER);
            run(w, 1.5, ticks);
            say('water on sand: wet sand after 1.5 s', w.count(T.WET_SAND));
            // Heat inside one material, and from one into another.
            w = make(80, 40);
            box(w, 0, 0, 80, 40, T.STONE);
            warm(w, 0, 0, 40, 40, 600);
            run(w, 2, ticks);
            let sum = 0;
            for (let y = 0; y < 40; y++) for (let x = 40; x < 80; x++) sum += w.temp[y * 80 + x] - 20;
            say('hot stone: heat in the cold half after 2 s', sum / 1600);
            w = make(60, 40);
            box(w, 0, 30, 60, 10, T.STONE);
            box(w, 0, 20, 60, 10, T.GRAVEL);
            warm(w, 0, 30, 60, 10, 600);
            run(w, 2, ticks);
            say('gravel on hot stone: degrees after 2 s', heat(w, T.GRAVEL));
            w = make(60, 40);
            box(w, 0, 30, 60, 10, T.STEEL);
            box(w, 0, 20, 60, 10, T.ICE);
            warm(w, 0, 30, 60, 10, 600);
            run(w, 2, ticks);
            say('ice on hot steel: ice left after 2 s', w.count(T.ICE));
            w = make(120, 80);
            box(w, 56, 36, 8, 8, T.NANOBOT);
            run(w, 1.4, ticks);
            say('a few bots: spread after 1.4 s', spread(w, T.NANOBOT));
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
                for (let i = 30 * 200; i < 34 * 200; i++) if (caught[i] === 0 && w.cells[i] === T.WOOD && w.life[i] > 0) { caught[i] = 1; all++; }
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
    const compare = name => {
        const a = stats(was[name]), b = stats(now[name]), off = b.mean - a.mean, share = off === 0 ? 0 : off / Math.abs(a.mean);
        // Written so that NaN, from a material that is all gone, counts as changed.
        return { a, b, share, same: Math.abs(share) <= 0.01 || Math.abs(off) <= 4 * Math.sqrt(a.error2 + b.error2) };
    };
    const [now, was] = [{}, {}], partOf = {};
    for (const part of only ? [only] : Object.keys(RUNS)) partOf[part] = [];
    await collect(Object.keys(partOf), 0);
    // With this many lines, one looks changed by luck now and then. More runs with new random
    // numbers settle it: luck evens out, and a real change only gets clearer.
    const again = Object.keys(partOf).filter(part => partOf[part].some(name => !compare(name).same));
    if (again.length) await collect(again, 500);

    // Every core takes jobs until none are left. Nothing here is timed, so they can't disturb each other.
    async function collect(parts, seeds) {
        const jobs = [];
        for (const part of parts) for (let k = 0; k < RUNS[part]; k += JOB[part]) {
            [here, other].forEach((root, copy) => jobs.push({ part, copy, at: jobs.length, work: [root, part, (copy ? 1001 : 1) + seeds + k, Math.min(JOB[part], RUNS[part] - k)] }));
        }
        // The fires take longest, so they go first.
        const results = [], todo = jobs.toSorted((a, b) => (a.part === 'fires') - (b.part === 'fires'));
        await Promise.all(Array.from({ length: Math.min(jobs.length, os.availableParallelism()) }, () => new Promise((resolve, reject) => {
            const worker = new Worker(new URL(import.meta.url));
            let job;
            const next = () => { job = todo.pop(); if (job) worker.postMessage(job.work); else { worker.terminate(); resolve(); } };
            worker.on('message', result => { results[job.at] = result; next(); });
            worker.once('error', reject);
            next();
        })));
        for (const { part, copy, at } of jobs) for (const [name, values] of Object.entries(results[at])) {
            if (!partOf[part].includes(name)) partOf[part].push(name);
            ((copy ? was : now)[name] ??= []).push(...values);
        }
    }

    let changed = 0;
    console.log('what'.padEnd(56), 'other'.padStart(8), 'this'.padStart(8), ' change');
    for (const name of Object.keys(was)) {
        const { a, b, share, same } = compare(name);
        if (!same) changed++;
        console.log(name.padEnd(56), a.mean.toFixed(2).padStart(8), b.mean.toFixed(2).padStart(8), `${(share * 100).toFixed(1).padStart(6)}%`, same ? '' : 'CHANGED');
    }
    console.log(changed ? `${changed} changed` : 'All the same, as far as chance lets us see');
    process.exit(changed ? 1 : 0);
}
