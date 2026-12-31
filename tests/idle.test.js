// What can't do anything costs nothing, and still notices at once when it can. See World.kinds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPE, LOW_DONE, LOW_TO } from '../src/elements.js';
import { CHUNK, CHUNK_BITS } from '../src/sim/world.js';
import { step } from '../src/sim/step.js';
import { UndoHistory } from '../src/history/undo.js';
import { Playback } from '../src/history/playback.js';
import { make, box, hotBox, run, at, each, secondsUntil } from './helpers.js';

const { EMPTY, SAND, WATER, STONE, WOOD, LAVA, MOLTEN_METAL, NANOBOT, STEAM, SMOKE, NITROGEN, FIRE, ACID, GRAVEL } = TYPE;
const SIDE = 5 * CHUNK, DEEP = 2; // the chunk in the middle of the pool, in both directions
const chunkAt = (w, x, y) => (y >> CHUNK_BITS) * w.chunksX + (x >> CHUNK_BITS);
const deep = w => DEEP * w.chunksX + DEEP;

// A pool in a tub of stone, with one whole chunk in the middle that touches nothing else.
function pool(w, type) {
    box(w, 0, 0, SIDE, SIDE, STONE);
    box(w, 8, 0, SIDE - 16, 8, EMPTY);
    box(w, 8, 8, SIDE - 16, SIDE - 16, type);
}
const sleeps = w => { run(w, 6); assert.equal(w.nextAwake[deep(w)], 0, 'the middle of the pool is awake'); };
const wakesWithin = (w, seconds, what) => assert.ok(secondsUntil(w, seconds, w => w.nextAwake[deep(w)] === 1) < seconds, `${what} does not wake the middle`);

for (const [name, type] of [['lava', LAVA], ['molten metal', MOLTEN_METAL]]) {
    test(`the middle of a pool of ${name} sleeps, and still shimmers and cools`, () => {
        const w = make(SIDE, SIDE);
        pool(w, type);
        sleeps(w);
        w.redraw.fill(0);
        step(w);
        assert.equal(w.redraw[deep(w)], 1, 'it stands still on the screen');
        assert.equal(w.warm[deep(w)], 1);
        assert.equal(w.nextAwake[deep(w)], 0);
    });

    test(`a sleeping pool of ${name} runs out when its wall is taken away`, () => {
        const w = make(2 * SIDE, SIDE);
        pool(w, type);
        sleeps(w);
        box(w, SIDE - 8, 0, 8, SIDE - 8, EMPTY);
        wakesWithin(w, 5, 'a missing wall');
        run(w, 60 * 5);
        assert.ok(w.cells.some((t, i) => t === type && i % w.width > SIDE + 20), 'nothing ran out');
    });

    test(`a sleeping pool of ${name} runs out through a hole right under it`, () => {
        const w = make(SIDE, 2 * SIDE);
        pool(w, type);
        sleeps(w);
        box(w, DEEP * CHUNK, SIDE - 8, CHUNK, 8, EMPTY);
        wakesWithin(w, 5, 'a hole in the floor');
    });

    test(`something that gets into a sleeping pool of ${name} wakes it`, () => {
        const w = make(SIDE, SIDE);
        pool(w, type);
        sleeps(w);
        // Molten metal sinks through lava. Nothing sinks through molten metal, so draw into it.
        if (type === LAVA) hotBox(w, 60, 0, 40, 8, MOLTEN_METAL, 1800);
        else box(w, 70, 70, 20, 20, SAND);
        wakesWithin(w, 20, 'what gets in');
    });

    test(`a sleeping pool of ${name} still sets all the way through as it cools`, () => {
        const w = make(SIDE, SIDE);
        pool(w, type);
        sleeps(w);
        for (let i = 0; i < w.size; i++) if (w.cells[i] === type) w.temp[i] = LOW_DONE[type] + 1;
        wakesWithin(w, 60, 'the crust that grows into it');
        assert.ok(secondsUntil(w, 60, w => w.kinds[deep(w)] === 1 << LOW_TO[type]) < 60, 'the middle stays liquid');
    });

    // Its twin is kept awake, as every pool was before pools could sleep.
    test(`a pool of ${name} that sleeps does the same as one that is kept awake, cell by cell`, () => {
        const full = 1 << type;
        const scenes = {
            'left alone': () => {},
            'without a wall': w => box(w, SIDE - 8, 0, 8, SIDE, EMPTY),
            'without a floor': w => box(w, 60, SIDE - 8, 40, 8, EMPTY),
            'with a hole in the middle': w => box(w, 60, 60, 40, 40, EMPTY),
            'with sand and water on top': w => { box(w, 20, 0, 40, 6, SAND); box(w, 80, 0, 40, 6, WATER); },
            'nearly set': w => { for (let i = 0; i < w.size; i++) if (w.cells[i] === type) w.temp[i] = (type === LAVA ? 180 : 1080) + 40 * w.rand(); }
        };
        for (const [what, change] of Object.entries(scenes)) each((world, where) => {
            const [sleepy, awake] = [0, 1].map(() => { const w = world(2 * SIDE, SIDE); pool(w, type); return w; });
            let slept = 0;
            for (let t = 0; t < 60 * 3; t++) {
                for (const w of [sleepy, awake]) {
                    if (t === 20) change(w);
                    w.seeping.fill(1); // a visit takes one random number, and must not make the difference here
                }
                awake.kinds.forEach((kinds, c) => { if (kinds === full) awake.nextAwake[c] = 1; });
                slept += 1 - sleepy.nextAwake[deep(sleepy)];
                run(sleepy, 1);
                run(awake, 1);
                for (const part of ['cells', 'life', 'temp', 'vx', 'vy']) assert.deepEqual(sleepy[part], awake[part], `${part} of a pool ${what}, ${where}, after ${t} steps`);
            }
            assert.ok(slept > 0, `it never slept ${what}, ${where}`);
        }, 1);
    });
}

