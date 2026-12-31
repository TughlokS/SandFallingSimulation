// Which functions take the time in one full screen:
//
//   node perf/profile.mjs "nano bots, packed"

import path from 'node:path';
import { Session } from 'node:inspector/promises';
import { SCENES, W, H } from './scenes.js';
import { World } from '../src/sim/world.js';
import { step } from '../src/sim/step.js';
import { BY_KEY } from '../src/elements.js';

const name = process.argv[2];
if (!SCENES[name]) { console.log(`Pick one of: ${Object.keys(SCENES).join(' / ')}`); process.exit(1); }
const w = new World(W, H, 5);
SCENES[name](w, key => BY_KEY[key].id);
for (let i = 0; i < 8; i++) step(w);

const session = new Session();
session.connect();
await session.post('Profiler.enable');
await session.post('Profiler.setSamplingInterval', { interval: 250 });
await session.post('Profiler.start');
for (let i = 0; i < 40; i++) step(w);
const { profile } = await session.post('Profiler.stop');

const nodes = new Map(profile.nodes.map(n => [n.id, n.callFrame])), spent = new Map();
let total = 0;
profile.samples.forEach((id, k) => {
    const { functionName, url } = nodes.get(id), where = `${functionName || '(other)'} ${url ? path.basename(url) : ''}`;
    spent.set(where, (spent.get(where) ?? 0) + profile.timeDeltas[k]);
    total += profile.timeDeltas[k];
});
for (const [where, time] of [...spent].sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log(`${(time / total * 100).toFixed(1).padStart(5)}%  ${where}`);
