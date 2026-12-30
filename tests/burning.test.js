// Fire. Fuel has to get hot before it burns, and it needs air.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPE, BY_ID, IN_OIL } from '../src/elements.js';
import { store } from '../src/sim/soak.js';
import { stamp } from '../src/input/tools.js';
import {
    make, box, hotBox, run, each, awakeCount, warmCount, secondsUntil, between, flames, isBurning, burning, wood, hottest
} from './helpers.js';

const { EMPTY, WATER, STONE, FIRE, WOOD, STEAM, OIL, WOOD_OILED, LAVA, ASH, NANOBOT, GRAVEL, ICE } = TYPE;

test('a steady flame lights wood after a moment, and a short one does not', () => each((world, at) => {
    const w = world();
    box(w, 40, 40, 20, 4, WOOD);
    between(secondsUntil(w, 5, w => burning(w) > 0, w => flames(w, 40, 60, 44)), 0.4, 1.5, at);
    const v = world();
    box(v, 40, 40, 20, 4, WOOD);
    for (let t = 0; t < 18; t++) { flames(v, 40, 60, 44); run(v, 1); }
    for (let i = 0; i < v.size; i++) if (v.cells[i] === FIRE) v.set(i, i % 100, Math.floor(i / 100), EMPTY);
    run(v, 120);
    assert.equal(burning(v), 0, `after 0.3 s of flames, ${at}`);
}));

// The oil in it once made it light like loose oil, at 60 degrees.
test('oiled wood takes a moment to light too, and a trace of oil changes little', () => each((world, where) => {
    const lights = units => {
        const w = world(60, 60);
        box(w, 10, 30, 40, 5, units ? TYPE.WOOD_OILED : WOOD);
        for (let i = 0; i < w.size; i++) if (units && w.cells[i] !== EMPTY) store(w, i, i % 60, i / 60 | 0, IN_OIL, units);
        return secondsUntil(w, 10, w => burning(w) > 0, w => flames(w, 10, 50, 29));
    };
    const dry = lights(0), trace = lights(5), full = lights(96);
    between(full, 0.25, 0.7, `full of oil, ${where}`);
    between(trace / dry, 0.6, 1.5, `a trace of oil, ${where}`);
}, 2));

test('a block of wood burns away, and none of it is left', () => {
    for (const type of [WOOD, WOOD_OILED]) each((world, at) => {
        const w = world();
        box(w, 30, 30, 30, 20, type);
        const gone = secondsUntil(w, 80, w => wood(w) === 0, w => { if (w.steps < 180) flames(w, 30, 60, 50); });
        between(gone, 15, 55, `${BY_ID[type].key}, ${at}`);
    }, 2);
});

test('fire crosses a pool of oil in some seconds, and leaves nothing', () => each((world, at) => {
    const w = world();
    box(w, 19, 50, 1, 10, STONE); box(w, 80, 50, 1, 10, STONE);
    box(w, 20, 56, 60, 4, OIL);
    const crossed = secondsUntil(w, 20, w => { for (let y = 55; y < 60; y++) if (isBurning(w, y * 100 + 79)) return true; return false; },
        w => { if (w.steps < 60) flames(w, 20, 24, 55); });
    between(crossed, 2.5, 9, at);
}));

test('fuel without any air does not burn, and next to something glowing it slowly turns to ash', () => each((world, at) => {
    const w = world();
    box(w, 20, 30, 60, 30, STONE);
    hotBox(w, 40, 40, 20, 10, STONE, 800);
    box(w, 46, 43, 8, 4, WOOD);
    let lit = 0;
    secondsUntil(w, 8, () => false, w => { lit = Math.max(lit, burning(w)); });
    assert.equal(lit, 0, at);
    assert.ok(w.count(ASH) > 5, `${w.count(ASH)} ash, ${at}`);
}, 2));

test('smoke and steam are not air: steam smothers a fire', () => each((world, at) => {
    const w = world(40, 40);
    box(w, 9, 0, 1, 40, STONE); box(w, 30, 0, 1, 40, STONE);
    box(w, 10, 36, 20, 4, WOOD);
    for (let y = 0; y < 36; y++) for (let x = 10; x < 30; x++) w.set(y * 40 + x, x, y, STEAM);
    for (let x = 10; x < 30; x++) w.temp[36 * 40 + x] = 320;
    run(w, 2);
    assert.equal(burning(w), 0, at);
}, 2));

