// Liquids that soak into loose and porous things, and fine grains that trickle into coarse ones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPE, BY_ID, OILY, DROP, HOLDS, POROUS } from '../src/elements.js';
import { shoot } from '../src/sim/jet.js';
import { step } from '../src/sim/step.js';
import { SLOT, KIND } from '../src/sim/flying.js';
import { thermometer } from '../src/input/tools.js';
import { UndoHistory } from '../src/history/undo.js';
import { Playback } from '../src/history/playback.js';
import { make, box, hotBox, run, each, at, awakeCount, secondsUntil, between, flames, burning } from './helpers.js';

const { EMPTY, SAND, WATER, STONE, WOOD, STEAM, OIL, WOOD_OILED, LAVA, ASH, GRAVEL, GLASS, WET_SAND, SLUDGE, ICE } = TYPE;
const waterIn = life => life < 0 && life >= -OILY ? -life : 0;
const oilIn = life => Math.abs(life) > OILY ? Math.abs(life) - OILY : 0;
const held = (w, amount) => w.cells.reduce((n, t, i) => n + (POROUS[t] ? amount(w.life[i]) : 0), 0);
// Particles of a liquid, with what has soaked in.
const particlesOf = (w, type) => w.count(type) + held(w, type === OIL ? oilIn : waterIn) / DROP;

// A tank 58 wide with a bed 45 deep and a pool of 10 on top.
const TOP = 55;
function tank(world, bed, liquid, pool = 10) {
    const w = world(60, 100);
    box(w, 0, 40, 1, 60, GLASS); box(w, 59, 40, 1, 60, GLASS);
    box(w, 1, TOP, 58, 45, bed);
    box(w, 1, TOP - pool, 58, pool, liquid);
    return w;
}
// How many levels down it is damp or oily, on average.
function depth(w, amount) {
    let sum = 0;
    for (let x = 10; x < 50; x++) for (let y = 99; y >= TOP; y--) if (amount(w.life[y * 60 + x]) > 0) { sum += y - TOP + 1; break; }
    return sum / 40;
}

test('water and oil sink a certain number of levels into every material, at their own pace', () => {
    const levels = [ // after 1, 5, 20 and 60 seconds
        [SAND, WATER, [5, 11, 16, 17]], [GRAVEL, WATER, [14, 45, 45, 45]], [WOOD, WATER, [1, 2, 4, 4]],
        [SAND, OIL, [3, 7, 10, 11]], [GRAVEL, OIL, [5, 19, 45, 45]], [ASH, OIL, [2, 4, 7, 8]], [WOOD, OIL, [4, 9, 16, 19]]
    ];
    for (const [bed, liquid, planned] of levels) each((world, where) => {
        const w = tank(world, bed, liquid), before = w.count(liquid);
        [1, 5, 20, 60].forEach((seconds, k) => {
            run(w, (seconds - (k ? [1, 5, 20, 60][k - 1] : 0)) * 60);
            const spare = Math.max(1.5, planned[k] * 0.2);
            between(depth(w, liquid === OIL ? oilIn : waterIn), planned[k] - spare, planned[k] + spare,
                `${BY_ID[liquid].key} in ${BY_ID[bed].key} after ${seconds} s, ${where}`);
        });
        // Without a pool on top, water dries up.
        if (w.count(liquid) > 0) between(particlesOf(w, liquid), before - 2, before + 2, `${BY_ID[liquid].key} in ${BY_ID[bed].key}, ${where}`);
    }, 1);
});

test('stone and glass let nothing in', () => each((world, where) => {
    for (const bed of [STONE, GLASS]) for (const liquid of [WATER, OIL]) {
        const w = tank(world, bed, liquid);
        run(w, 600);
        assert.equal(w.count(liquid), 580, where);
        assert.ok(w.life.every((l, i) => w.cells[i] !== bed || l === 0), where);
    }
}, 1));

test('soaking stops, and then it costs nothing', () => {
    for (const bed of [SAND, WOOD, GRAVEL]) for (const liquid of [WATER, OIL]) each((world, where) => {
        const w = tank(world, bed, liquid);
        const most = bed === GRAVEL ? 400 : 180; // all the water runs into gravel, and then that has to dry
        assert.ok(secondsUntil(w, most, w => awakeCount(w) === 0) < most, `${BY_ID[liquid].key} in ${BY_ID[bed].key}: ${awakeCount(w)} chunks, ${where}`);
    }, 1);
});

