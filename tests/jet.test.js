import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPE, ELEMENTS, BY_ID, HARD, STATE, STATE_OF } from '../src/elements.js';
import { shoot, describe } from '../src/sim/jet.js';
import { step } from '../src/sim/step.js';
import { X, Y, KIND, SLOT } from '../src/sim/flying.js';
import { UndoHistory } from '../src/history/undo.js';
import { Playback } from '../src/history/playback.js';
import { make, box, run } from './helpers.js';

const { EMPTY, SAND, GRAVEL, WATER, STONE, WOOD, WOOD_OILED, FIRE, SMOKE, STEAM, OIL, LAVA, ASH, NANOBOT } = TYPE;
const SHOOTABLE = ELEMENTS.filter(e => e.shot);

// Shoot to the right for some ticks from (20, 50).
function fire(w, type, force, ticks, { y = 50, coarse = false, dx = 1, dy = 0 } = {}) {
    for (let t = 0; t < ticks; t += coarse ? 2 : 1) {
        shoot(w, 20, y, dx, dy, force, type);
        if (coarse) shoot(w, 20, y, dx, dy, force, type);
        step(w, coarse ? 2 : 1);
    }
}
const flying = (w, type, where = () => true) => {
    let n = 0;
    for (let p = 0; p < w.flying.n * SLOT; p += SLOT) if (w.flying.data[p + KIND] === type && where(w.flying.data[p + X], w.flying.data[p + Y])) n++;
    return n;
};
// Ticks until the jet comes out behind a wall 10 cells thick, or Infinity.
function timeThrough(type, force, wall, { limit = 600, seed = 5, coarse = false } = {}) {
    const w = make(200, 100, seed);
    box(w, 80, 0, 10, 100, wall);
    for (let t = 0; t < limit; t += coarse ? 2 : 1) {
        fire(w, type, force, coarse ? 2 : 1, { coarse });
        for (let x = 80, open = 0; x < 90; x++) {
            let hole = false;
            for (let y = 30; y < 70; y++) if (STATE_OF[w.cells[y * 200 + x]] !== STATE.STATIC && w.cells[y * 200 + x] !== LAVA) hole = true;
            if (hole && ++open === 10) return t;
        }
    }
    return Infinity;
}

test('no jet leaks through a wall one cell thick, however fast it is', t => {
    const hard = HARD[STONE];
    t.after(() => { HARD[STONE] = hard; });
    HARD[STONE] = Infinity;
    for (const { id, key } of SHOOTABLE) for (const slope of [0, 0.35, 1]) for (const seed of [7, 7816, 11724]) {
        const w = make(200, 200, seed);
        // A diagonal line, the thinnest thing the brush can draw.
        for (let i = 0; i < 200; i++) w.set(i * 200 + Math.min(199, 60 + (i >> 1)), Math.min(199, 60 + (i >> 1)), i, STONE);
        w.life.fill(-30000);
        w.set = new Proxy(w.set, { apply(target, self, args) { // acid can't open it either
            if (self.cells[args[0]] === STONE) return;
            return target.apply(self, args);
        } });
        const length = Math.hypot(1, slope);
        for (let t = 0; t < 40; t++) { // later, some bounce over the top of the screen
            shoot(w, 20, 100, 1 / length, -slope / length, id === FIRE ? 0.95 : 1, id); // the full laser opens anything
            step(w);
            for (let i = 0; i < w.size; i++) {
                if (w.cells[i] === STONE) w.life[i] = -30000; // too cold to melt or vaporize
                if (w.cells[i] === NANOBOT) w.cells[i] = EMPTY; // once landed, they crawl between corners by themselves
            }
            assert.equal(flying(w, id, (x, y) => y >= 0 && y < 200 && x > 63 + y / 2), 0, `${key} slope ${slope}`);
        }
    }
});

test('more force cuts faster, and wood gives way before stone', () => {
    for (const type of [SAND, GRAVEL, WATER, FIRE, LAVA]) {
        const mid = timeThrough(type, 0.8, STONE), full = timeThrough(type, 1, STONE), wood = timeThrough(type, 0.8, WOOD);
        assert.ok(full < mid && mid < Infinity, `${type}: full ${full}, 80% ${mid}`);
        assert.ok(wood <= mid, `${type}: wood ${wood}, stone ${mid}`);
        assert.equal(timeThrough(type, 0.2, STONE, { limit: 240 }), Infinity);
    }
});

