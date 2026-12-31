// How undo and rewind store the scene. That they bring it back is in tools, heat, soak, nitrogen and jet.

import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPE, ELEMENTS } from '../src/elements.js';
import { stamp } from '../src/input/tools.js';
import { shoot } from '../src/sim/jet.js';
import { step } from '../src/sim/step.js';
import { UndoHistory } from '../src/history/undo.js';
import { Playback } from '../src/history/playback.js';
import { make, box, run, each } from './helpers.js';

const jets = ELEMENTS.filter(e => e.shot).map(e => e.id);
const { SAND, WATER, STONE, LAVA, NANOBOT, STEEL, WOOD, OIL, ICE, FIRE, MOLTEN_METAL, STEAM, ACID } = TYPE;

// Something of everything, in a world whose last chunks are cut off.
function busy(w) {
    box(w, 0, 110, 60, 20, STONE); box(w, 60, 100, 40, 30, WOOD); box(w, 100, 90, 10, 40, STEEL); box(w, 110, 110, 90, 20, SAND);
    box(w, 5, 60, 30, 20, LAVA); box(w, 40, 60, 15, 10, WATER); box(w, 60, 90, 40, 8, OIL); box(w, 112, 80, 20, 10, MOLTEN_METAL);
    box(w, 140, 90, 20, 15, NANOBOT); box(w, 170, 100, 20, 10, ICE); box(w, 172, 60, 20, 10, ACID); box(w, 70, 88, 10, 2, FIRE); box(w, 90, 20, 20, 10, STEAM);
    w.markEdits();
}

test('a copy that shares chunks with the last one is the same as a whole new one', () => each((world, where) => {
    const w = world(203, 130), play = new Playback(w), n = max => Math.floor(w.rand() * max);
    busy(w);
    for (let k = 0; k < 260; k++) {
        const op = n(12);
        if (op === 0) stamp(w, n(w.width), n(w.height), 1 + n(20), n(ELEMENTS.length));
        else if (op === 1) for (let t = 0; t < 4; t++) { shoot(w, n(w.width), 5, w.rand() - 0.5, 0.8, w.rand(), jets[n(jets.length)]); step(w); }
        else if (op === 2) for (let i = n(6); i > 0; i--) play.stepBack();
        else if (op === 3 && k % 3 === 0) w.restore(w.snapshot());
        else for (let t = n(k > 130 ? 60 : 6); t > 0; t--) { step(w, w.coarse ? 2 : 1); if (w.reacting) play.save(); }
        const shared = w.snapshot();
        w.lastChunks = null;
        assert.deepEqual(shared.chunks, w.snapshot().chunks, `${where} op ${op} at ${k}`);
    }
}, 2));

test('a stroke on a scene at rest only copies the chunks it touches', () => {
    const w = make(320, 192), undo = new UndoHistory(w), play = new Playback(w);
    box(w, 0, 100, 320, 92, STONE);
    w.markEdits();
    run(w, 10);
    play.save();
    undo.record();
    stamp(w, 48, 112, 5, WOOD);
    run(w, 10);
    play.save();
    undo.record();
    const [a, b] = undo.past.map(s => s.chunks), touched = 3 * w.chunksX + 1;
    b.forEach((chunk, c) => assert.equal(chunk === a[c], c !== touched || chunk === null, `chunk ${c}`));
});

test('undo goes back at least as far as when every entry was a whole scene', () => {
    const w = make(1720, 650), undo = new UndoHistory(w), play = new Playback(w), size = w.size * 6 + 8;
    w.cells.fill(STONE);
    for (let k = 0; k < 13; k++) { w.shade.fill(k); w.wakeAll(); undo.record(); }
    assert.equal(undo.past.length, Math.floor(64 * 1024 * 1024 / size));
    assert.ok(undo.undo());
    assert.ok(w.shade.every(s => s === 12));
    w.shade.fill(13);
    // At rest, entries cost next to nothing.
    for (let k = 0; k < 60; k++) { w.nextAwake.fill(0); w.warm.fill(0); play.save(); undo.record(); }
    assert.ok(undo.past.length >= 60, `${undo.past.length}`);
});

test('rewind saves the same frames with WebAssembly and without', () => each((world, where) => {
    const w = world(203, 130), fast = new Playback(w), slow = new Playback(w, true);
    assert.ok(fast.wasm && !slow.wasm);
    const both = work => { const changed = w.changed.slice(); work(slow); w.changed.set(changed); work(fast); };
    // Temperatures on and right beside a half, where rounding can go two ways.
    const near = new Float32Array([-0.5, 0.5, 1.5, -1.5, 0.49999997, -0.50000006, 8000.4995, 32000, -1568]);
    for (let i = 0; i < w.size; i++) w.temp[i] = near[i % near.length] / 8;
    w.markEdits();
    both(p => p.save());
    busy(w);
    for (let k = 0; k < 200; k++) {
        step(w, w.coarse ? 2 : 1);
        for (let i = 0; i < 20; i++) w.vy[Math.floor(w.rand() * w.size)] = -1 - i;
        both(p => p.save());
    }
    assert.equal(fast.frames.length, slow.frames.length);
    assert.deepEqual(fast.shown, slow.shown, where);
    assert.deepEqual(fast.shownTemps, slow.shownTemps, where);
    // Past the edge of the world a record holds whatever was there before.
    const inside = (p, { start, count }) => Array.from({ length: count }, (_, r) => {
        const at = start + r * 1537, c = p.buffer[at], out = [c], x0 = (c % w.chunksX) * 32, y0 = Math.floor(c / w.chunksX) * 32;
        for (let y = 0; y < Math.min(32, 130 - y0); y++) for (let x = 0; x < Math.min(32, 203 - x0); x++) out.push(p.buffer[at + 1 + y * 32 + x], p.halves[(at + 1025) * 2 + y * 32 + x]);
        return out;
    });
    for (let f = 0; f < fast.frames.length; f += 10) assert.deepEqual(inside(fast, fast.frames[f]), inside(slow, slow.frames[f]), `${where}, frame ${f}`);
}, 1));

test('rewind goes on without WebAssembly when there is no memory for it', () => {
    const w = make(), play = new Playback(w);
    play.wasm = { memory: { buffer: new ArrayBuffer(0), grow() { throw new RangeError(); } } };
    play.reset();
    assert.equal(play.wasm, null);
    box(w, 10, 10, 20, 20, SAND);
    w.markEdits();
    play.save();
    const was = w.cells.slice();
    run(w, 5);
    play.stepBack();
    assert.deepEqual(w.cells, was);
});
