import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPE, BY_ID, ELEMENTS } from '../src/elements.js';
import { stamp, line, fill, nearest, thermometer } from '../src/input/tools.js';
import { UndoHistory } from '../src/history/undo.js';
import { Playback, RECORD } from '../src/history/playback.js';
import { step } from '../src/sim/step.js';
import { shoot } from '../src/sim/jet.js';
import { DUST } from '../src/sim/flying.js';
import { make, box, run, particles, awakeCount } from './helpers.js';

const { SAND, WATER, STONE, WOOD, LAVA, EMPTY, ICE, WET_SAND, FIRE } = TYPE;
const scene = w => { const out = new Int32Array(w.size); for (let i = 0; i < w.size; i++) out[i] = w.packCell(i); return out; };

test('every brush size is exactly as wide as it says (F5)', () => {
    for (let size = 1; size <= 50; size++) {
        const w = make(100, 100);
        stamp(w, 50, 50, size, STONE);
        const xs = [], ys = [];
        w.cells.forEach((t, i) => { if (t) { xs.push(i % 100); ys.push(Math.floor(i / 100)); } });
        assert.equal(Math.max(...xs) - Math.min(...xs) + 1, size);
        assert.equal(Math.max(...ys) - Math.min(...ys) + 1, size);
    }
});

test('a thin stone line holds water (F4)', () => {
    const w = make(120, 60);
    line(w, 10, 40, 1, 110, 40, 1, STONE);
    line(w, 10, 10, 1, 10, 40, 1, STONE);
    line(w, 110, 10, 1, 110, 40, 1, STONE);
    box(w, 40, 10, 40, 20, WATER);
    run(w, 800);
    for (let i = 41 * 120; i < w.size; i++) assert.notEqual(w.cells[i], WATER);
    assert.equal(w.count(WATER), 800);
});

test('a one-cell click always draws, and the eraser leaves nothing behind (F4)', () => {
    for (let i = 0; i < 200; i++) {
        const w = make(20, 20, i + 1);
        stamp(w, 10, 10, 1, SAND);
        assert.equal(particles(w), 1);
    }
    const w = make();
    box(w, 0, 0, 100, 60, STONE);
    stamp(w, 50, 30, 20, EMPTY);
    const holes = 6000 - particles(w);
    const v = make();
    stamp(v, 50, 30, 20, STONE);
    assert.equal(holes, particles(v));
});

test('undo brings back cleared, erased and covered particles, and redo repeats it (I1)', () => {
    const actions = [w => { w.clear(); w.markEdits(); }, w => stamp(w, 40, 30, 20, EMPTY), w => stamp(w, 40, 30, 20, WOOD), w => fill(w, 0, 0, WATER)];
    for (const act of actions) {
        const w = make();
        const undo = new UndoHistory(w);
        box(w, 30, 20, 30, 20, STONE);
        const before = scene(w);
        undo.record();
        act(w);
        const after = scene(w);
        assert.notDeepEqual(after, before);
        undo.undo();
        assert.deepEqual(scene(w), before);
        undo.redo();
        assert.deepEqual(scene(w), after);
    }
});

test('resizing keeps the drawing on the floor (I2)', () => {
    const w = make(100, 60);
    box(w, 10, 50, 30, 10, STONE);
    w.resize(130, 47);
    assert.equal(w.count(STONE), 300);
    assert.equal(w.cells[46 * 130 + 10], STONE);
    assert.equal(w.losesParticles(130, 20), false);
    assert.equal(w.losesParticles(20, 47), true);
});

test('undo still works after a resize', () => {
    const w = make(100, 60);
    const undo = new UndoHistory(w);
    box(w, 10, 50, 30, 10, STONE);
    undo.record();
    w.clear();
    w.resize(90, 50);
    undo.undo();
    assert.equal(w.count(STONE), 300);
});

