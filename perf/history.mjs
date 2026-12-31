// Times what rewind and undo cost, in Node, for one or more copies of the game:
//
//   node perf/history.mjs                      this copy
//   node perf/history.mjs . ../baseline nano   this copy and another, scenes with "nano" in their name
//
// "rewind" saves a frame after two ticks. "undo" copies the scene when a stroke starts, and
// "again" when the next one starts and only one dab was drawn in between. Every number is the
// best of three processes, and "rewind" is the median of five frames in each.

import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SCENES, W, H } from './scenes.js';

const [first, root, name] = process.argv.slice(2);
if (first === '--one') {
    const load = file => import(pathToFileURL(path.join(root, 'src', file)));
    const { World } = await load('sim/world.js'), { step } = await load('sim/step.js'), { BY_KEY } = await load('elements.js');
    const { Playback } = await load('history/playback.js'), { UndoHistory } = await load('history/undo.js'), { stamp } = await load('input/tools.js');
    const time = work => { const start = performance.now(); work(); return performance.now() - start; };
    const w = new World(W, H, 5);
    SCENES[name](w, key => BY_KEY[key].id);
    const playback = new Playback(w), undo = new UndoHistory(w), rewind = [];
    playback.buffer.fill(0); // the first use of memory is slow, and in the game that is over after a moment
    for (let i = 0; i < 8; i++) {
        step(w, 2);
        const took = time(() => playback.save());
        if (i > 2) rewind.push(took);
    }
    // The first copies are only there to warm up the code.
    for (let i = 0; i < 2; i++) { undo.record(); w.wakeAll(); }
    step(w, 2);
    playback.save();
    const copy = time(() => undo.record());
    // Nothing moves from here, like in a scene at rest.
    w.nextAwake.fill(0);
    w.warm.fill(0);
    undo.record();
    stamp(w, 400, 300, 20, BY_KEY.stone.id);
    const again = time(() => undo.record());
    console.log([rewind.sort((a, b) => a - b)[2], copy, again].join(' '));
} else {
    const args = process.argv.slice(2), roots = args.filter(a => existsSync(path.join(a, 'src'))), only = args.find(a => !roots.includes(a)) ?? '';
    if (!roots.length) roots.push(path.join(import.meta.dirname, '..'));
    for (const scene of Object.keys(SCENES).filter(s => s.includes(only))) {
        const best = roots.map(() => [Infinity, Infinity, Infinity]);
        for (let round = 0; round < 3; round++) roots.forEach((r, k) => {
            const got = execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--one', path.resolve(r), scene], { encoding: 'utf8' }).split(' ').map(Number);
            best[k] = best[k].map((v, t) => Math.min(v, got[t]));
        });
        best.forEach(([rewind, copy, again], k) => console.log(`${(k ? '' : scene).padEnd(26)} rewind ${rewind.toFixed(1).padStart(5)}   undo ${copy.toFixed(1).padStart(5)}   again ${again.toFixed(1).padStart(5)}   ${roots[k]}`));
    }
}
