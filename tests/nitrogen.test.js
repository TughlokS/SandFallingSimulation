// Nitrogen: a gas at -190 degrees that pours down like fog and takes the heat out of things.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPE, BY_ID, CAP, START } from '../src/elements.js';
import { shoot, describe, firstHit } from '../src/sim/jet.js';
import { step } from '../src/sim/step.js';
import { UndoHistory } from '../src/history/undo.js';
import { Playback } from '../src/history/playback.js';
import { make, box, hotBox, run, each, between, awakeCount, meanRow, secondsUntil, flames, burning, wood } from './helpers.js';

const { EMPTY, SAND, WATER, STONE, FIRE, WOOD, SMOKE, STEAM, OIL, LAVA, NANOBOT, GRAVEL, GLASS, ICE, NITROGEN } = TYPE;

// Hold the jet for a while, in steps of one or two ticks.
function jet(w, seconds, force, { x = 60, y = 8, dx = 0, dy = 1, type = NITROGEN } = {}) {
    for (let t = 0; t < seconds * 120; t++) {
        shoot(w, x, y, dx, dy, force, type);
        if (!w.coarse || t % 2) step(w, w.coarse ? 2 : 1);
    }
}

test('nitrogen alone is gone within eight seconds, and costs nothing after that', () => each((world, at) => {
    const w = world(120, 60);
    box(w, 45, 5, 30, 15, NITROGEN);
    between(secondsUntil(w, 20, w => w.count(NITROGEN) === 0), 2, 8, at);
    between(secondsUntil(w, 20, w => awakeCount(w) === 0), 0, 2, at);
    assert.ok(w.temp.every(t => t === 20), at);
}));

test('it pours down, spreads along the floor and lets smoke through', () => each((world, at) => {
    const w = world(120, 60);
    box(w, 50, 10, 20, 10, NITROGEN);
    run(w, 90);
    assert.ok(w.count(NITROGEN) > 100, at);
    assert.ok(meanRow(w, NITROGEN) > 50, `${meanRow(w, NITROGEN)}, ${at}`);
    let left = 120, right = 0;
    w.cells.forEach((t, i) => { if (t === NITROGEN) { left = Math.min(left, i % 120); right = Math.max(right, i % 120); } });
    assert.ok(right - left > 30, `${right - left} wide, ${at}`);
    const v = world(60, 40);
    box(v, 0, 20, 60, 10, NITROGEN);
    box(v, 0, 30, 60, 10, SMOKE);
    run(v, 60);
    assert.ok(meanRow(v, SMOKE) < meanRow(v, NITROGEN), at);
}));

test('a cloud over a pond freezes its surface to one sheet', () => each((world, at) => {
    const w = world(120, 60);
    box(w, 0, 40, 120, 20, STONE);
    box(w, 30, 40, 60, 8, WATER);
    box(w, 45, 15, 30, 15, NITROGEN);
    run(w, 180);
    const ice = w.count(ICE);
    assert.ok(ice >= 120, `${ice}, ${at}`);
    // The largest group of cells that touch, corners included.
    const seen = new Set();
    let largest = 0;
    for (let i = 0; i < w.size; i++) {
        if (w.cells[i] !== ICE || seen.has(i)) continue;
        const group = [i];
        seen.add(i);
        for (const n of group) for (const d of [-1, 1, -120, 120, -121, -119, 119, 121]) {
            if (w.cells[n + d] === ICE && !seen.has(n + d)) { seen.add(n + d); group.push(n + d); }
        }
        largest = Math.max(largest, group.length);
    }
    assert.ok(largest > ice * 0.95, `${largest} of ${ice}, ${at}`);
}));