function recorded(seed) {
    const w = make(100, 60, seed);
    const play = new Playback(w);
    const seen = [scene(w)];
    box(w, 30, 5, 20, 10, SAND);
    box(w, 60, 5, 20, 10, LAVA);
    box(w, 60, 30, 20, 10, WATER);
    w.markEdits();
    for (let i = 0; i < 200; i++) { step(w); play.save(); seen.push(scene(w)); }
    return { w, play, seen };
}

test('stepping back and forward shows the exact frames', () => {
    const { w, play, seen } = recorded(5);
    for (let k = 199; k >= 100; k--) { assert.ok(play.stepBack()); assert.deepEqual(scene(w), seen[k]); }
    for (let k = 101; k <= 200; k++) { assert.ok(play.stepForward()); assert.deepEqual(scene(w), seen[k]); }
    assert.equal(play.stepForward(), false);
});

test('sand keeps falling after a rewind, and the old future is dropped (F3)', () => {
    const w = make();
    const play = new Playback(w);
    box(w, 40, 2, 10, 5, SAND);
    w.markEdits();
    for (let i = 0; i < 200; i++) { step(w); play.save(); }
    assert.equal(awakeCount(w), 0);
    while (play.cursor > 15) play.stepBack();
    step(w); play.save();
    assert.equal(play.canStepForward, false);
    run(w, 300);
    for (let i = 0; i < 45 * 100; i++) assert.notEqual(w.cells[i], SAND);
    assert.equal(w.count(SAND), 50);
});

test('an edit made while paused can be stepped over', () => {
    const { w, play, seen } = recorded(9);
    stamp(w, 20, 20, 5, STONE);
    const edited = scene(w);
    play.stepBack();
    assert.deepEqual(scene(w), seen[200]);
    play.stepForward();
    assert.deepEqual(scene(w), edited);
});

test('history survives wrapping around its buffer and a resize (I3)', () => {
    const w = make(100, 60);
    const play = new Playback(w);
    play.allocate(w.chunkCount * RECORD * 7);
    const seen = [];
    box(w, 0, 0, 100, 30, LAVA);
    w.markEdits();
    for (let i = 0; i < 100; i++) { step(w); play.save(); seen.push(scene(w)); }
    assert.ok(play.frames.length >= 5, `${play.frames.length}`);
    let k = 99;
    while (play.stepBack()) if (k-- > 0) assert.deepEqual(scene(w), seen[k]);
    w.resize(80, 40);
    play.reset();
    assert.equal(play.stepBack(), false);
});

test('undo after moving to a smaller screen brings everything back', () => {
    const w = make(100, 60);
    const undo = new UndoHistory(w);
    box(w, 70, 0, 30, 60, STONE);
    undo.record();
    w.clear();
    w.resize(40, 30);
    undo.undo();
    assert.equal(w.count(STONE), 1800);
});

test('random edits, rewinds, undos and resizes never break anything', () => {
    for (let seed = 1; seed <= 8; seed++) {
        const w = make(97, 61, seed * 991);
        const undo = new UndoHistory(w), play = new Playback(w);
        const n = max => Math.floor(w.rand() * max);
        for (let k = 0; k < 400; k++) {
            const op = n(12);
            if (op < 3) { undo.record(); stamp(w, n(w.width), n(w.height), 1 + n(20), n(ELEMENTS.length)); }
            else if (op === 3) for (let i = n(12); i > 0; i--) play.stepBack();
            else if (op === 4) for (let i = n(6); i > 0; i--) play.stepForward();
            else if (op === 5) { undo.undo(); if (play.shown.length !== w.chunkCount * 1024 || play.size !== w.size) { play.reset(); play.size = w.size; } }
            else if (op === 6) { undo.redo(); if (play.size !== w.size) { play.reset(); play.size = w.size; } }
            else if (op === 7 && k % 5 === 0) { w.resize(30 + n(100), 30 + n(60)); play.reset(); play.size = w.size; }
            else if (op === 8) { undo.record(); fill(w, n(w.width), n(w.height), n(ELEMENTS.length)); }
            else for (let i = 0; i < 8; i++) { step(w); play.save(); }
            play.save();
            for (let c = 0; c < w.chunkCount; c++) {
                const x0 = (c % w.chunksX) * 32, y0 = Math.floor(c / w.chunksX) * 32;
                for (let y = y0; y < Math.min(w.height, y0 + 32); y += 5) for (let x = x0; x < Math.min(w.width, x0 + 32); x += 3) {
                    assert.equal(play.shown[c * 1024 + (y - y0) * 32 + x - x0], w.packCell(y * w.width + x), `seed ${seed} op ${op}`);
                }
            }
            for (let i = 0; i < w.size; i++) if (!BY_ID[w.cells[i]]) assert.fail('bad cell');
        }
    }
});

