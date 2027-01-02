// Several cores for one world, see src/sim/crew.js. That things fall as far as with one core
// takes many more runs to see, so that is in perf/cores.mjs and perf/behavior.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { TYPE, STATE, STATE_OF, DROP, isOily, OILY, CAP } from '../src/elements.js';
import { World, CHUNK, MOST_LIT } from '../src/sim/world.js';
import { step } from '../src/sim/step.js';
import { Crew } from '../src/sim/crew.js';
import { SLOT, KIND, DUST } from '../src/sim/flying.js';
import { zap, isLit } from '../src/sim/electric.js';
import { UndoHistory } from '../src/history/undo.js';
import { Playback } from '../src/history/playback.js';
import { box, hotBox, particles, between } from './helpers.js';
import { hire, allHere } from '../perf/node-crew.mjs';

const { EMPTY, SAND, WET_SAND, GRAVEL, WATER, OIL, STONE, STEEL, WOOD, GLASS, LAVA, MOLTEN_METAL, NANOBOT, STEAM, FIRE, SMOKE, ACID, NITROGEN, SLUDGE } = TYPE;
const WIDE = 800, CORES = 4;

// A wide world with other cores, that also lets them help when there is little to do.
async function wide(t, { width = WIDE, height = 120, seed = 7, cores = CORES } = {}) {
    const w = new World(width, height, seed, cores > 1);
    const crew = cores > 1 ? await hire(w, cores) : null;
    if (crew) t.after(() => crew.dismiss());
    return w;
}
const steps = (w, n, ticks = 1) => { for (let k = 0; k < n; k++) step(w, ticks); };
const scatter = (w, share, types, y0 = 0, y1 = w.height) => {
    for (let y = y0; y < y1; y++) for (let x = 0; x < w.width; x++) if (w.rand() < share) w.paint(y * w.width + x, x, y, types[w.rand() * types.length | 0]);
};
const counts = w => { const all = Array(32).fill(0); for (const type of w.cells) all[type]++; return all; };
// Of one kind in the air, without what is only there for show.
const inAir = (w, type) => { let n = 0; for (let p = 0; p < w.flying.n * SLOT; p += SLOT) if (w.flying.data[p + KIND] === type) n++; return n; };
// Not deepEqual: that takes gigabytes to print what is different.
const same = (a, b, where) => { const i = a.findIndex((v, k) => v !== b[k]); assert.ok(i < 0 && a.length === b.length, `${where}, place ${i}: ${a[i]} and ${b[i]}`); };
const everything = w => [w.cells, w.life, w.vx, w.vy, w.temp, w.moved, w.kinds, w.nextAwake].map(a => a.slice());

for (const ticks of [1, 2]) test(`every cell gets its turn once, ${ticks} at a time`, async t => {
    // A fire that can't go anywhere burns down by the same amount in every turn.
    for (const [width, height] of [[WIDE, 40], [513, 70], [1723, 33]]) {
        const w = await wide(t, { width, height });
        for (let k = 0; k < 12; k++) {
            w.cells.fill(FIRE);
            w.kinds.fill(1 << FIRE);
            w.life.fill(1000);
            w.nextAwake.fill(1);
            w.warm.fill(0);
            w.steps = 0;
            step(w, ticks);
            const off = w.life.findIndex(l => l >= 1000 || l < 996);
            assert.equal(off, -1, `the cell at ${off % width}, ${off / width | 0} in ${width} x ${height}`);
        }
        w.crew.dismiss();
    }
});

// Only for what doesn't soak in or fly: with those it is a matter of luck who comes first.
for (const [name, types] of [['water and oil', [WATER, OIL]], ['molten metal, lava and water', [MOLTEN_METAL, LAVA, WATER]], ['sludge, smoke and nitrogen', [SLUDGE, SMOKE, NITROGEN]], ['gravel', [GRAVEL]]]) {
    test(`it ends the same with every number of cores: ${name}`, async t => {
        const ends = [];
        for (const cores of [2, 3, 4]) {
            const w = await wide(t, { cores });
            scatter(w, 0.6, types);
            for (let k = 0; k < 60; k++) step(w, 1 + (k >> 3 & 1));
            ends.push(everything(w));
            w.crew.dismiss();
        }
        for (const end of ends) end.forEach((a, k) => same(a, ends[0][k], `array ${k}`));
    });
}