test('oil stays on top of wet sand, and water on top of oiled wood', () => each((world, where) => {
    const w = tank(world, WET_SAND, OIL);
    run(w, 1200);
    assert.equal(w.count(OIL), 580, where);
    const v = tank(world, WOOD_OILED, WATER);
    run(v, 1200);
    assert.equal(held(v, waterIn), 0, where);
    assert.equal(v.count(WATER), 580, where);
}, 2));

test('water on oily sand pushes some of the oil back out', () => each((world, where) => {
    const w = world(60, 80);
    box(w, 0, 40, 1, 40, GLASS); box(w, 59, 40, 1, 40, GLASS);
    box(w, 1, 65, 58, 15, SAND);
    box(w, 1, 60, 58, 3, OIL);
    run(w, 2400);
    const inside = held(w, oilIn), all = particlesOf(w, OIL);
    box(w, 1, 40, 58, 10, WATER);
    run(w, 1800);
    between(1 - held(w, oilIn) / inside, 0.08, 0.4, where);
    between(particlesOf(w, OIL), all - 2, all + 2, where);
    // It floats up through the water.
    assert.ok(w.count(OIL) > 0, where);
}, 2));

test('damp sand becomes wet sand when it is half full, and dries in the air again', () => each((world, where) => {
    const w = world(60, 40);
    box(w, 9, 20, 1, 20, GLASS); box(w, 50, 20, 1, 20, GLASS);
    box(w, 10, 35, 40, 5, WET_SAND);
    assert.equal(w.life[36 * 60 + 20], -HOLDS[SAND]);
    const looksDry = secondsUntil(w, 90, w => w.count(WET_SAND) === 0);
    between(looksDry, 25, 55, where);
    const dry = looksDry + secondsUntil(w, 90, w => held(w, waterIn) === 0);
    between(dry, 30, 65, where);
    run(w, 60);
    assert.equal(awakeCount(w), 0, where);
    assert.equal(w.count(SAND), 200, where);
}, 2));

test('one level of water on sand is gone in some seconds', () => each((world, where) => {
    const w = tank(world, SAND, WATER, 1);
    between(secondsUntil(w, 30, w => w.count(WATER) <= 2), 3, 12, where);
    between(depth(w, waterIn), 7, 12, where);
}, 2));

test('nothing dries under water, and the top of the bed does once the water is gone', () => each((world, where) => {
    const w = tank(world, SAND, WATER);
    const dampOnTop = () => { let n = 0; for (let x = 1; x < 59; x++) if (waterIn(w.life[TOP * 60 + x]) > 0) n++; return n; };
    assert.ok(secondsUntil(w, 120, w => awakeCount(w) === 0) < 120, where);
    assert.equal(dampOnTop(), 58, where);
    for (let i = 0; i < w.size; i++) if (w.cells[i] === WATER) w.set(i, i % 60, i / 60 | 0, EMPTY);
    assert.ok(secondsUntil(w, 40, () => dampOnTop() === 0) < 40, `${dampOnTop()} are still damp, ${where}`);
}, 2));

test('a wall of sand holds a lake, and a wall of gravel lets it through', () => each((world, where) => {
    const across = type => {
        const w = world(100, 80);
        for (let k = 0; k < 20; k++) box(w, 30 + k, 79 - k, 40 - 2 * k, 1, type);
        run(w, 180);
        for (let y = 66; y < 80; y++) for (let x = 0; x < 50; x++) if (at(w, x, y) === EMPTY) w.set(y * 100 + x, x, y, WATER);
        run(w, 3600);
        return w.cells.reduce((n, t, i) => n + (t === WATER && i % 100 > 50 ? 1 : 0), 0);
    };
    assert.ok(across(SAND) < 5, `${across(SAND)} through sand, ${where}`);
    assert.ok(across(GRAVEL) > 20, `${across(GRAVEL)} through gravel, ${where}`);
}, 1));

