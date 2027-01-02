// What a clash costs, in milliseconds per tick:
//
//   node perf/clash.mjs
//
// Only the referee so far. Every jet is traced and every place is judged anew in each tick, as
// in the game. Exits with 1 when five jets on a large screen take longer than the plan allows.

import { World } from '../src/sim/world.js';
import { judge } from '../src/sim/referee.js';
import { SETUPS, linesOf, numbers, randomJets } from './clash-setups.js';

const MOST_MS = 0.15, TICKS = 2000;

// jetsAt gives the jets of each tick.
function time(name, jetsAt) {
    const w = new World(1720, 650, 1), ticks = Array.from({ length: TICKS }, (_, t) => jetsAt(t)), times = [];
    let places = 0;
    for (const warm of [true, false]) for (const jets of ticks) {
        const start = performance.now(), found = judge(linesOf(w, jets), w);
        if (warm) continue; // the first time around, the code isn't compiled yet
        times.push(performance.now() - start);
        places += found.length;
    }
    times.sort((a, b) => a - b);
    const median = times[TICKS >> 1];
    console.log(`${name.padEnd(36)} ${median.toFixed(3)} ms, slowest 1% ${times[Math.floor(TICKS * 0.99)].toFixed(3)} ms, ${(places / TICKS).toFixed(1)} places`);
    return median;
}

// A fixed setup, whose jets sway a little, so that no tick is like the one before.
for (const name of ['lava against water', 'four jets in one point', 'five on a large screen']) {
    time(name, t => SETUPS[name].jets.map((jet, i) => ({ ...jet, angle: jet.angle + 0.05 * Math.sin(t / 50 + i) })));
}
const rand = numbers(8), median = time('any five jets, others in every tick', () => randomJets(rand, 5, 860, 325));
console.log(median > MOST_MS ? `Too slow: any five may take ${MOST_MS} ms` : `Any five stay under ${MOST_MS} ms`);
process.exitCode = median > MOST_MS ? 1 : 0;
