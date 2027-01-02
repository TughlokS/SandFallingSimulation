import test from 'node:test';
import assert from 'node:assert/strict';
import { zoomedAt, ZoomSteps } from '../src/view.js';
import { TYPE } from '../src/elements.js';
import { World } from '../src/sim/world.js';
import { step } from '../src/sim/step.js';
import { isNothing } from '../src/sim/outside.js';
import { X, Y, KIND, SLOT, DUST } from '../src/sim/flying.js';
import { UndoHistory } from '../src/history/undo.js';
import { lockJet, fireJets } from '../src/locked-jets.js';
import { leaveSparks, strikeSparks } from '../src/sparks.js';
import { make, box } from './helpers.js';

test('zooming keeps what is under the mouse there, and ends where it began', () => {
    const left = 100.3, x = 517;
    let at = left;
    for (let size = 2; size < 20; size++) {
        at = zoomedAt(at, x, size, size + 1);
        assert.ok(Math.abs(at + x / (size + 1) - (left + x / 2)) < 1e-9);
    }
    for (let size = 20; size > 2; size--) at = zoomedAt(at, x, size, size - 1);
    assert.ok(Math.abs(at - left) < 1e-9);
});

test('a wheel zooms one step for each turn, and a pinch adds up its small ones', () => {
    const zoom = new ZoomSteps(), all = (pixels, many, pinch, gap = 10) => {
        let steps = 0;
        for (let k = 0; k < many; k++) steps += zoom.take(pixels, pinch, now += gap);
        return steps;
    };
    let now = 0;
    assert.equal(all(-100, 3, false), 3);
    assert.equal(all(120, 2, false), -2);
    assert.equal(all(-10, 10, false), 1); // a wheel that sends one turn in small pieces
    assert.equal(all(-4, 20, true), 4);
    assert.equal(all(3, 6, true), 0);
    assert.equal(all(-3, 6, true), 0); // turning back starts again
    assert.equal(all(-4, 20, true, 1000), 0);
});

// --- The window, whose edges are the walls ---

const { SAND, STONE, WATER, LAVA, STEAM } = TYPE;
const scatter = (w, share, types) => { for (let y = 0, i = 0; y < w.height; y++) for (let x = 0; x < w.width; x++, i++) if (w.rand() < share) w.paint(i, x, y, types[Math.floor(w.rand() * types.length)]); };
const mixed = (w = make(300, 130, 7)) => { scatter(w, 0.4, [SAND, STONE, WATER, LAVA]); return w; };
// Every cell with its heat, found by where it is in the whole scene
const sceneOf = w => {
    const all = new Map(), put = (x, up, cell, degrees) => { if (cell !== 0) all.set(x * 1000 + up, `${cell} ${degrees}`); };
    for (let y = 0, i = 0; y < w.height; y++) for (let x = 0; x < w.width; x++, i++) put(w.left + x, w.height - 1 - y, w.packCell(i), Math.round(w.temp[i] * 8));
    for (const [key, chunk] of w.outside.chunks) {
        const temps = new Int16Array(chunk.buffer, 4096), cx = key % 65536, cu = (key - cx) / 65536;
        for (let k = 0; k < 1024; k++) {
            if (chunk[k] !== 0) assert.ok(!all.has((cx * 32 + k % 32) * 1000 + cu * 32 + (k >> 5)), 'both in the window and outside');
            put(cx * 32 + k % 32, cu * 32 + (k >> 5), chunk[k], temps[k]);
        }
    }
    return [...all].sort(([a], [b]) => a - b);
};

test('moving the window and changing its size loses and moves nothing', () => {
    const w = mixed(), before = sceneOf(w);
    for (const [left, width, height] of [[40, 200, 100], [41, 200, 100], [10, 200, 100], [77, 200, 100], [0, 50, 40], [250, 50, 40], [249, 50, 40], [133, 97, 61], [0, 300, 130], [0, 340, 150]]) {
        assert.equal(w.show(left, width, height), true);
        assert.deepEqual([w.left, w.width, w.height], [left, width, height]);
        assert.deepEqual(sceneOf(w), before, `${left} ${width} ${height}`);
        const kinds = w.kinds.slice();
        for (let c = 0; c < w.chunkCount; c++) { w.takeStock(c); assert.equal(w.kinds[c], kinds[c]); }
    }
    assert.ok(isNothing(w.outside));
    assert.equal(w.wide, 340);
    assert.equal(w.show(0, 340, 150), false);
});

test('a small drag keeps the sideways speed of water, and a cell that came in is empty of it', () => {
    const w = make(100, 40);
    w.show(20, 60, 40);
    box(w, 30, 30, 4, 4, WATER);
    w.vx[30 * 60 + 30] = 21;
    w.show(15, 60, 40);
    assert.equal(w.cells[30 * 60 + 35], WATER);
    assert.equal(w.vx[30 * 60 + 35], 21);
    w.show(50, 60, 40); // now it is outside
    w.show(15, 60, 40);
    assert.equal(w.cells[30 * 60 + 35], WATER);
    assert.equal(w.count(WATER), 16);
});