test('nothing gets lost or comes out of nothing', async t => {
    for (const ticks of [1, 2]) for (const seed of [1, 2]) {
        const w = await wide(t, { seed });
        scatter(w, 0.7, [GRAVEL, OIL, STONE, STEEL, SMOKE]);
        const before = counts(w);
        for (let k = 0; k < 60; k++) {
            step(w, ticks);
            if (k % 10 === 9) { const now = counts(w); for (const type of [GRAVEL, STONE, STEEL]) assert.equal(now[type], before[type], `type ${type}, step ${k}`); }
        }
        const units = oilUnits(w);
        assert.equal(units, before[OIL] * DROP, 'oil');
        w.crew.dismiss();
    }
});
// Oil in cells, in what it soaked into, and what doesn't make up a particle yet.
function oilUnits(w) {
    let units = w.given[1] - w.taken[1];
    for (let i = 0; i < w.size; i++) if (w.cells[i] === OIL) units += DROP; else if (w.cells[i] !== EMPTY && STATE_OF[w.cells[i]] === STATE.POWDER && isOily(w.life[i])) units += -w.life[i] - OILY;
    return units;
}

test('oil that soaks in and comes out again adds up', async t => {
    for (const ticks of [1, 2]) {
        const w = await wide(t);
        box(w, 0, 60, WIDE, 60, SAND);
        box(w, 0, 50, WIDE, 10, OIL);
        steps(w, 240 / ticks, ticks);
        const oil = counts(w)[OIL];
        assert.ok(oil < WIDE * 9.8, `${oil} of ${WIDE * 10} are still on top`);
        assert.equal(oilUnits(w), WIDE * 10 * DROP);
        // Water gets in and pushes some of it out.
        box(w, 0, 20, WIDE, 10, WATER);
        steps(w, 360 / ticks, ticks);
        assert.equal(oilUnits(w), WIDE * 10 * DROP);
        w.crew.dismiss();
    }
});

test('what is in a chunk is always noted', async t => {
    const w = await wide(t);
    scatter(w, 0.5, [SAND, WATER, OIL, LAVA, MOLTEN_METAL, NANOBOT, STEAM, FIRE, ACID, NITROGEN, SLUDGE, GRAVEL, WOOD, GLASS]);
    for (let k = 0; k < 90; k++) {
        step(w, 1 + (k >> 4 & 1));
        if (k % 6 !== 0) continue;
        for (let i = 0; i < w.size; i++) {
            const c = ((i / WIDE | 0) / CHUNK | 0) * w.chunksX + (i % WIDE / CHUNK | 0);
            assert.ok(w.kinds[c] & 1 << w.cells[i], `type ${w.cells[i]} is not noted in chunk ${c}, step ${k}`);
        }
    }
});

test('things sink as deep in a step of two ticks', async t => {
    for (const ticks of [1, 2]) {
        const depth = [];
        for (const cores of [1, CORES]) {
            const w = await wide(t, { cores });
            box(w, 0, 30, WIDE, 90, WATER);
            for (let x = 0; x < WIDE; x += 2) w.paint(29 * WIDE + x, x, 29, GRAVEL);
            steps(w, 120 / ticks, ticks);
            let sum = 0;
            w.cells.forEach((type, i) => { if (type === GRAVEL) sum += (i / WIDE | 0) - 29; });
            depth.push(sum / (WIDE / 2));
            assert.equal(counts(w)[GRAVEL], WIDE / 2);
            w.crew?.dismiss();
        }
        assert.ok(depth[0] > 20, `${depth[0]}`);
        between(depth[1] / depth[0], 0.95, 1.05, `${ticks} a step`);
    }
});

test('steam sets as many drops under a roof as with one core', async t => {
    const drops = [];
    for (const cores of [1, CORES]) {
        const w = await wide(t, { cores });
        box(w, 0, 0, WIDE, 4, STONE);
        box(w, 0, 4, WIDE, 60, STEAM);
        steps(w, 180);
        drops.push(counts(w)[WATER]);
        w.crew?.dismiss();
    }
    assert.ok(drops[0] > 100, `${drops[0]}`);
    between(drops[1] / drops[0], 0.85, 1.15, 'share of what one core gets');
});

