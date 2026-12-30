import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPE, CAP, AMBIENT } from '../src/elements.js';
import { UndoHistory } from '../src/history/undo.js';
import { Playback } from '../src/history/playback.js';
import { fling } from '../src/sim/blast.js';
import { step } from '../src/sim/step.js';
import { make, box, hotBox, run, each, temp, warmCount, awakeCount, insulate } from './helpers.js';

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
    for (let t = 0; t < 400 && w.count(GRAVEL) === 0; t++) step(w);
    const degrees = w.temp[w.cells.indexOf(GRAVEL)]; // it may have cooled for one tick
    assert.ok(degrees > 570 && degrees <= 640, `${degrees}`);
});

// --- Heat flow ---

// All the heat in the world, in joules above room temperature.
const joules = w => w.cells.reduce((sum, t, i) => sum + CAP[t] * (w.temp[i] - AMBIENT), 0);
const extremes = w => { let low = Infinity, high = -Infinity; w.cells.forEach((t, i) => { if (CAP[t]) { low = Math.min(low, w.temp[i]); high = Math.max(high, w.temp[i]); } }); return [low, high]; };

test('heat only moves: none is made or lost, and nothing passes the hottest or coldest start', () => each((world, at) => {
    const w = world(70, 70);
    insulate(w);
    const kinds = [STONE, GLASS, WOOD, STONE, GLASS];
    for (let y = 0; y < 70; y++) for (let x = 0; x < 70; x++) {
        w.set(y * 70 + x, x, y, kinds[Math.floor(w.rand() * kinds.length)], -60 + 320 * w.rand());
    }
    const before = joules(w), [low, high] = extremes(w);
    const scale = w.cells.reduce((sum, t, i) => sum + CAP[t] * Math.abs(w.temp[i] - AMBIENT), 0);
    for (let k = 0; k < 20; k++) {
        run(w, 100); // 50 passes
        const [l, h] = extremes(w);
        assert.ok(l >= low - 0.01 && h <= high + 0.01, `${l} to ${h}, started ${low} to ${high}, ${at}`);
    }
    assert.ok(Math.abs(joules(w) - before) < scale * 0.001, `${before} and ${joules(w)}, ${at}`);
    const [l, h] = extremes(w);
    assert.ok(h - l < 60, `still ${l} to ${h}, ${at}`);
}, 1));

test('heat crosses the border of a chunk like any other place, and has no favorite side', () => each((world, at) => {
    const w = world(128, 32);
    insulate(w);
    box(w, 0, 16, 128, 1, STONE);
    hotBox(w, 60, 16, 8, 1, STONE, 700); // the border is between 63 and 64
    run(w, 600);
    const row = x => temp(w, x, 16);
    for (let d = 0; d < 40; d++) assert.ok(Math.abs(row(63 - d) - row(64 + d)) < 6, `${row(63 - d)} and ${row(64 + d)}, ${d} from the middle, ${at}`);
    for (let x = 64; x < 110; x++) assert.ok(row(x) >= row(x + 1) - 0.01, `${x}, ${at}`);
    assert.ok(row(72) > 80, `${row(72)} eight cells past the border, ${at}`);
}, 2));

test('a thick stone wall warms up on its far side', () => each((world, at) => {
    const w = world(100, 40);
    box(w, 30, 0, 20, 40, STONE);
    for (let t = 0; t < 7200; t += 10) { hotBox(w, 30, 0, 2, 40, STONE, 800); run(w, 10); }
    assert.ok(temp(w, 49, 20) > 35, `${temp(w, 49, 20)}, ${at}`);
    assert.ok(temp(w, 49, 20) < temp(w, 40, 20) && temp(w, 40, 20) < 300, at);
}, 1));

test('everything goes back to exactly room temperature, and then costs nothing', () => each((world, at) => {
    const w = world(100, 60);
    hotBox(w, 20, 52, 20, 8, STONE, 400);
    hotBox(w, 60, 50, 10, 10, GLASS, -60);
    let t = 0;
    while (warmCount(w) && t < 240) { run(w, 60); t++; }
    assert.ok(t > 10 && t < 240, `${t} s, ${at}`);
    assert.ok(w.temp.every(v => v === AMBIENT), at);
    assert.equal(awakeCount(w), 0, at);
}, 2));