test('the edges of the window are walls, and nothing moves outside of them', () => {
    const w = make(300, 100);
    box(w, 0, 10, 20, 20, SAND); // will be left of the window, in the middle of its fall
    box(w, 250, 0, 20, 5, SAND);
    w.show(100, 100, 60);
    const waits = sceneOf(w);
    box(w, 40, 20, 20, 40, WATER);
    for (let k = 0; k < 900; k++) step(w, 2);
    assert.equal(w.count(WATER), 800, 'water left through a wall');
    for (const [from, to] of [[0, 10], [90, 100]]) {
        let n = 0;
        for (let y = 0; y < 60; y++) for (let x = from; x < to; x++) if (w.cells[y * 100 + x] === WATER) n++;
        assert.ok(n > 50, `water reaches both walls: ${n}`);
    }
    const now = new Map(sceneOf(w));
    for (const [place, cell] of waits) assert.equal(now.get(place), cell);
    w.show(0, 300, 100);
    assert.equal(w.count(SAND), 500);
    for (let k = 0; k < 200; k++) step(w, 2);
    assert.ok(w.cells[99 * 300 + 10] === SAND, 'it falls on once it is seen');
});

test('what flies waits outside too, with its speed, and dust ends there', () => {
    const w = make(300, 100), { flying } = w;
    flying.add(20.5, 50.25, 3, -1, SAND, 2, 0, 400);
    flying.add(150, 50, 1, 0, SAND, 2, 0, 400);
    flying.add(160, 10, 1, 0, WATER, 2, 0, 400);
    flying.add(170, -4, 1, 0, WATER, 2, 0, 400); // over the top already
    flying.add(20, 50, 1, 0, SAND | DUST, 2, 0, 400);
    const places = () => Array.from({ length: flying.n }, (_, k) => [flying.data[k * SLOT + X] + w.left, w.height - flying.data[k * SLOT + Y], flying.data[k * SLOT + KIND]]).sort(([a], [b]) => a - b);
    w.show(100, 100, 60);
    assert.deepEqual(places(), [[150, 50, SAND], [170, 104, WATER]]);
    assert.equal(w.outside.air.length, 2 * SLOT);
    w.show(99, 100, 60);
    w.show(0, 300, 100);
    assert.deepEqual(places(), [[20.5, 49.75, SAND], [150, 50, SAND], [160, 90, WATER], [170, 104, WATER]]);
    assert.ok(isNothing(w.outside));
});

test('a locked jet and a spark keep their place in the scene, and wait while they are outside', () => {
    const w = make(300, 100);
    lockJet(w, { x: 150, up: 50, angle: 0, force: 0.5, type: STEAM, spread: 0 });
    leaveSparks(w, 200, 40, 1);
    const fires = () => { const { flying } = w, n = flying.n; fireJets(w, 1); return flying.n > n ? [flying.data[n * SLOT + X] + w.left, w.height - flying.data[n * SLOT + Y]] : null; };
    const near = at => assert.ok(Math.hypot(at[0] - 150, at[1] - 50) < 9, `${at}`);
    near(fires());
    w.show(100, 80, 70); near(fires());
    strikeSparks(w, 1); assert.equal(w.sparks.length, 1, 'it is outside');
    for (const [left, height] of [[0, 70], [160, 70], [100, 40]]) { w.show(left, 100, height); assert.equal(fires(), null, `${left}`); }
    w.show(120, 100, 70); near(fires());
    strikeSparks(w, 1); assert.equal(w.sparks.length, 0);
});

test('no lightning strikes sooner because the window moved', () => {
    const w = make(300, 100);
    w.struck.push([0, 120, 60, 125, 20, true], [0, 130, 60, NaN, NaN]);
    w.show(50, 100, 80);
    assert.deepEqual(w.struck, [[0, 70, 40, 75, 0, true], [0, 80, 40, NaN, NaN]]);
});

test('undo brings back the whole scene, also from another part of it, and redo repeats it', () => {
    const w = mixed(), undo = new UndoHistory(w);
    w.show(40, 200, 100);
    const first = sceneOf(w);
    undo.record();
    box(w, 20, 20, 60, 60, STONE);
    const second = sceneOf(w);
    w.show(100, 120, 50);
    undo.record();
    box(w, 20, 20, 20, 20, SAND);
    const third = sceneOf(w);
    w.show(0, 300, 130);
    for (let round = 0; round < 2; round++) {
        undo.undo(); w.show(7, 80, 70); assert.deepEqual(sceneOf(w), second);
        assert.equal(undo.undo().left, 40); assert.deepEqual(sceneOf(w), first);
        undo.redo(); w.show(90, 80, 70); assert.deepEqual(sceneOf(w), second);
        undo.redo(); assert.deepEqual(sceneOf(w), third);
    }
    undo.record(); w.clear();
    assert.deepEqual([w.left, w.wide, isNothing(w.outside), sceneOf(w).length], [0, w.width, true, 0]);
    assert.equal(undo.undo().left, 0); assert.equal(w.wide, 300); assert.deepEqual(sceneOf(w), third);
    assert.equal(undo.undo() === null, false);
});

test('copies of a scene share what waits outside', () => {
    const w = mixed(new World(600, 200, 3));
    w.show(0, 100, 50);
    const a = w.snapshot();
    w.show(1, 100, 50);
    const b = w.snapshot();
    let own = 0;
    for (const [key, chunk] of b.outside.chunks) if (a.outside.chunks.get(key) !== chunk) own++;
    assert.ok(b.outside.chunks.size > 100 && own <= 6, `${own} of ${b.outside.chunks.size}`);
});