test('lava lights wood at once, and nano bots go off when they get hot', () => each((world, at) => {
    const w = world();
    box(w, 30, 50, 40, 10, WOOD);
    box(w, 30, 45, 40, 5, LAVA);
    assert.ok(secondsUntil(w, 5, w => burning(w) > 0) < 1, at);
    const v = world();
    hotBox(v, 30, 58, 40, 2, STONE, 700);
    box(v, 48, 57, 4, 1, NANOBOT);
    assert.ok(secondsUntil(v, 5, v => v.cells.includes(FIRE)) < 3, at);
}, 2));

// --- The fire brush ---

// Hold it for some sixtieths of a second.
function torch(w, x, y, size, time) {
    for (let t = 0; t < time; t++) {
        stamp(w, x, y, size, FIRE);
        w.torch = { x, y, size };
        run(w, 1);
    }
    w.torch = null;
}

test('the fire brush lights wood at its edge and in its middle, and a quick tap does not', () => each((world, at) => {
    for (const [x, y] of [[50, 20], [50, 40]]) {
        const w = world();
        box(w, 20, 20, 60, 40, WOOD);
        torch(w, x, y, 8, 60);
        assert.ok(burning(w) > 10, `${burning(w)} at ${x},${y}, ${at}`);
        const v = world();
        box(v, 20, 20, 60, 40, WOOD);
        torch(v, x, y, 8, 12);
        run(v, 60);
        assert.equal(burning(v), 0, `tapped at ${x},${y}, ${at}`);
    }
}, 2));

test('the fire brush melts ice and heats cooling lava, but boils no pool and melts no wall', () => each((world, at) => {
    const w = world();
    box(w, 0, 20, 100, 40, WATER);
    torch(w, 50, 40, 12, 300);
    assert.equal(w.count(WATER), 4000, at);
    const s = world();
    box(s, 20, 20, 60, 40, STONE);
    torch(s, 50, 20, 12, 300);
    assert.equal(s.count(LAVA), 0, at);
    const i = world();
    box(i, 30, 30, 40, 30, ICE);
    torch(i, 50, 45, 8, 60);
    assert.ok(i.count(ICE) < 1170, `${i.count(ICE)} of 1200, ${at}`);
    const l = world();
    hotBox(l, 0, 40, 100, 20, LAVA, 900);
    torch(l, 50, 50, 10, 120);
    assert.ok(l.temp[5050] > l.temp[5020] + 20, `${l.temp[5050]} and ${l.temp[5020]}, ${at}`);
    const hot = world();
    box(hot, 0, 40, 100, 20, LAVA);
    torch(hot, 50, 50, 10, 60);
    assert.ok(hot.temp[5050] >= hot.temp[5020] - 1, `${hot.temp[5050]} and ${hot.temp[5020]}, ${at}`);
}, 1));

test('drawing over hot or cold things of the same kind makes them fresh', () => each(world => {
    const w = world();
    hotBox(w, 40, 40, 20, 10, STONE, 700);
    stamp(w, 50, 45, 8, STONE);
    assert.equal(w.temp[45 * 100 + 50], 20);
    stamp(w, 50, 45, 8, EMPTY);
    assert.equal(w.temp[45 * 100 + 50], 20);
}, 1));

test('holding a brush still over its own material changes nothing on the screen', () => {
    const w = make();
    for (let k = 0; k < 60; k++) {
        stamp(w, 50, 30, 20, ICE);
        const before = w.shade.slice();
        run(w, 1);
        stamp(w, 50, 30, 20, ICE);
        assert.equal(w.shade.reduce((n, s, i) => n + (w.cells[i] === ICE && before[i] !== s && k > 0 ? 1 : 0), 0), 0);
        assert.ok(w.temp[30 * 100 + 50] < -79);
    }
});

test('wood in hot gravel always comes to rest', () => {
    for (const fuel of [WOOD, WOOD_OILED, OIL]) each((world, at) => {
        const w = world(60, 40);
        for (let y = 20; y < 40; y++) for (let x = 0; x < 60; x++) w.set(y * 60 + x, x, y, ...(w.rand() < 0.06 ? [fuel, 20] : [GRAVEL, 800]));
        const rest = secondsUntil(w, 400, w => awakeCount(w) === 0);
        assert.ok(rest < 400, `${BY_ID[fuel].key}: ${w.count(fuel)} left, ${hottest(w, GRAVEL)} degrees, ${at}`);
    }, 1);
});