test('fine grains trickle into coarse ones, only so deep', () => {
    for (const [fine, coarse, levels] of [[SAND, GRAVEL, 3], [ASH, GRAVEL, 4], [SAND, ASH, 2], [GRAVEL, SAND, 0], [WET_SAND, GRAVEL, 0]]) each((world, where) => {
        const w = tank(world, coarse, fine, 8);
        run(w, 1800);
        let deepest = 0;
        for (let x = 1; x < 59; x++) for (let y = 99; y >= TOP; y--) if (at(w, x, y) === fine) { deepest = Math.max(deepest, y - TOP + 1); break; }
        assert.equal(deepest, levels, `${BY_ID[fine].key} in ${BY_ID[coarse].key}, ${where}`);
        const rest = secondsUntil(w, 60, w => awakeCount(w) === 0);
        assert.ok(rest < 60, `${BY_ID[fine].key} in ${BY_ID[coarse].key}: ${awakeCount(w)} chunks, ${where}`);
    }, 1);
});

// Water ran in circles here: down through the gravel and up again through the sand beside it.
test('stones in wet sand keep nothing going', () => each((world, where) => {
    const w = world(60, 40);
    box(w, 10, 30, 40, 10, WET_SAND);
    for (let y = 30; y < 40; y++) for (let x = 10; x < 50; x++) if (w.rand() < 0.3) box(w, x, y, 1, 1, GRAVEL);
    const rest = secondsUntil(w, 150, w => awakeCount(w) === 0);
    assert.ok(rest < 150, where);
}, 2));

test('gravel does not climb up through a thin layer of sand', () => each((world, where) => {
    const w = world(60, 60);
    box(w, 0, 55, 60, 5, SAND);
    box(w, 0, 54, 60, 1, GRAVEL);
    box(w, 0, 46, 60, 8, SAND);
    run(w, 1800);
    for (let x = 0; x < 60; x++) assert.equal(at(w, x, 54), GRAVEL, where);
}, 1));

// --- Fire ---

test('oily sand burns at the surface and keeps its oil below', () => each((world, where) => {
    const w = world(60, 80);
    box(w, 0, 40, 1, 40, GLASS); box(w, 59, 40, 1, 40, GLASS);
    box(w, 1, 65, 58, 15, SAND);
    box(w, 1, 64, 58, 1, OIL);
    run(w, 2700);
    assert.ok(w.count(OIL) < 12, `${w.count(OIL)} left on top, ${where}`);
    const before = held(w, oilIn);
    const lit = secondsUntil(w, 3, w => burning(w) > 3, w => flames(w, 10, 50, 64));
    assert.ok(lit < 0.5, `lit after ${lit}, ${where}`);
    for (let t = 0; t < 60; t++) { flames(w, 10, 50, 64); run(w, 1); }
    between(secondsUntil(w, 40, w => burning(w) === 0), 2, 16, where);
    between(held(w, oilIn) / before, 0.4, 0.9, where);
}, 2));

test('damp wood takes a while to light, and burned wood has lost its oil', () => each((world, where) => {
    const [dry, damp] = [0, HOLDS[WOOD]].map(units => {
        const w = world();
        box(w, 40, 40, 20, 4, WOOD, -units);
        return secondsUntil(w, 20, w => burning(w) > 5, w => flames(w, 40, 60, 44));
    });
    between(dry, 0.4, 1.5, where);
    between(damp, dry * 2, 8, where);
    const w = world();
    box(w, 40, 40, 20, 10, WOOD_OILED, 150);
    box(w, 30, 10, 40, 29, WATER);
    assert.ok(secondsUntil(w, 40, w => burning(w) === 0) < 40, where);
    assert.equal(w.count(WOOD_OILED), 0, where);
    assert.ok(w.count(WOOD) > 15, where);
}, 2));

test('heat dries soaked things, and lava bakes some wet sand into stone', () => each((world, where) => {
    const w = world(60, 40);
    hotBox(w, 0, 30, 60, 10, STONE, 700);
    box(w, 0, 28, 60, 2, WET_SAND);
    let steam = 0;
    between(secondsUntil(w, 30, w => held(w, waterIn) === 0, w => { steam = Math.max(steam, w.count(STEAM)); }), 0.5, 15, where);
    assert.ok(steam > 3, `${steam} steam, ${where}`);
    const v = world(60, 40);
    box(v, 0, 30, 60, 10, WET_SAND);
    box(v, 0, 24, 60, 4, LAVA);
    run(v, 1200);
    assert.ok(v.count(STONE) + v.count(LAVA) > 240, `${v.count(STONE)} stone, ${where}`);
}, 2));

// --- Things that move ---

