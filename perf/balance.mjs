// Is there a jet that nothing beats, or that beats nothing? Plays every pair of ordinary
// materials in 30 setups with equal force, by the formulas in src/sim/clash-power.js:
//
//   node perf/balance.mjs
//
// Smoke loses to all, as planned. Exits with 1 when another jet wins or loses everything.

import { fileURLToPath } from 'node:url';
import { ELEMENTS } from '../src/elements.js';
import { cardOf, reactAll, meetAt } from '../src/sim/clash-power.js';

// Force, and how many cells apart. Gentle jets don't get far.
const SETUPS = [[0.25, [30, 60]], [0.5, [60, 120]], [0.75, [100, 200, 400]], [1, [100, 200, 400]]];
const SPREADS = [0, 0.5, 1]; // a line, as it is, and a fan
const EVEN = 0.02; // of the way, to each side of the middle
const JETS = ELEMENTS.filter(e => e.shot?.mass > 0); // all but lightning and light

export function balance() {
    const rows = JETS.map(({ key, label }) => ({ key, label, wins: 0, loses: 0, holds: 0, losesTo: [] }));
    const lose = (row, to) => { row.loses++; if (!row.losesTo.includes(to.key)) row.losesTo.push(to.key); };
    for (const [force, distances] of SETUPS) for (const spread of SPREADS) {
        const cards = JETS.map(e => cardOf(e.id, force, spread));
        for (let a = 0; a < cards.length; a++) for (let b = a + 1; b < cards.length; b++) {
            const pair = reactAll([cards[a], cards[b]]);
            for (const distance of distances) {
                const ahead = meetAt(...pair, distance) / distance - 0.5;
                if (ahead > EVEN) { rows[a].wins++; lose(rows[b], rows[a]); }
                else if (ahead < -EVEN) { rows[b].wins++; lose(rows[a], rows[b]); }
                else { rows[a].holds++; rows[b].holds++; }
            }
        }
    }
    return rows.sort((a, b) => b.wins - a.wins);
}
// Jets that win or lose everything.
export const unfair = rows => rows.filter(({ key, wins, loses, holds }) => !(loses + holds) || (!(wins + holds) && key !== 'smoke'));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const rows = balance(), bad = unfair(rows);
    console.log(`${'Material'.padEnd(14)}  wins loses holds  loses to`);
    for (const { label, wins, loses, holds, losesTo } of rows) console.log(`${label.padEnd(14)} ${[wins, loses, holds].map(n => String(n).padStart(5)).join(' ')}  ${losesTo.join(', ')}`);
    console.log(bad.length ? `UNFAIR: ${bad.map(row => row.label).join(', ')}` : 'No jet wins or loses everything, except smoke.');
    process.exitCode = bad.length ? 1 : 0;
}
