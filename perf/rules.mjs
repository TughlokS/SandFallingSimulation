// Times only the moving of the grains, in Node, for one or more copies of the game:
//
//   node perf/rules.mjs                      this copy
//   node perf/rules.mjs . ../baseline nano   this copy and another, scenes with "nano" in their name
//
// Every number is the best of three processes, because machines are noisy. "one tick" is a mean
// over 16 ticks, "two at once" is a mean over 8 steps that cover two ticks each.

import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SCENES, W, H } from './scenes.js';

const [first, root, name] = process.argv.slice(2);
if (first === '--one') {
    const load = file => import(pathToFileURL(path.join(root, 'src', file)));
    const { World } = await load('sim/world.js'), { step } = await load('sim/step.js'), { BY_KEY } = await load('elements.js');
    const times = [1, 2].map(ticks => {
        const w = new World(W, H, 5);
        SCENES[name](w, key => BY_KEY[key].id);
        for (let i = 0; i < 8; i += ticks) step(w, ticks);
        const start = performance.now(), steps = 16 / ticks;
        for (let i = 0; i < steps; i++) step(w, ticks);
        return (performance.now() - start) / steps;
    });
    console.log(times.join(' '));
} else {
    const args = process.argv.slice(2), roots = args.filter(a => existsSync(path.join(a, 'src'))), only = args.find(a => !roots.includes(a)) ?? '';
    if (!roots.length) roots.push(path.join(import.meta.dirname, '..'));
    for (const scene of Object.keys(SCENES).filter(s => s.includes(only))) {
        const best = roots.map(() => [Infinity, Infinity]);
        for (let round = 0; round < 3; round++) roots.forEach((r, k) => {
            const got = execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--one', path.resolve(r), scene], { encoding: 'utf8' }).split(' ').map(Number);
            best[k] = best[k].map((v, t) => Math.min(v, got[t]));
        });
        best.forEach(([one, two], k) => console.log(`${(k ? '' : scene).padEnd(26)} one tick ${one.toFixed(1).padStart(6)}   two at once ${two.toFixed(1).padStart(6)}   ${roots[k]}`));
    }
}