test('soaked grains keep what they hold when they fall, are thrown or are saved', () => {
    const w = make(60, 60);
    box(w, 20, 10, 10, 10, SAND, -OILY - 30);
    box(w, 40, 10, 10, 10, GRAVEL, -OILY - 50);
    run(w, 120);
    between(particlesOf(w, OIL), 8000 / DROP - 2, 8000 / DROP + 2, 'oil after a fall');
    const v = make(100, 60);
    box(v, 40, 40, 40, 20, SAND, -OILY - 20);
    for (let t = 0; t < 30; t++) { shoot(v, 10, 50, 1, 0, 0.8, STEAM); step(v); }
    run(v, 600);
    let flying = 0;
    for (let p = 0; p < v.flying.n * SLOT; p += SLOT) if (v.flying.data[p + KIND] === SAND) flying++;
    assert.equal(flying, 0);
    between(held(v, oilIn), v.count(SAND) * 20 * 0.98, v.count(SAND) * 20 * 1.02, 'oil after a blow');
});

test('undo, rewind and resize bring every amount back', () => {
    const w = make(97, 61, 5);
    box(w, 0, 30, 97, 31, SAND); box(w, 0, 20, 97, 10, WATER); box(w, 0, 10, 97, 5, OIL);
    const play = new Playback(w), seen = [];
    for (let k = 0; k < 120; k++) { step(w); step(w); play.save(); seen.push([w.cells.slice(), w.life.slice()]); }
    for (let k = 118; k > 20; k--) { play.stepBack(); assert.deepEqual([w.cells, w.life], seen[k], `${k}`); }
    const undo = new UndoHistory(w), was = [w.cells.slice(), w.life.slice()], before = held(w, waterIn);
    undo.record();
    run(w, 60);
    undo.undo();
    assert.deepEqual([w.cells, w.life], was);
    w.resize(97, 90);
    assert.equal(held(w, waterIn), before);
    run(w, 120);
    assert.ok(held(w, waterIn) > before);
});

test('jets soak what they hit, and no liquid is made or lost by it', () => each((world, where) => {
    for (const liquid of [WATER, OIL]) {
        const w = world(100, 60);
        box(w, 60, 20, 40, 40, SAND);
        for (let t = 0; t < 60; t++) { shoot(w, 20, 40, 1, 0, 0.35, liquid); step(w); }
        assert.ok(held(w, liquid === OIL ? oilIn : waterIn) > 800, `${held(w, liquid === OIL ? oilIn : waterIn)} units of ${BY_ID[liquid].key}, ${where}`);
    }
}, 2));

test('soaking goes as deep and as fast in a huge world and with coarse steps', () => {
    const after = (make1, coarse) => {
        const w = Object.assign(make1(), { coarse });
        box(w, 0, 40, 1, 60, GLASS); box(w, 59, 40, 1, 60, GLASS);
        box(w, 1, TOP, 58, 45, SAND); box(w, 1, TOP - 10, 58, 10, WATER);
        run(w, 300);
        let sum = 0;
        for (let x = 10; x < 50; x++) for (let y = 99; y >= TOP; y--) if (waterIn(w.life[y * w.width + x]) > 0) { sum += y - TOP + 1; break; }
        return sum / 40;
    };
    const fine = after(() => make(60, 100), false), coarse = after(() => make(60, 100), true), huge = after(() => make(6100, 100), false);
    between(coarse, fine - 1.5, fine + 1.5, `coarse, fine ${fine}`);
    between(huge, fine - 1.5, fine + 1.5, `huge, fine ${fine}`);
});

test('the thermometer says what is damp, oily or drying', () => {
    const w = make();
    const read = (type, life, degrees = 20) => { w.set(3050, 50, 30, type, degrees); w.life[3050] = life; return thermometer(w, 50, 30).state; };
    assert.equal(read(SAND, 0), '');
    assert.equal(read(SAND, -20), 'damp');
    assert.equal(read(SAND, -20, 100), 'drying');
    assert.equal(read(WET_SAND, -84), '');
    assert.equal(read(WET_SAND, -84, 100), 'drying');
    assert.equal(read(GRAVEL, -OILY - 20), 'oily');
    assert.equal(read(SAND, OILY + 20, 480), 'burning');
    assert.equal(read(WOOD_OILED, -OILY - 96), '');
    assert.equal(read(ICE, 0, -30), '');
    assert.equal(read(SLUDGE, -144), '');
});
