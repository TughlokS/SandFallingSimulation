// Fixed setups of jets that meet, for the tests, the speed checks and the page with clashes.
//
// A jet: { type, x, y, angle, force, spread }, with x and y in cells from the upper left
// corner of the world and angle the way it fires, as in shoot.

import { BY_KEY, ELEMENTS } from '../src/elements.js';
import { cardOf } from '../src/sim/clash-power.js';
import { traceLine } from '../src/sim/referee.js';

const USUAL = 0.5; // spread
const RAD = Math.PI / 180;

// A jet that fires at a point from some cells away. degrees is the way it flies: 0 is to the
// right, and 90 is down.
export function toward(x, y, cells, degrees, key, force = 1, spread = USUAL) {
    const angle = degrees * RAD;
    return { type: BY_KEY[key].id, x: x - Math.cos(angle) * cells, y: y - Math.sin(angle) * cells, angle, force, spread };
}
const world = (jets, width = 500, height = 260) => ({ width, height, jets });
const X = 250, Y = 130; // the middle
const facing = (a, b, forceA = 1, forceB = 1, cells = 200) => world([toward(X, Y, cells / 2, 0, a, forceA), toward(X, Y, cells / 2, 180, b, forceB)]);

export const SETUPS = {
    'lava against water': facing('lava', 'water'),
    'water against water': facing('water', 'water'),
    'water against a bit less water': facing('water', 'water', 1, 0.97),
    'lava against weak smoke': facing('lava', 'smoke', 1, 0.2),
    'gentle water against gentle sand': facing('water', 'sand', 0.5, 0.5, 100),
    'water across sand': world([toward(X, Y, 100, 0, 'water'), toward(X, Y, 100, 90, 'sand')]),
    'water across lava, against it': world([toward(X, Y, 100, 0, 'water'), toward(X, Y, 100, 130, 'lava')]),
    'water from behind sand': world([toward(X, Y, 200, 0, 'water'), toward(X, Y, 100, 0, 'sand')]),
    'lava with two waters': world([toward(X, Y, 100, 0, 'lava'), toward(X, Y, 100, 60, 'water'), toward(X, Y, 100, 300, 'water')]),
    'lava against two waters': world([toward(X, Y, 100, 0, 'lava'), toward(X, Y, 100, 120, 'water'), toward(X, Y, 100, 240, 'water')]),
    'water with sand and oil': world([toward(X, Y, 100, 0, 'water'), toward(X, Y, 100, 70, 'sand'), toward(X, Y, 100, 200, 'oil')]),
    'four jets in one point': world([toward(X, Y, 100, 0, 'water'), toward(X, Y, 100, 90, 'sand'), toward(X, Y, 100, 180, 'lava'), toward(X, Y, 100, 270, 'acid')]),
    // Each crosses the next one before that gets to the one after it.
    'three in a ring': world([0, 120, 240].map(turn => pinwheel(turn, 40, 110))),
    'four in a ring': world([0, 90, 180, 270].map(turn => pinwheel(turn, 30, 100))),
    'five on a large screen': world([
        toward(860, 325, 500, 10, 'water'), toward(860, 325, 500, 175, 'lava'), toward(860, 325, 250, 80, 'sand'),
        toward(700, 300, 250, 290, 'acid'), toward(1000, 350, 250, 250, 'molten-metal')
    ], 1720, 650)
};
// One of some jets that pass the middle at the side, all turned by the same angle.
function pinwheel(degrees, beside, cells) {
    const angle = degrees * RAD;
    return toward(X - Math.sin(angle) * beside, Y + Math.cos(angle) * beside, cells, degrees, 'water');
}

// Numbers from 0 to 1 that are the same in every run.
export function numbers(seed) {
    return () => {
        seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 2 ** 32;
    };
}
// Any jets around a place, each aimed roughly at it from up to 340 cells away.
const ORDINARY = ELEMENTS.filter(e => e.shot?.mass > 0);
export const randomJets = (rand, many, x, y) => Array.from({ length: many }, () =>
    toward(x + (rand() - 0.5) * 40, y + (rand() - 0.5) * 40, 40 + rand() * 300, rand() * 360, ORDINARY[Math.floor(rand() * ORDINARY.length)].key, 0.1 + 0.9 * rand(), rand()));

// The lines of some jets in a world. They have fired for `ages` ticks, one number for each.
export const linesOf = (w, jets, ages = jets.map(() => Infinity)) => jets.map(({ type, x, y, angle, force, spread }, seat) => {
    const card = cardOf(type, force, spread), age = ages[seat];
    return { seat, card, age, ...traceLine(w, x, y, Math.cos(angle), Math.sin(angle), card, age) };
});