test('one and two ticks per step give the same temperatures', () => {
    const after = coarse => {
        const w = Object.assign(make(100, 60), { coarse });
        hotBox(w, 20, 40, 40, 20, STONE, 700);
        box(w, 60, 40, 20, 20, GLASS);
        run(w, 900);
        return [temp(w, 40, 50), temp(w, 21, 41), temp(w, 62, 50)];
    };
    const fine = after(false), coarse = after(true);
    fine.forEach((v, k) => assert.ok(Math.abs(v - coarse[k]) < (v - AMBIENT) * 0.05, `${fine} and ${coarse}`));
});

test('huge worlds run half as many passes and still warm up at the same speed', () => {
    const after = (width, height) => {
        const w = make(width, height);
        hotBox(w, 20, 0, 20, 40, STONE, 600);
        box(w, 40, 0, 20, 40, STONE);
        box(w, 0, 40, 100, 1, STONE);
        run(w, 300);
        return [temp(w, 30, 20), temp(w, 45, 20)];
    };
    const small = after(100, 41), huge = after(1000, 620);
    small.forEach((v, k) => assert.ok(Math.abs(v - huge[k]) < (v - AMBIENT) * 0.1, `${small} and ${huge}`));
});

test('hot stone keeps cooling after an undo, a rewind and a resize', () => {
    const w = make();
    const undo = new UndoHistory(w), play = new Playback(w);
    hotBox(w, 30, 50, 10, 10, STONE, 500);
    w.markEdits();
    const cools = where => { const before = temp(w, 35, 55); run(w, 60); assert.ok(temp(w, 35, 55) < before - 1, `${where}: ${before} and ${temp(w, 35, 55)}`); };
    cools('at first');
    undo.record();
    w.clear();
    undo.undo();
    cools('after an undo');
    play.reset();
    for (let k = 0; k < 240; k++) { step(w); play.save(); }
    while (play.stepBack());
    cools('after a rewind');
    w.resize(140, 60);
    cools('after a resize');
});

test('rewinding while heat flows brings back the cells and the last saved temperatures', () => {
    const w = make();
    const play = new Playback(w), frames = [];
    hotBox(w, 30, 40, 20, 20, STONE, 600);
    box(w, 50, 40, 20, 20, GLASS);
    box(w, 30, 5, 20, 10, SAND);
    w.markEdits();
    const saved = () => ({ cells: w.cells.slice(), temps: play.shownTemps.slice() });
    for (let k = 0; k < 400; k++) { step(w); play.save(); if (play.frames.length > frames.length) frames.push(saved()); }
    for (let k = frames.length - 2; k >= 0; k--) {
        assert.ok(play.stepBack());
        assert.deepEqual(w.cells, frames[k].cells, `cells of frame ${k}`);
        assert.deepEqual(play.shownTemps, frames[k].temps, `temperatures of frame ${k}`);
    }
    for (let i = 0; i < w.size; i++) {
        const x = i % 100, y = Math.floor(i / 100), c = (y >> 5) * w.chunksX + (x >> 5);
        assert.equal(w.temp[i], play.shownTemps[c * 1024 + (y % 32) * 32 + x % 32] / 8);
    }
});

test('a flame warms what it touches and gets shorter, and warm steam gives its heat back', () => each((world, at) => {
    const w = world(40, 40);
    box(w, 10, 20, 20, 10, STONE);
    for (let t = 0; t < 120; t++) { for (let x = 10; x < 30; x++) if (w.cells[19 * 40 + x] === EMPTY) w.set(19 * 40 + x, x, 19, FIRE); run(w, 1); }
    assert.ok(temp(w, 20, 20) > 60, `${temp(w, 20, 20)}, ${at}`);
    assert.ok(temp(w, 20, 20) < 1100, at);
    const v = world(40, 40);
    box(v, 10, 10, 20, 2, STONE);
    box(v, 10, 12, 1, 10, STONE); box(v, 29, 12, 1, 10, STONE);
    box(v, 11, 12, 18, 6, STEAM);
    run(v, 60);
    assert.ok(temp(v, 20, 11) > 25 && temp(v, 20, 11) <= 100, `${temp(v, 20, 11)}, ${at}`);
}, 1));
