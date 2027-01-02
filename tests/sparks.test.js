// Lightning that is painted while the game is paused: it waits as sparks and strikes later.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPE } from '../src/elements.js';
import { MOST_SPARKS, leaveSparks, strikeSparks } from '../src/sparks.js';
import { KIND, SLOT, PX, PY, BOLT, SPENT } from '../src/sim/flying.js';
import { step } from '../src/sim/step.js';
import { UndoHistory } from '../src/history/undo.js';
import { Playback } from '../src/history/playback.js';
import { make, box, each } from './helpers.js';

const { STONE } = TYPE;
const floor = (w = make(400, 150)) => { box(w, 0, 140, w.width, 10, STONE); return w; };
const places = w => w.sparks.map(({ x, up }) => [x, w.height - up]);
const bolts = w => { const { data: d, n } = w.flying, all = []; for (let p = 0; p < n * SLOT; p += SLOT) if ((d[p + KIND] & ~SPENT) === BOLT) all.push([d[p + PX], d[p + PY]]); return all; };

test('a tap with a small brush leaves one spark where it was, and a large one up to six beside each other', () => {
    const w = floor();
    leaveSparks(w, 200, 40, 5);
    assert.equal(w.sparks.length, 1);
    const [[x, y]] = places(w);
    assert.ok(Math.abs(x - 200) <= 3 && Math.abs(y - 40) <= 3, `${x}, ${y}`);
    w.sparks = [];
    leaveSparks(w, 200, 60, 50);
    assert.equal(w.sparks.length, 6);
    for (const [px, py] of places(w)) assert.ok(Math.hypot(px - 200, py - 60) <= 27, `${px}, ${py}`);
    assert.equal(w.flying.n, 0, 'nothing strikes yet');
});

test('only the last twelve wait, and nothing waits outside of the world', () => {
    const w = floor();
    for (let k = 0; k < 15; k++) leaveSparks(w, 20 + 20 * k, 40, 1);
    assert.equal(w.sparks.length, MOST_SPARKS);
    assert.ok(Math.abs(places(w)[0][0] - 80) <= 1);
    w.sparks = [];
    leaveSparks(w, 0, 40, 50);
    assert.ok(w.sparks.length > 0 && w.sparks.length < 6);
    for (const [x] of places(w)) assert.ok(x >= 0);
});

test('sparks that are far apart strike at once, each from its own place', () => each((world, where) => {
    const w = floor(world(400, 150)), at = [60, 180, 300];
    for (const x of at) leaveSparks(w, x, 40, 1);
    strikeSparks(w, 1);
    assert.equal(w.sparks.length, 0, where);
    const from = bolts(w);
    for (const x of at) assert.ok(from.some(([bx, by]) => Math.hypot(bx - x, by - 40) < 5), `${x}, ${where}`);
}));

test('sparks that are close together strike one after the other, and no more than three in a second', () => each((world, where) => {
    const w = floor(world(200, 150)), struck = [];
    for (let k = 0; k < 6; k++) leaveSparks(w, 100, 40, 1);
    for (let t = 0; t < 600 && w.sparks.length > 0; t += w.coarse ? 2 : 1) {
        const before = w.sparks.length;
        strikeSparks(w, w.coarse ? 2 : 1);
        assert.ok(before - w.sparks.length <= 1, where);
        if (before > w.sparks.length) struck.push(t);
        step(w, w.coarse ? 2 : 1);
    }
    assert.equal(struck.length, 6, where);
    assert.equal(struck[0], 0);
    for (let k = 3; k < 6; k++) assert.ok(struck[k] - struck[k - 3] >= 118, `${struck}, ${where}`);
}, 2));

test('undo takes back one tap, and rewinding shows the sparks as they were', () => {
    const w = floor(), undo = new UndoHistory(w), play = new Playback(w);
    undo.record(); leaveSparks(w, 60, 40, 1);
    undo.record(); leaveSparks(w, 200, 40, 1);
    undo.undo(); assert.equal(w.sparks.length, 1);
    undo.redo(); assert.equal(w.sparks.length, 2);
    play.save();
    strikeSparks(w, 1); step(w, 2); play.save();
    assert.equal(w.sparks.length, 0);
    play.stepBack(); assert.equal(w.sparks.length, 2);
    play.stepBack(); assert.equal(w.sparks.length, 0);
    play.stepForward(); assert.equal(w.sparks.length, 2);
    play.stepForward(); assert.equal(w.sparks.length, 0);
    w.sparks = [{ x: 1, up: 1, wait: 0 }];
    w.clear(); assert.equal(w.sparks.length, 0);
});

test('a spark keeps its height above the floor when the window changes', () => {
    const w = floor();
    leaveSparks(w, 200, 40, 1);
    const { up } = w.sparks[0];
    w.resize(500, 200);
    assert.equal(w.sparks[0].up, up);
    strikeSparks(w, 1);
    assert.ok(bolts(w).some(([x, y]) => Math.hypot(x - 200, y - (200 - up)) < 5));
});
