import test from 'node:test';
import assert from 'node:assert/strict';
import { hiddenPixels, keepInside, zoomedAt, ZoomSteps } from '../src/view.js';
import { World } from '../src/sim/world.js';
import { UndoHistory } from '../src/history/undo.js';

test('a cell that is cut off a little hides nothing, and the view never leaves the world', () => {
    assert.equal(hiddenPixels(481, 3, 1441), 0);
    assert.equal(hiddenPixels(480, 3, 1440), 0);
    assert.equal(hiddenPixels(720, 4, 1440), 1440);
    assert.equal(keepInside(-5, 720, 4, 1440), 0);
    assert.equal(keepInside(100.25, 720, 4, 1440), 100.25);
    assert.equal(keepInside(700, 720, 4, 1440), 360);
    assert.equal(keepInside(3, 360, 4, 1440), 0);
});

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

test('a copy of the scene remembers the view, and undo hands it back', () => {
    const w = new World(200, 50), undo = new UndoHistory(w);
    w.left = 70.5;
    undo.record();
    w.clear();
    w.resize(100, 50);
    w.left = 0;
    const scene = undo.undo();
    assert.deepEqual([w.width, scene.left], [200, 70.5]);
    assert.equal(undo.undo(), null);
});