test('its jet puts out burning wood', () => each((world, at) => {
    const after = force => {
        const w = world(120, 60);
        box(w, 0, 50, 120, 10, STONE);
        box(w, 50, 40, 20, 10, WOOD);
        for (let t = 0; t < 120; t++) { flames(w, 50, 70, 39); run(w, 1); }
        const lit = burning(w), left = [];
        for (let s = 0; s < 3; s++) { if (force) jet(w, 1, force); else run(w, 60); left.push(burning(w)); }
        return { lit, left, wood: wood(w) };
    };
    const { lit, left, wood: saved } = after(0.2), alone = after(0);
    assert.ok(lit > 15 && alone.left[2] > lit, `${lit} and ${alone.left}, ${at}`);
    assert.deepEqual(left.slice(1), [0, 0], at);
    assert.ok(saved > 170, `${saved}, ${at}`);
}));

test('a cloud of it puts out burning oil', () => each((world, at) => {
    const w = world(120, 60);
    box(w, 20, 40, 80, 20, STONE);
    box(w, 30, 40, 60, 8, OIL);
    for (let t = 0; t < 30; t++) { flames(w, 30, 90, 39); run(w, 1); }
    assert.ok(burning(w) > 40, `${burning(w)}, ${at}`);
    box(w, 20, 20, 80, 20, NITROGEN);
    run(w, 60);
    assert.equal(burning(w), 0, at);
    assert.ok(w.count(OIL) > 300, `${w.count(OIL)}, ${at}`);
}));

test('flames die in it', () => each((world, at) => {
    const left = around => {
        const w = world(60, 40);
        box(w, 0, 20, 60, 20, around);
        for (let x = 5; x < 55; x += 3) w.set(30 * 60 + x, x, 30, FIRE);
        run(w, 12);
        return w.count(FIRE);
    };
    assert.ok(left(EMPTY) > 12, at);
    assert.ok(left(NITROGEN) < 3, `${left(NITROGEN)}, ${at}`);
    const w = world(120, 40); // and in a jet of it
    for (let t = 0; t < 30; t++) { box(w, 60, 19, 4, 3, FIRE); jet(w, 1 / 20, 0.6, { x: 20, y: 20, dx: 1, dy: 0 }); }
    assert.ok(w.count(FIRE) < 6, `${w.count(FIRE)}, ${at}`);
}));

test('glass cracks from the cold, and so does hot stone', () => each((world, at) => {
    const pour = (type, degrees) => {
        const w = world(120, 60);
        hotBox(w, 30, 45, 60, 3, type, degrees);
        box(w, 0, 48, 120, 12, STONE);
        box(w, 45, 25, 30, 15, NITROGEN);
        run(w, 120);
        return w;
    };
    assert.ok(pour(GLASS, 20).count(SAND) > 40, at);
    assert.ok(pour(STONE, 500).count(GRAVEL) > 3, at);
    assert.equal(pour(STONE, 200).count(GRAVEL), 0, at);
    const w = world(120, 60);
    box(w, 30, 45, 60, 3, GLASS);
    jet(w, 0.5, 0.2);
    assert.ok(w.count(GLASS) < 170, `${w.count(GLASS)}, ${at}`);
}, 2));

test('steam that meets it turns back to water', () => each((world, at) => {
    const waterAfter = cloud => {
        const w = world(60, 60);
        box(w, 0, 0, 60, 2, STONE);
        box(w, 20, 20, 20, 10, cloud);
        box(w, 20, 30, 20, 10, STEAM);
        run(w, 60);
        return w.count(WATER) + w.count(ICE);
    };
    assert.ok(waterAfter(NITROGEN) > 80, `${waterAfter(NITROGEN)}, ${at}`);
    assert.ok(waterAfter(EMPTY) < 20, `${waterAfter(EMPTY)}, ${at}`);
}));