test('explosions throw grains everywhere, and none get lost', async t => {
    const w = await wide(t);
    box(w, 0, 60, WIDE, 60, GRAVEL);
    // Fuses that all end in the same few steps, close to each other.
    for (let x = 20; x < WIDE - 20; x += 40) { box(w, x, 80, 6, 6, NANOBOT); w.life[82 * WIDE + x + 2] = -2; }
    let most = 0;
    for (let k = 0; k < 40; k++) {
        const before = counts(w)[GRAVEL] + inAir(w, GRAVEL);
        step(w);
        most = Math.max(most, w.flying.n);
        const after = counts(w)[GRAVEL] + inAir(w, GRAVEL);
        assert.ok(after <= before, `gravel out of nothing in step ${k}: ${before}, ${after}`);
    }
    assert.ok(most > 500, `${most} were in the air`);
    for (let p = 0; p < w.flying.n * SLOT; p++) assert.ok(Number.isFinite(w.flying.data[p]), 'a particle that is not all there');
    steps(w, 900);
    assert.equal(inAir(w, GRAVEL), 0, 'some never land');
});

test('the air gets full with several cores throwing, and nothing goes wrong', async t => { for (const jets of [0, 2]) {
    const w = await wide(t, { height: 200 });
    w.jets = new Array(jets).fill({}); // every core has to know that they make more room
    box(w, 0, 40, WIDE, 160, GRAVEL);
    for (let y = 50; y < 195; y += 9) for (let x = 5; x < WIDE; x += 9) { box(w, x, y, 1, 1, NANOBOT); w.life[y * WIDE + x] = -2; }
    let full = false, most = 0;
    for (let k = 0; k < 60; k++) { step(w, 2); full ||= w.flying.full; assert.ok(w.flying.n <= w.flying.most, `${w.flying.n}`); most = Math.max(most, w.flying.n); }
    assert.ok(full, `${most}`);
    assert.ok(jets === 0 ? most <= 6000 : most > 7000, `${most}`);
    assert.ok(w.crew !== null, 'a helper broke');
} });

test('panes of glass crack while several cores work on the heat, and none cracks twice', async t => {
    const w = await wide(t);
    // Hot glass that meets cold gas, all along the world.
    hotBox(w, 0, 60, WIDE, 4, GLASS, 600);
    box(w, 0, 64, WIDE, 56, STONE);
    box(w, 0, 40, WIDE, 20, NITROGEN);
    const quarter = k => { let n = 0; for (let y = 0; y < w.height; y++) for (let x = k * WIDE / 4; x < (k + 1) * WIDE / 4; x++) if (w.cells[y * WIDE + x] === GLASS) n++; return n; };
    steps(w, 240);
    for (let k = 0; k < 4; k++) assert.ok(quarter(k) < WIDE / 4 * 4 * 0.9, `${quarter(k)} of ${WIDE} are whole in quarter ${k}`);
    assert.ok(counts(w)[SAND] + counts(w)[GLASS] + inAir(w, SAND) <= WIDE * 4, 'more than there was');
    assert.ok(w.crew !== null, 'a helper broke');
});

test('charge runs through a wide bar of steel while the others move things', async t => {
    const w = await wide(t);
    box(w, 0, 100, WIDE, 6, STEEL);
    scatter(w, 0.4, [SAND], 0, 90);
    assert.ok(zap(w, 102 * WIDE + 400, 1000));
    let far = 0;
    for (let k = 0; k < 60; k++) {
        step(w);
        let lit = 0;
        for (let i = 0; i < w.size; i++) if (w.charge[i] > 0) { lit++; if (isLit(w, i)) far = Math.max(far, Math.abs(i % WIDE - 400)); }
        assert.equal(w.litCount, lit, `the count is off in step ${k}`);
    }
    assert.ok(far > 100, `it got ${far} cells far`);
    steps(w, 240);
    assert.equal(w.litCount, 0, 'it never goes out');
});

test('sparks on many cores put their charge into steel, each in a place of its own', async t => {
    const w = await wide(t);
    box(w, 0, 100, WIDE, 20, STEEL);
    for (let k = 0; k < 30; k++) {
        for (let y = 90; y < 100; y++) for (let x = k % 3; x < WIDE; x += 3) if (w.cells[y * WIDE + x] === EMPTY) w.paint(y * WIDE + x, x, y, TYPE.ELECTRIC);
        step(w, 1 + (k & 1));
        const places = w.lit.slice(0, w.litCount);
        assert.equal(new Set(places).size, w.litCount, `a cell is in there twice, step ${k}`);
        assert.ok(w.litCount <= MOST_LIT);
        for (const i of places) assert.ok(w.charge[i] > 0, `step ${k}`);
    }
    assert.ok(w.litCount > 0, 'no spark did anything');
});

