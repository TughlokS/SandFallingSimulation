// Every material on top of every other one comes to rest, and then costs nothing. This takes
// a while, so it has a file of its own.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MATERIALS, TYPE, DROP } from '../src/elements.js';
import { make, box, run, awakeCount, secondsUntil } from './helpers.js';

const MOST = 250; // seconds

for (const part of ['first', 'second']) test(`every pair comes to rest in the end, ${part} half`, () => {
    const never = [];
    for (const a of MATERIALS) for (const b of MATERIALS) if (a.id < b.id === (part === 'first')) {
        const w = make(40, 40, a.id * 32 + b.id + 5);
        box(w, 6, 20, 28, 8, a.id);
        box(w, 6, 28, 28, 8, b.id);
        let seconds = 0;
        while ((awakeCount(w) || w.flying.n) && seconds < MOST) { run(w, 60); seconds++; }
        if (seconds === MOST) never.push(`${a.key} on ${b.key}`);
    }
    assert.deepEqual(never, []);
});

const rests = (w, most, what) => assert.ok(secondsUntil(w, most, w => awakeCount(w) === 0) < most, `${what} never rests`);

test('deep mud on gravel comes to rest', () => {
    for (const depth of [12, 20]) {
        const w = make(48, 60, depth);
        box(w, 0, 50, 48, 10, TYPE.GRAVEL);
        box(w, 0, 50 - depth, 48, depth, TYPE.SLUDGE);
        rests(w, 300, `mud ${depth} deep`);
    }
});

// Its water went in circles: down through the gravel and up again in the sand or ash beside it.
test('streaks of gravel under water come to rest', () => {
    for (const bed of [TYPE.SAND, TYPE.ASH]) {
        const w = make(48, 32, bed);
        box(w, 0, 0, 48, 32, TYPE.STONE);
        box(w, 4, 4, 40, 24, TYPE.EMPTY);
        box(w, 4, 18, 40, 10, bed);
        for (let x = 8; x < 40; x += 8) box(w, x, 18, 3, 10, TYPE.GRAVEL);
        box(w, 4, 14, 40, 4, TYPE.WATER);
        rests(w, 300, `bed of ${bed}`);
    }
});

test('a pond beside a bank of gravel keeps its water and comes to rest', () => {
    const w = make(120, 40, 71);
    box(w, 0, 34, 120, 6, TYPE.STONE);
    box(w, 60, 20, 60, 14, TYPE.GRAVEL);
    box(w, 0, 20, 58, 14, TYPE.WATER);
    const water = () => {
        let units = w.given[0] - w.taken[0];
        w.cells.forEach((type, i) => { units += type === TYPE.WATER ? DROP : type === TYPE.GRAVEL ? -w.life[i] : 0; });
        return units / DROP;
    };
    const before = water();
    rests(w, 600, 'the pond');
    assert.ok(water() > before - 8, `${before - water()} particles of water are gone`);
});