test('the thermometer reads the material, its temperature and what is happening to it', () => {
    const w = make();
    const put = (type, degrees, life) => { w.set(30 * 100 + 50, 50, 30, type, degrees); if (life !== undefined) w.life[30 * 100 + 50] = life; return thermometer(w, 50, 30); };
    assert.deepEqual(put(ICE, -42), { type: ICE, celsius: -42, state: '' });
    assert.deepEqual(put(ICE, 10), { type: ICE, celsius: 0, state: 'melting' });
    assert.deepEqual(put(WATER, 130), { type: WATER, celsius: 100, state: 'boiling' });
    assert.deepEqual(put(WATER, -5), { type: WATER, celsius: 0, state: 'freezing' });
    assert.deepEqual(put(STONE, 900), { type: STONE, celsius: 850, state: 'melting' });
    assert.deepEqual(put(LAVA, 800), { type: LAVA, celsius: 850, state: 'hardening' });
    assert.deepEqual(put(LAVA, 1000), { type: LAVA, celsius: 1000, state: '' });
    assert.deepEqual(put(WET_SAND, 120), { type: WET_SAND, celsius: 100, state: 'drying' });
    assert.deepEqual(put(WOOD, 600, 100), { type: WOOD, celsius: 600, state: 'burning' });
    assert.deepEqual(put(FIRE), { type: FIRE, celsius: 1100, state: '' });
    assert.deepEqual(put(EMPTY), { type: EMPTY, celsius: 20, state: '' });
    assert.equal(thermometer(w, -1, 30), null);
    assert.equal(thermometer(w, 50, 60), null);
});

test('the picker takes what is right there, or else the closest thing within reach', () => {
    const w = make();
    const put = (x, y, type) => w.set(y * 100 + x, x, y, type);
    put(50, 30, SAND);
    put(52, 30, WATER);
    assert.equal(nearest(w, 50, 30, 3).type, SAND);
    assert.deepEqual(nearest(w, 53, 30, 3), { type: WATER, x: 52, y: 30 });
    assert.deepEqual(nearest(w, 49, 30, 3), { type: SAND, x: 50, y: 30 });
    assert.equal(nearest(w, 56, 30, 3), null);
    assert.equal(nearest(w, 50, 34, 3), null);
    put(0, 0, STONE);
    assert.equal(nearest(w, -2, -1, 3).type, STONE); // just outside, as on the edge of the screen
    assert.equal(nearest(w, -9, -9, 3), null);
});

test('the picker also takes what the jet shoots, but not dust', () => {
    const w = make();
    w.flying.add(50, 30, 1, 0, SAND | DUST, 0, 0, 100);
    assert.equal(nearest(w, 50, 30, 3), null);
    for (const type of [SAND, WATER, FIRE, TYPE.ELECTRIC]) {
        const jet = make();
        for (let t = 0; t < 20; t++) { shoot(jet, 5, 30, 1, 0, 0.6, type); step(jet, 1); }
        shoot(jet, 5, 30, 1, 0, 0.6, type);
        assert.equal(nearest(jet, 15, 30, 3)?.type, type, BY_ID[type].key);
    }
});