test('the laser is the fastest cutter, and soft things never cut stone', () => {
    const laser = timeThrough(FIRE, 1, STONE);
    for (const { id, key } of SHOOTABLE) if (id !== FIRE) assert.ok(timeThrough(id, 1, STONE, { limit: 60 }) > laser, key);
    for (const type of [SMOKE, ASH]) assert.equal(timeThrough(type, 1, STONE, { limit: 360 }), Infinity);
});

test('a water cutter makes a thin cut and a sandblaster a wide one', () => {
    const lost = type => { const w = make(200, 100); box(w, 80, 0, 10, 100, STONE); fire(w, type, 1, 60); return 1000 - w.count(STONE); };
    const water = lost(WATER), sand = lost(SAND);
    assert.ok(water >= 10 && water < 45, `water removed ${water}`);
    assert.ok(sand > water * 1.5, `sand ${sand}, water ${water}`);
});

test('the laser vaporizes stone, a rocket flame melts it, and a flamethrower lights wood', () => {
    const w = make(200, 100);
    box(w, 80, 0, 10, 100, STONE);
    fire(w, FIRE, 0.6, 60);
    assert.ok(w.count(LAVA) > 0);
    const v = make(200, 100);
    box(v, 50, 0, 10, 100, WOOD);
    fire(v, FIRE, 0.3, 60);
    let burning = 0;
    v.cells.forEach((t, i) => { if (t === WOOD_OILED && v.life[i] > 0) burning++; });
    assert.ok(burning > 0);
});

test('gentle sand is a pour: every grain lands and nothing breaks', () => {
    for (const coarse of [false, true]) {
        const w = make(200, 100);
        box(w, 80, 0, 10, 100, STONE);
        const before = w.flying.add.bind(w.flying);
        let shot = 0;
        w.flying.add = (...a) => { shot++; return before(...a); };
        const set = w.set.bind(w); // grains thrown up from the pile are not new ones
        w.set = (i, x, y, type) => { if (type === EMPTY && w.cells[i] === SAND) shot--; set(i, x, y, type); };
        fire(w, SAND, 0.15, 120, { coarse });
        w.coarse = coarse;
        run(w, 400);
        assert.equal(w.flying.n, 0);
        assert.equal(w.count(STONE), 1000);
        assert.equal(w.count(SAND), shot);
    }
});

test('a stream does not clog up in mid-air', () => {
    for (const type of [SAND, WATER, OIL, LAVA]) for (const force of [0.25, 0.6]) {
        const w = make(200, 100);
        box(w, 80, 0, 10, 100, STONE);
        fire(w, type, force, 240);
        let near = 0;
        for (let y = 40; y < 60; y++) for (let x = 14; x < 26; x++) if (w.cells[y * 200 + x] !== EMPTY) near++;
        assert.ok(near < 40, `${type} at ${force}: ${near} particles around the nozzle`);
        assert.ok(flying(w, type) > 20, `${type} at ${force}: only ${flying(w, type)} flying`);
    }
});

test('a strong jet blows a crater into a pile, and a gentle one does not', () => {
    const thrown = force => {
        const w = make(200, 100);
        box(w, 60, 70, 80, 30, SAND);
        run(w, 200);
        shoot(w, 100, 20, 0, 1, force, WATER);
        for (let t = 0; t < 20; t++) { shoot(w, 100, 20, 0, 1, force, WATER); step(w); }
        return flying(w, SAND);
    };
    assert.ok(thrown(0.8) > 20);
    assert.equal(thrown(0.05), 0);
});

test('water puts fire out in flight, and oil catches fire', () => {
    const w = make(200, 100);
    box(w, 40, 30, 20, 40, FIRE);
    const v = make(200, 100);
    box(v, 40, 30, 20, 40, FIRE);
    fire(w, WATER, 0.6, 20);
    run(v, 10);
    assert.ok(w.count(FIRE) < v.count(FIRE) - 60, `${w.count(FIRE)} and ${v.count(FIRE)}`);
    const o = make(200, 100);
    box(o, 40, 30, 20, 40, FIRE);
    fire(o, OIL, 0.6, 20);
    let lit = 0;
    for (let p = 0; p < o.flying.n * SLOT; p += SLOT) if (o.flying.data[p + KIND] === OIL && o.flying.data[p + 9] > 0) lit++;
    assert.ok(lit > 5);
});

