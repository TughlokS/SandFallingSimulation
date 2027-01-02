// Jets that go on firing by themselves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPE, BY_ID } from '../src/elements.js';
import { MOST_LOCKED, lockJet, changeJet, stopJet, stopJets, placeOf, fireJets } from '../src/locked-jets.js';
import { forceFor, pullFor } from '../src/tool-state.js';
import { step } from '../src/sim/step.js';
import { X, Y, VX, VY, KIND, SHADE, FUSE, SLOT, SPENT } from '../src/sim/flying.js';
import { UndoHistory } from '../src/history/undo.js';
import { Playback } from '../src/history/playback.js';
import { make, box, each, run, particles } from './helpers.js';

const { SAND, WATER, STEEL, STONE, ELECTRIC, LIGHT, GRAVEL } = TYPE;
// up counts from the floor, and an angle of 0 fires to the right.
const jet = (more = {}) => ({ x: 20, up: 50, angle: 0, force: 0.5, type: WATER, spread: 0.5, ...more });
const inAir = (w, type) => {
    const { data: d, n } = w.flying, all = [];
    for (let p = 0; p < n * SLOT; p += SLOT) if ((d[p + KIND] & ~SPENT) === type) all.push({ x: d[p + X], y: d[p + Y], vx: d[p + VX], vy: d[p + VY], look: d[p + SHADE], fuse: d[p + FUSE] });
    return all;
};
const fire = (w, ticks) => { fireJets(w, ticks, jet => placeOf(jet, w, w.width, w.height)); step(w, ticks); };

test('a locked jet goes on firing its own material from its place, the way it points', () => each((world, at) => {
    const w = world(600, 100), ticks = w.coarse ? 2 : 1;
    lockJet(w, jet({ x: 500, angle: Math.PI })); // to the left
    for (let t = 0; t < 30; t += ticks) {
        fire(w, ticks);
        const all = inAir(w, WATER);
        assert.ok(all.length > 0, `nothing in the air, ${at}`);
        for (const one of all) assert.ok(one.x < 503 && one.vx < 0, `${one.x}, ${one.vx}, ${at}`);
    }
}));

test('no more than four jets can be locked', () => {
    const w = make(200, 100);
    for (let k = 0; k < MOST_LOCKED; k++) assert.ok(lockJet(w, jet()));
    assert.equal(MOST_LOCKED, 4);
    assert.equal(lockJet(w, jet()), null);
    assert.equal(w.jets.length, 4);
    assert.equal(new Set(w.jets.map(j => j.id)).size, 4);
    stopJet(w, w.jets[1].id);
    assert.ok(lockJet(w, jet()));
    stopJets(w);
    assert.equal(w.jets.length, 0);
});

test('a jet can be turned, moved and made stronger while the others stay as they are', () => {
    const w = make(200, 100), a = lockJet(w, jet()), b = lockJet(w, jet({ type: SAND }));
    changeJet(w, a.id, { angle: 1, force: 0.9 });
    changeJet(w, a.id, { x: 70, up: 10 });
    assert.deepEqual(w.jets, [{ ...a, angle: 1, force: 0.9, x: 70, up: 10 }, b]);
});

test('undo takes back the locking, the changes and the stopping of a jet', () => {
    const w = make(200, 100), undo = new UndoHistory(w);
    undo.record();
    const { id } = lockJet(w, jet());
    undo.record();
    changeJet(w, id, { angle: 1 });
    undo.record();
    stopJet(w, id);
    const angles = () => w.jets.map(j => j.angle);
    undo.undo();
    assert.deepEqual(angles(), [1]);
    undo.undo();
    assert.deepEqual(angles(), [0]);
    undo.undo();
    assert.deepEqual(angles(), []);
    undo.redo(); undo.redo();
    assert.deepEqual(angles(), [1]);
    undo.redo();
    assert.deepEqual(angles(), []);
});

test('rewinding shows the jets as they were, and going on from there keeps them', () => {
    const w = make(200, 100), play = new Playback(w), tick = () => { fire(w, 2); play.save(); }, angles = () => w.jets.map(j => j.angle);
    box(w, 0, 90, 200, 10, STONE);
    for (let t = 0; t < 5; t++) tick();
    const { id } = lockJet(w, jet());
    for (let t = 0; t < 5; t++) tick();
    changeJet(w, id, { angle: 1 }); // while it is paused
    play.save();
    for (let t = 0; t < 5; t++) tick();
    stopJet(w, id);
    tick();
    const seen = [];
    while (play.stepBack()) seen.push(angles().join());
    assert.deepEqual(seen.filter((a, k) => a !== seen[k - 1]), ['1', '0', '']);
    while (play.canStepForward && angles()[0] !== 1) play.stepForward();
    assert.deepEqual(angles(), [1]);
    tick();
    assert.equal(play.canStepForward, false);
    assert.deepEqual(angles(), [1]);
    assert.ok(w.flying.n > 0);
});

test('clearing stops the jets, and undo brings them back', () => {
    const w = make(200, 100), undo = new UndoHistory(w);
    lockJet(w, jet());
    undo.record();
    w.clear();
    assert.equal(w.jets.length, 0);
    undo.undo();
    assert.equal(w.jets.length, 1);
});