test('a pool of lava sets under it, and so do drops of lava that fall into it', () => each((world, at) => {
    const w = world(120, 60);
    box(w, 0, 40, 120, 20, STONE);
    box(w, 40, 40, 40, 4, LAVA);
    jet(w, 9, 0.5);
    assert.ok(w.count(LAVA) < 100, `${w.count(LAVA)}, ${at}`);
    assert.ok(w.count(STONE) > 2240 + 40, `${w.count(STONE)}, ${at}`);
    const drops = around => {
        const w = world(60, 60);
        for (let y = 2; y < 20; y += 3) for (let x = 20; x < 40; x += 3) w.set(y * 60 + x, x, y, LAVA);
        box(w, 0, 25, 60, 35, around);
        run(w, 180);
        return w.count(LAVA);
    };
    assert.ok(drops(NITROGEN) < drops(EMPTY) * 0.75, `${drops(NITROGEN)} and ${drops(EMPTY)}, ${at}`);
}, 2));

test('its jet cools everything, lights nothing and arms no nano bots', () => each((world, at) => {
    for (const { id } of [WATER, STONE, WOOD, SAND, OIL, LAVA, ICE].map(t => BY_ID[t])) for (const force of [0.2, 1]) {
        const w = world(120, 60);
        box(w, 30, 40, 60, 20, id);
        jet(w, 1, force);
        for (let i = 0; i < w.size; i++) {
            const where = `${BY_ID[w.cells[i]].key} from ${BY_ID[id].key} at ${force}, ${at}`;
            assert.ok(w.temp[i] >= -190.01, `${w.temp[i]}, ${where}`);
            if (CAP[w.cells[i]] !== 0) assert.ok(w.seen(i) <= Math.max(20, START[id]) + 0.01, `${w.seen(i)}, ${where}`);
        }
        assert.equal(burning(w), 0, at);
        const own = Array.from(w.temp).filter((t, i) => w.cells[i] === id);
        assert.ok(Math.min(...own) < START[id] - 20, `${BY_ID[id].key} stays warm, ${at}`);
    }
    const w = world(120, 60);
    box(w, 58, 50, 4, 10, NANOBOT);
    jet(w, 0.5, 0.6);
    assert.equal(Array.from(w.life).filter((l, i) => w.cells[i] === NANOBOT && l < 0).length, 0, at);
}, 1));

test('shot at the floor of the screen, it lies there as fog', () => each((world, at) => {
    const w = world(120, 60);
    jet(w, 0.5, 0.7);
    run(w, 30);
    assert.ok(w.count(NITROGEN) > 150, `${w.count(NITROGEN)}, ${at}`);
    assert.ok(meanRow(w, NITROGEN) > 50, `${meanRow(w, NITROGEN)}, ${at}`);
}));

test('the values beside the cursor say that it is cold and freezes water', () => {
    for (let k = 0; k <= 20; k++) assert.equal(describe(NITROGEN, k / 20).effect, 'Freezes water', `${k * 5}`);
    between(describe(NITROGEN, 0).celsius, -190, -185, 'gentle');
    assert.equal(describe(NITROGEN, 1).celsius, -150);
    const w = make(120, 60);
    box(w, 30, 40, 60, 8, WATER);
    assert.equal(firstHit(w, 60, 8, 0, 1, 0.5, NITROGEN).y >= 40, true);
});

test('undo and stepping back bring back a cold scene exactly', () => {
    const w = make(120, 60), undo = new UndoHistory(w), play = new Playback(w);
    const scene = () => ({ cells: Array.from(w.cells), life: Array.from(w.life), temp: Array.from(w.temp, t => Math.round(t * 8) / 8) });
    box(w, 0, 40, 120, 20, STONE);
    box(w, 30, 40, 60, 8, WATER);
    box(w, 45, 25, 30, 12, NITROGEN);
    w.markEdits();
    play.save();
    const start = scene();
    for (let t = 0; t < 40; t++) { step(w); play.save(); }
    const later = scene();
    assert.ok(later.temp.includes(-190));
    undo.record();
    w.clear();
    undo.undo();
    assert.deepEqual(scene(), later);
    play.save();
    while (play.canStepBack) play.stepBack();
    play.stepForward();
    assert.deepEqual(scene(), start);
});
