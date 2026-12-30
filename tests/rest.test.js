// Every material on top of every other one comes to rest, and then costs nothing. This takes
// a while, so it has a file of its own.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MATERIALS } from '../src/elements.js';
import { make, box, run, awakeCount } from './helpers.js';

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