const kindsIn = w => {
    const kinds = new Int32Array(w.chunkCount);
    w.cells.forEach((type, i) => { kinds[chunkAt(w, i % w.width, (i / w.width) | 0)] |= 1 << type; });
    return kinds;
};
const knowsAll = (w, what) => kindsIn(w).forEach((kinds, c) => assert.equal(kinds & ~w.kinds[c], 0, `chunk ${c} holds something that World.kinds leaves out, ${what}`));

test('every chunk always knows what is in it, also after undo, rewind and resize', () => {
    const w = make(150, 110, 3), undo = new UndoHistory(w), playback = new Playback(w);
    const all = [SAND, WATER, STONE, WOOD, LAVA, MOLTEN_METAL, NANOBOT, STEAM, SMOKE, NITROGEN, FIRE, ACID, GRAVEL];
    for (let round = 0; round < 60; round++) {
        undo.record();
        box(w, (w.rand() * 100) | 0, (w.rand() * 70) | 0, 30, 30, all[(w.rand() * all.length) | 0]);
        knowsAll(w, 'after drawing');
        for (let t = 0; t < 6; t++) { step(w, 1 + (round & 1)); playback.save(); knowsAll(w, 'after a step'); }
        if (round % 5 === 1) { for (let k = 0; k < 4; k++) { playback.stepBack(); knowsAll(w, 'after stepping back'); } playback.stepForward(); knowsAll(w, 'after stepping forward'); }
        if (round % 7 === 2) { undo.undo(); knowsAll(w, 'after undo'); }
        if (round % 11 === 3) { w.resize(w.width === 150 ? 130 : 150, 110); playback.reset(); knowsAll(w, 'after a resize'); }
    }
});

test('a chunk forgets what is gone, so an old pool costs nothing', () => {
    const w = make(96, 96);
    box(w, 0, 0, 96, 96, STONE);
    box(w, 40, 40, 10, 10, LAVA);
    run(w, 4);
    box(w, 40, 40, 10, 10, STONE);
    run(w, 60 * 60);
    assert.equal(w.kinds[w.chunksX + 1], 1 << STONE);
    w.redraw.fill(0);
    run(w, 1);
    assert.equal(w.redraw[w.chunksX + 1], 0);
});

test('a nano bot in a corner of its chunk finds food, flames and gaps in the next one', () => {
    for (const [what, type] of [['wood', WOOD], ['fire', FIRE]]) for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]]) {
        // A flame catches it by chance, so try some more. Each time it is there for one step only.
        let found = 0;
        for (let seed = 1; seed <= 20; seed++) {
            const w = make(96, 96, seed * 7919), x = dx < 0 ? 32 : 63, y = dy < 0 ? 32 : 63;
            box(w, x, y, 1, 1, NANOBOT, 90);
            box(w, x + dx, y + dy, 1, 1, type);
            step(w, 2);
            if (type === WOOD ? w.count(WOOD) === 0 : w.life.some((l, i) => w.cells[i] === NANOBOT && l < 0)) found++;
        }
        assert.ok(found > 0, `${what} at ${dx}, ${dy}`);
    }
    // One gap in a block of bots, just across the border.
    let moved = 0;
    for (let seed = 1; seed < 40; seed++) {
        const w = make(96, 96, seed * 7919);
        box(w, 0, 0, 96, 96, NANOBOT, 90);
        box(w, 64, 63, 1, 1, EMPTY);
        run(w, 1);
        if (at(w, 64, 63) !== EMPTY) moved++;
    }
    assert.ok(moved > 5, `${moved} of 39 gaps were filled`);
});

test('gas deep in a cloud ages, and drifts into any gap', () => {
    for (const type of [STEAM, SMOKE, NITROGEN]) {
        const w = make(96, 96);
        box(w, 0, 0, 96, 96, type, 200);
        run(w, 10);
        assert.equal(w.life[48 * 96 + 48], 190);
        box(w, 40, 40, 16, 16, EMPTY);
        run(w, 60);
        let inside = 0;
        for (let y = 40; y < 56; y++) for (let x = 40; x < 56; x++) if (at(w, x, y) === type) inside++;
        assert.ok(inside > 60, `${inside} of 256 cells`);
    }
});