test('when the window changes, a jet keeps its place above the floor, and one that is cut off waits at the edge', () => {
    const w = make(200, 100), one = lockJet(w, jet({ x: 150, up: 80 }));
    const close = (got, x, y) => { assert.ok(Math.abs(got.x - x) < 1.1 && Math.abs(got.y - y) < 1.1, `${got.x}, ${got.y}`); };
    close(placeOf(one, w, 200, 100), 150, 20);
    w.resize(300, 140);
    assert.equal(w.jets[0], one);
    close(placeOf(one, w, 300, 140), 150, 60); // the floor is at 140 now
    w.resize(90, 50);
    close(placeOf(one, w, 90, 50), 90, 0);
    w.resize(200, 100);
    close(placeOf(one, w, 200, 100), 150, 20);
    // Particles can keep the world larger than the window.
    close(placeOf(one, w, 100, 40), 100, 60);
});

test('four strong jets all get their share of the air, and without jets there is as much room as ever', () => {
    const w = make(1700, 600), types = [SAND, WATER, GRAVEL, TYPE.OIL], before = w.flying.most;
    assert.equal(before, 6000);
    types.forEach((type, k) => lockJet(w, jet({ x: 10, up: 300 + 80 * k, angle: -0.2, force: 1, type })));
    let most = 0;
    for (let t = 0; t < 180; t += 2) { fire(w, 2); assert.equal(w.flying.full, false); most = Math.max(most, w.flying.n); }
    assert.ok(most > before, `${most}`);
    for (const type of types) assert.ok(inAir(w, type).length > 500, `${BY_ID[type].key}: ${inAir(w, type).length}`);
    // What they shot is still in the air, and there is room for more at once.
    stopJets(w);
    fire(w, 2);
    assert.equal(w.flying.full, false);
    const left = inAir(w, WATER).length;
    lockJet(w, jet({ up: 500, force: 1 }));
    fire(w, 2);
    assert.ok(inAir(w, WATER).length > left, 'a new jet fires nothing');
    stopJets(w);
    for (let t = 0; t < 1800; t += 2) fire(w, 2);
    assert.equal(w.flying.n, 0);
    assert.equal(w.flying.most, before);
});

test('two jets of light shine at once, also when two ticks go at once', () => {
    for (const ticks of [1, 2]) {
        const w = make(600, 100);
        lockJet(w, jet({ type: LIGHT, up: 20 }));
        lockJet(w, jet({ type: LIGHT, up: 80 }));
        fire(w, ticks);
        const far = high => Math.max(...inAir(w, LIGHT).filter(r => high ? r.y < 50 : r.y > 50).map(r => r.x));
        assert.ok(far(true) > 30, `${far(true)}, ${ticks}`);
        assert.ok(Math.abs(far(true) - far(false)) < 2, `${far(true)}, ${far(false)}, ${ticks}`);
    }
});

// Large areas that flash more than three times a second can set off seizures, see RESTS in electric.js.
test('four jets of lightning on one place flash no more often than one may', () => each((world, at) => {
    const w = world(200, 120), ticks = w.coarse ? 2 : 1, seen = new Set(), when = [];
    box(w, 0, 100, 200, 20, STONE);
    for (let k = 0; k < 4; k++) lockJet(w, jet({ type: ELECTRIC, x: 40 + 40 * k, up: 110, angle: Math.atan2(90, 60 - 40 * k), force: 1, spread: 0 }));
    for (let t = 0; t < 600; t += ticks) {
        fire(w, ticks);
        for (const one of w.struck) if (!seen.has(one)) { seen.add(one); when.push([t, one[1], one[2]]); }
    }
    assert.ok(when.length > 3, `${when.length} blasts, ${at}`);
    when.forEach(([t, x, y], k) => {
        const before = when.slice(0, k).filter(([since, ax, ay]) => since > t - 120 && Math.hypot(ax - x, ay - y) < 12).length;
        assert.ok(before < 3, `${before + 1} in one second, ${at}`);
    });
}, 2));

test('steel that four jets of lightning charge goes dark between two flashes', () => {
    const w = make(200, 120), at = 105 * 200 + 100, lit = [];
    box(w, 0, 100, 200, 20, STEEL);
    for (let k = 0; k < 4; k++) lockJet(w, jet({ type: ELECTRIC, x: 40 + 40 * k, up: 110, angle: Math.PI / 2, force: 0.5 }));
    for (let t = 0; t < 600; t++) { fire(w, 1); if (w.charge[at] > 24 && !(lit.at(-1) >= t - 1)) lit.push(t); else if (w.charge[at] > 24) lit[lit.length - 1] = t; }
    assert.ok(lit.length > 3, `${lit.length}`);
    assert.ok(lit.length <= 5 * 3, `${lit.length} flashes in 5 seconds`);
});

test('jets that never stop fill the world to the brim and nothing breaks', () => each((world, at) => {
    const w = world(80, 60), ticks = 2;
    for (const [k, type] of [SAND, WATER, TYPE.LAVA, TYPE.ACID].entries()) lockJet(w, jet({ type, x: 10 + 20 * k, up: 50, angle: k, force: 0.25 * (k + 1) }));
    for (let t = 0; t < 120 * 30; t += ticks) fire(w, ticks);
    assert.ok(particles(w) > 80 * 60 * 0.5, `${particles(w)}, ${at}`);
    for (let p = 0; p < w.flying.n * SLOT; p++) assert.ok(Number.isFinite(w.flying.data[p]), at);
    stopJets(w);
    run(w, 300);
    assert.equal(w.flying.n, 0, at);
}, 1));

test('the pull line shows the force that it would give', () => {
    for (const full of [40, 72, 180]) for (const force of [0.01, 0.3, 1]) assert.ok(Math.abs(forceFor(pullFor(force, full), full) - force) < 1e-9);
    assert.equal(forceFor(5, 100), 0);
    assert.equal(forceFor(500, 100), 1);
});