test('pools set, cool and stay whole', async t => {
    const heat = [];
    for (const cores of [1, CORES]) {
        const w = await wide(t, { cores });
        box(w, 0, 90, WIDE, 30, STONE);
        box(w, 0, 60, WIDE, 30, MOLTEN_METAL);
        steps(w, 240, 2);
        let sum = 0;
        for (let i = 0; i < w.size; i++) if (w.cells[i] !== EMPTY) sum += (w.temp[i] - 20) * CAP[w.cells[i]];
        heat.push(sum);
        assert.equal(counts(w)[MOLTEN_METAL] + counts(w)[STEEL] + counts(w)[STONE] + counts(w)[LAVA], WIDE * 60);
        w.crew?.dismiss();
    }
    between(heat[1] / heat[0], 0.98, 1.02, 'heat, as a share of what one core leaves');
});

test('undo, rewind, clear and resize work with other cores', async t => {
    const w = await wide(t), { crew } = w, undo = new UndoHistory(w), playback = new Playback(w);
    scatter(w, 0.4, [SAND, WATER, GRAVEL]);
    undo.record();
    const before = w.cells.slice();
    for (let k = 0; k < 30; k++) { step(w, 2); playback.save(); }
    undo.undo();
    same(w.cells, before, 'after undo');

    const all = particles(w);
    w.resize(WIDE + 100, 150);
    await allHere(crew);
    assert.equal(crew.here, CORES - 1, 'they did not come back');
    steps(w, 30);
    assert.equal(w.width, WIDE + 100);
    // Water may have soaked in, but the grains are all there.
    const grains = w => { const n = counts(w); return n[SAND] + n[WET_SAND] + n[GRAVEL]; };
    const kept = grains(w);
    assert.ok(kept > all / 2);

    // Too narrow for more than one core. It goes on, and they come back when there is room again.
    w.clear();
    w.resize(200, 150);
    assert.equal(crew.here, 0);
    box(w, 0, 0, 200, 10, SAND);
    steps(w, 60);
    assert.equal(grains(w), 2000);
    w.resize(WIDE, 150);
    await allHere(crew);
    assert.equal(crew.here, CORES - 1);
    steps(w, 60);
    assert.equal(grains(w), 2000);
    assert.equal(w.crew, crew, 'a helper broke');
});

test('a world without shared memory, and one whose helpers never come, run on one core', t => {
    const alone = new World(WIDE, 120, 7);
    assert.equal(alone.crew, null);
    assert.ok(!(alone.cells.buffer instanceof SharedArrayBuffer));
    const waiting = new World(WIDE, 120, 7, true);
    // Helpers that never answer, as when the browser can't load them.
    new Crew(waiting, CORES - 1, () => ({ postMessage() {}, terminate() {} }), 1);
    for (const w of [alone, waiting]) scatter(w, 0.5, [SAND, WATER, OIL, LAVA]);
    for (let k = 0; k < 20; k++) { step(alone, 2); step(waiting, 2); }
    everything(alone).forEach((a, k) => same(a, everything(waiting)[k], `array ${k}`));
    waiting.crew.dismiss();
});

// Helpers that take a job, or a row of one, and then hang. Where things are in orders: see crew.js.
const HANGS = `const { parentPort, workerData } = require('node:worker_threads');
parentPort.on('message', ({ orders }) => {
    Atomics.add(orders, 48, 1);
    for (;;) {
        const round = Atomics.load(orders, 0), jobs = round >>> 8 & 255;
        if ((round & 255) >= jobs || orders[64] !== workerData || Atomics.compareExchange(orders, 0, round, round + 1) !== round) continue;
        if (workerData === 1) Atomics.add(orders, 32, 1);
        for (;;) Atomics.wait(orders, 200, orders[200]);
    }
});`;
for (const [name, what] of [['a job', 0], ['a row', 1]]) test(`when a helper hangs in ${name}, the game goes on with one core`, async t => {
    const w = new World(WIDE, 120, 7, true);
    const crew = new Crew(w, 1, () => new Worker(HANGS, { eval: true, workerData: what }), 1);
    t.after(() => crew.dismiss());
    await allHere(crew);
    scatter(w, 0.3, [GRAVEL], 0, 60);
    const all = particles(w);
    // It may take a few steps until it gets a job, and an error costs one step.
    for (let k = 0; k < 300 && w.crew !== null; k++) try { step(w); } catch (error) { assert.match(error.message, /never got done/); }
    assert.ok(w.crew === null, 'it never gave up');
    steps(w, 200);
    assert.equal(particles(w), all);
    assert.equal(counts(w).findIndex((n, type) => type !== EMPTY && type !== GRAVEL && n > 0), -1);
});