test('fine and coarse steps shoot equally far and cut equally fast', () => {
    const reach = coarse => {
        const w = make(400, 200);
        for (let t = 0; t < 30; t += coarse ? 2 : 1) { shoot(w, 20, 100, 1, 0, 0.5, SAND); if (coarse) shoot(w, 20, 100, 1, 0, 0.5, SAND); step(w, coarse ? 2 : 1); }
        let far = 0;
        for (let p = 0; p < w.flying.n * SLOT; p += SLOT) far = Math.max(far, w.flying.data[p + X]);
        return far;
    };
    assert.ok(Math.abs(reach(false) - reach(true)) < 12);
    const mean = coarse => [1, 2, 3, 4, 5, 6].reduce((s, seed) => s + timeThrough(SAND, 0.85, STONE, { seed, coarse }), 0) / 6;
    const a = mean(false), b = mean(true);
    assert.ok(Math.abs(a - b) / a < 0.35, `${a} and ${b}`);
});

test('undo and stepping back and forward include what is in the air', () => {
    const w = make(200, 100), undo = new UndoHistory(w), playback = new Playback(w);
    box(w, 80, 0, 10, 100, STONE);
    playback.save();
    undo.record();
    const look = () => [Array.from(w.cells), Array.from(w.flying.save() ?? [])];
    const seen = [];
    for (let t = 0; t < 40; t++) { fire(w, SAND, 0.7, 2); playback.save(); seen.push(look()); }
    for (let k = 38; k >= 5; k--) { playback.stepBack(); assert.deepEqual(look(), seen[k]); }
    for (let k = 6; k < 40; k++) { playback.stepForward(); assert.deepEqual(look(), seen[k]); }
    undo.undo();
    assert.equal(w.flying.n, 0);
    assert.equal(w.count(STONE), 1000);
    undo.redo();
    assert.deepEqual(look()[1], seen[39][1]);
    w.resize(200, 140);
    assert.equal(w.flying.n * SLOT, seen[39][1].length);
    assert.equal(w.flying.data[Y], Math.fround(seen[39][1][Y] + 40));
    w.clear();
    assert.equal(w.flying.n, 0);
});

test('every jet runs against every element, at every force and angle, with valid values', () => {
    for (const { id: shot } of SHOOTABLE) for (const { id: target } of ELEMENTS) {
        const w = make(90, 60, shot * 20 + target + 1);
        if (target !== EMPTY) box(w, 30, 10, 60, 50, target);
        for (let t = 0; t < 60; t++) {
            const angle = t * 0.7;
            shoot(w, (t * 7) % 90, (t * 5) % 60, Math.cos(angle), Math.sin(angle), (t % 11) / 10, shot);
            step(w, 1 + (t & 1));
        }
        assert.ok(w.cells.every(t => BY_ID[t]));
        assert.ok(w.shade.every(s => s < 30));
        for (let k = 0; k < w.flying.n * SLOT; k++) assert.ok(Number.isFinite(w.flying.data[k]));
    }
});

test('everything in the air lands in the end, and the screen goes back to sleep', () => {
    const w = make(200, 100);
    fire(w, GRAVEL, 1, 60);
    fire(w, STEAM, 0.7, 60);
    run(w, 900);
    assert.equal(w.flying.n, 0);
    assert.equal(w.nextAwake.reduce((n, a) => n + a, 0), 0);
});

test('the values beside the cursor fit what the jet really does', () => {
    for (const { id } of SHOOTABLE) for (let f = 1; f <= 10; f++) {
        const d = describe(id, f / 10);
        assert.ok(d.name && d.effect && d.metersPerSecond > 0);
        if (/^(Cuts|Vaporizes) stone$/.test(d.effect)) assert.ok(timeThrough(id, f / 10, STONE, { limit: 360 }) < Infinity, `${id} at ${f}0`);
    }
});

test('a jet right at the edge of the screen never leaves the grid', () => {
    const { width, height } = make(60, 40);
    const spots = [[0, 0], [30, 0], [width, 0], [0, 20], [width, 20], [0, height], [30, height], [width, height]];
    for (const { id } of ELEMENTS.filter(e => e.shot)) for (const [x, y] of spots) {
        const w = make(60, 40, id + 1);
        for (let k = 0; k < 40; k++) {
            w.cells[Math.floor(w.rand() * w.size)] = GRAVEL;
            const a = w.rand() * Math.PI * 2;
            for (let t = 0; t < 4; t++) { shoot(w, x, y, Math.cos(a), Math.sin(a), k / 40, id); step(w); }
            for (let p = 0; p < w.flying.n * SLOT; p++) assert.ok(!Number.isNaN(w.flying.data[p]));
        }
    }
});
