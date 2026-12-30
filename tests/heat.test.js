import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPE } from '../src/elements.js';
import { UndoHistory } from '../src/history/undo.js';
import { Playback } from '../src/history/playback.js';
import { fling } from '../src/sim/blast.js';
import { step } from '../src/sim/step.js';
import { make, box, run, temp, warmCount } from './helpers.js';

const { SAND, WATER, STONE, WOOD, LAVA, GRAVEL, EMPTY, FIRE, STEAM, GLASS } = TYPE;

// Give a block its own temperatures, so a mix-up between cells shows.
function heatUp(w, x0, y0, width, height, base) {
    for (let y = y0; y < y0 + height; y++) for (let x = x0; x < x0 + width; x++) {
        w.temp[y * w.width + x] = base + x * 0.37 + y;
        w.markWarm(x, y);
    }
}
const close = (a, b, where) => { for (let i = 0; i < a.length; i++) assert.ok(Math.abs(a[i] - b[i]) <= 0.0625, `${where}: ${a[i]} and ${b[i]} at ${i}`); };

// --- Storing temperatures ---

test('a new, a cleared and a resized world are at room temperature', () => {
    const w = make();
    assert.ok(w.temp.every(t => t === 20));
    assert.equal(warmCount(w), 0);
    box(w, 10, 10, 20, 20, LAVA);
    w.clear();
    assert.ok(w.temp.every(t => t === 20));
    w.resize(130, 70);
    assert.equal(w.temp.length, 130 * 70);
    assert.ok(w.temp.every(t => t === 20));
});

test('new lava is 1250 degrees and its chunk is warm, and new sand is neither', () => {
    const w = make(96, 64);
    w.paint(40 * 96 + 40, 40, 40, LAVA);
    w.paint(10 * 96 + 10, 10, 10, SAND);
    assert.equal(temp(w, 40, 40), 1250);
    assert.equal(temp(w, 10, 10), 20);
    assert.deepEqual([...w.warm], [0, 0, 0, 0, 1, 0]);
});

test('a moving particle takes its temperature along, and warms only the chunks it touches', () => {
    const w = make(96, 32);
    box(w, 31, 10, 1, 1, GRAVEL);
    w.move(10 * 96 + 31, 31, 10, 10 * 96 + 32, 32, 10);
    assert.equal(warmCount(w), 0, 'nothing is warm');
    w.temp[10 * 96 + 32] = 300;
    w.move(10 * 96 + 32, 32, 10, 10 * 96 + 31, 31, 10);
    assert.equal(temp(w, 31, 10), 300);
    assert.equal(temp(w, 32, 10), 20);
    assert.deepEqual([...w.warm], [1, 1, 0]);
});

test('a material that turns into another one keeps its heat, and never gains any', () => {
    const w = make(), i = 10 * 100 + 10;
    const turned = (from, t, to) => { w.set(i, 10, 10, EMPTY); w.set(i, 10, 10, from, t); w.set(i, 10, 10, to); return w.temp[i]; };
    assert.equal(turned(STONE, 520, GRAVEL), 520); // gravel holds less, the rest is lost
    close([turned(GRAVEL, 520, STONE)], [20 + 500 * 1.4 / 2.2], 'stone holds more, so it is less hot');
    assert.equal(turned(STONE, 520, EMPTY), 20);
    assert.equal(turned(EMPTY, 20, LAVA), 1250);
    assert.equal(turned(FIRE, 1100, WOOD), 20, 'wood drawn over a flame is new');
    assert.equal(turned(WATER, 90, STEAM), 105);
    w.paint(i, 10, 10, STONE);
    w.temp[i] = 700;
    w.paint(i, 10, 10, GLASS);
    assert.equal(w.temp[i], 20, 'drawing always makes a fresh particle');
});

test('undo, redo and resize bring every temperature back, and keep it warm', () => {
    const w = make();
    const undo = new UndoHistory(w);
    box(w, 20, 20, 40, 30, STONE);
    heatUp(w, 20, 20, 40, 30, -60);
    const before = w.temp.slice();
    undo.record();
    box(w, 30, 25, 40, 30, GLASS);
    heatUp(w, 30, 25, 40, 30, 1500);
    const after = w.temp.slice();
    w.warm.fill(0);
    undo.undo();
    close(w.temp, before, 'undo');
    assert.equal(warmCount(w), w.chunkCount);
    undo.redo();
    close(w.temp, after, 'redo');
    w.warm.fill(0);
    w.resize(130, 80);
    assert.equal(warmCount(w), w.chunkCount);
    for (let y = 0; y < 60; y++) close(w.temp.slice((y + 20) * 130, (y + 20) * 130 + 100), after.slice(y * 100, y * 100 + 100), `row ${y}`);
});

test('stepping back and forward brings back the temperatures of each frame', () => {
    const w = make();
    const play = new Playback(w), seen = [];
    box(w, 30, 5, 20, 10, SAND);
    heatUp(w, 30, 5, 20, 10, 100);
    box(w, 60, 20, 10, 10, GRAVEL);
    heatUp(w, 60, 20, 10, 10, -90);
    w.markEdits();
    play.save();
    seen.push(w.temp.slice());
    for (let k = 0; k < 40; k++) { step(w); play.save(); seen.push(w.temp.slice()); }
    for (let k = 39; k >= 0; k--) { assert.ok(play.stepBack()); close(w.temp, seen[k], `back to ${k}`); }
    assert.equal(warmCount(w), w.chunkCount);
    for (let k = 1; k <= 40; k++) { assert.ok(play.stepForward()); close(w.temp, seen[k], `on to ${k}`); }
});

test('stepping back also takes back a change that was not saved yet', () => {
    const w = make(96, 32);
    const play = new Playback(w);
    box(w, 10, 28, 4, 4, STONE);
    heatUp(w, 10, 28, 4, 4, 200);
    w.markEdits();
    play.save();
    const saved = w.temp.slice();
    box(w, 80, 28, 4, 4, STONE);
    w.markEdits();
    play.save();
    heatUp(w, 10, 28, 4, 4, 230); // the heat moved on, but that chunk was not due for saving
    play.stepBack();
    close(w.temp, saved, 'back');
});

test('something thrown lands as hot as it was', () => {
    const w = make();
    box(w, 0, 59, 100, 1, STONE);
    box(w, 50, 30, 1, 1, GRAVEL);
    w.temp[30 * 100 + 50] = 640;
    assert.ok(fling(w, 30 * 100 + 50, 50, 30, 45, 32, 3));
    assert.ok(w.temp.every(t => t === 20), 'it took its heat with it');
    run(w, 200);
    const i = w.cells.indexOf(GRAVEL);
    assert.ok(i >= 0);
    assert.equal(w.temp[i], 640);
});
