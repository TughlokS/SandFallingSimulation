import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPE, ELEMENTS, MATERIALS, BY_ID, HARD, CAP, START, GONE_AT, HIGH_DONE, STATE, STATE_OF, MAX_TEMP } from '../src/elements.js';
import { shoot, describe, firstHit, spreadFor, speedFor, jetTemp } from '../src/sim/jet.js';
import { step } from '../src/sim/step.js';
import { thermometer } from '../src/input/tools.js';
import { X, Y, VX, VY, KIND, POWER, SLOT, SPENT } from '../src/sim/flying.js';
import { drawStreaks } from '../src/render/streaks.js';
import { PixelLight } from '../src/render/renderer.js';
import { UndoHistory } from '../src/history/undo.js';
import { Playback } from '../src/history/playback.js';
import { make, box, hotBox, run, each, burning, hottest, secondsUntil, between } from './helpers.js';

const { EMPTY, SAND, GRAVEL, WATER, STONE, GLASS, WOOD, WOOD_OILED, FIRE, SMOKE, STEAM, OIL, LAVA, ACID, ASH, WET_SAND, SLUDGE, NANOBOT, ICE, LIGHT } = TYPE;
const SHOOTABLE = ELEMENTS.filter(e => e.shot);
const FLIES = SHOOTABLE.filter(e => !e.shot.reach); // all but electricity, see electric.test.js

// Shoot to the right for some ticks from (20, 50).
function fire(w, type, force, ticks, { y = 50, coarse = false, dx = 1, dy = 0 } = {}) {
    for (let t = 0; t < ticks; t += coarse ? 2 : 1) {
        shoot(w, 20, y, dx, dy, force, type);
        if (coarse) shoot(w, 20, y, dx, dy, force, type);
        step(w, coarse ? 2 : 1);
    }
}
const FIRE_LIMIT = BY_ID[FIRE].shot.limit;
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
    const before = [HARD, CAP, START, GONE_AT, HIGH_DONE].map(table => [table, table[STONE]]);
    t.after(() => { for (const [table, value] of before) table[STONE] = value; });
    for (const [table] of before) table[STONE] = Infinity; // nothing breaks, burns through or melts it
    for (const { id, key } of SHOOTABLE) for (const slope of [0, 0.35, 1]) for (const seed of [7, 7816, 11724]) {
        const w = make(200, 200, seed);
        // A diagonal line, the thinnest thing the brush can draw.
        for (let i = 0; i < 200; i++) w.set(i * 200 + Math.min(199, 60 + (i >> 1)), Math.min(199, 60 + (i >> 1)), i, STONE);
        w.set = new Proxy(w.set, { apply(target, self, args) { // acid can't open it either
            if (self.cells[args[0]] === STONE) return;
            return target.apply(self, args);
        } });
        const length = Math.hypot(1, slope);
        for (let t = 0; t < 40; t++) { // later, some bounce over the top of the screen
            shoot(w, 20, 100, 1 / length, -slope / length, 1, id);
            step(w);
            for (let i = 0; i < w.size; i++) {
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

test('a full flame melts its way through stone, and soft things never cut it', () => {
    between(timeThrough(FIRE, 1, STONE), 12, 120, 'ticks');
    for (const type of [SMOKE, ASH]) assert.equal(timeThrough(type, 1, STONE, { limit: 360 }), Infinity);
});

test('a water cutter makes a thin cut and a sandblaster a wide one', () => {
    const lost = type => { const w = make(200, 100); box(w, 80, 0, 10, 100, STONE); fire(w, type, 1, 60); return 1000 - w.count(STONE); };
    const water = lost(WATER), sand = lost(SAND);
    assert.ok(water >= 10 && water < 45, `water removed ${water}`);
    assert.ok(sand > water * 1.5, `sand ${sand}, water ${water}`);
});

test('a rocket flame melts stone, and a flamethrower lights wood', () => {
    const w = make(200, 100);
    box(w, 80, 0, 10, 100, STONE);
    fire(w, FIRE, 0.7, 60);
    assert.ok(w.count(LAVA) > 0);
    const v = make(200, 100);
    box(v, 50, 0, 10, 100, WOOD);
    fire(v, FIRE, 0.3, 60);
    assert.ok(burning(v) > 0);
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
        return flying(w, SAND) + flying(w, WET_SAND);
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
    for (const { id } of FLIES) for (let f = 1; f <= 10; f++) {
        const d = describe(id, f / 10);
        assert.ok(d.effect && Number.isInteger(d.celsius) && (d.metersPerSecond > 0 || id === LIGHT));
        if (/^(Cuts|Vaporizes) stone$/.test(d.effect)) assert.ok(timeThrough(id, f / 10, STONE, { limit: 360 }) < Infinity, `${id} at ${f}0`);
    }
});

test('a flame says that it melts stone from the force on at which it does', () => {
    for (const force of [0.2, 0.4, 0.5, 0.6, 0.7, 0.8].map(power => power / FIRE_LIMIT)) {
        const w = make(100, 60);
        box(w, 50, 0, 8, 60, STONE);
        const seconds = secondsUntil(w, 1, w => w.count(LAVA) > 0, w => { for (let t = 0; t < 2; t++) shoot(w, 10, 30, 1, 0, force, FIRE); });
        assert.equal(describe(FIRE, force).effect === 'Melts stone', seconds < 0.25, `${force}: ${seconds} seconds`);
    }
});

// --- What the jet is about to hit ---

test('the first thing in the way of a jet', () => {
    const w = make(200, 100);
    assert.equal(firstHit(w, 20, 50, 1, 0, 1, WATER), null);
    box(w, 70, 0, 10, 100, STONE);
    const at = firstHit(w, 20, 50, 1, 0, 1, WATER);
    between(at.x, 70, 73, 'wall 50 away');
    between(at.y, 47, 53, 'wall 50 away');
    w.temp[52 * 200 + 72] = 500; // of the cells around the hit, the hottest
    assert.deepEqual(firstHit(w, 20, 50, 1, 0, 1, WATER), { x: 72, y: 52 });
    assert.equal(thermometer(w, 72, 52).celsius, 500);
    assert.equal(firstHit(w, 20, 50, -1, 0, 1, WATER), null); // out of the screen
    assert.equal(firstHit(w, 20, 50, 1, 0, 0.1, FIRE), null); // too far for a small flame
    for (let i = 0; i < 90; i++) w.set((5 + i) * 200 + 30 + (i >> 1), 30 + (i >> 1), 5 + i, GLASS); // one cell thick, slanted
    const slanted = firstHit(w, 20, 50, 1, 0, 1, WATER);
    assert.equal(w.cells[slanted.y * 200 + slanted.x], GLASS);
});

// Where a particle in the middle of the jet first touches something.
function touches(w, type, speed, dx, dy) {
    const p = w.flying.add(20.5, 100.5, dx * speed, dy * speed, type, 0, 0, 1200), d = w.flying.data;
    for (;;) {
        const before = Math.hypot(d[p + VX], d[p + VY]);
        step(w);
        // Landed, or a bounce took much of its speed away.
        if (d[p + KIND] >= SPENT || Math.hypot(d[p + VX], d[p + VY]) < before * 0.8) return [d[p + X], d[p + Y]];
    }
}

test('a jet hits where the readout looks, also when it falls in a curve', () => {
    for (const type of [WATER, SAND, OIL, LAVA]) for (const force of [0.3, 0.4, 0.6, 1]) for (const dy of [0, -0.4, 0.4]) {
        const w = make(300, 200), dx = Math.sqrt(1 - dy * dy);
        box(w, 0, 150, 300, 50, STONE);
        box(w, 200, 0, 100, 200, STONE);
        const seen = firstHit(w, 20.5, 100.5, dx, dy, force, type);
        const [x, y] = touches(w, type, speedFor(BY_ID[type].shot, force), dx, dy);
        assert.ok(Math.hypot(seen.x - x, seen.y - y) <= 3, `${BY_ID[type].key} at ${force}, ${dy}: ${seen.x} ${seen.y}, not ${x} ${y}`);
    }
});

test('the readout looks through what the jet left on a wall, but not into a pool of it', () => {
    const w = make(200, 100);
    box(w, 70, 0, 10, 100, STONE);
    box(w, 65, 0, 5, 100, LAVA);
    const wall = firstHit(w, 20, 50, 1, 0, 1, LAVA);
    assert.equal(w.cells[wall.y * 200 + wall.x], STONE);
    const other = firstHit(w, 20, 50, 1, 0, 1, WATER);
    assert.equal(w.cells[other.y * 200 + other.x], LAVA, 'another material is what it hits');
    box(w, 40, 0, 30, 100, LAVA);
    const pool = firstHit(w, 20, 50, 1, 0, 1, LAVA);
    assert.equal(w.cells[pool.y * 200 + pool.x], LAVA);
    box(w, 40, 0, 200, 100, 0);
    box(w, 60, 0, 3, 100, LAVA);
    const thin = firstHit(w, 20, 50, 1, 0, 1, LAVA);
    assert.equal(w.cells[thin.y * 200 + thin.x], LAVA, 'with nothing behind it');
});

test('drops that fall across the jet are not in its way', () => {
    const w = make(200, 100);
    box(w, 100, 0, 10, 100, STONE);
    for (let y = 20; y < 80; y += 4) { w.set(y * 200 + 60, 60, y, WATER); w.vy[y * 200 + 60] = 40; }
    assert.ok(firstHit(w, 20, 50, 1, 0, 1, WATER).x >= 100);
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

// --- Heat ---

// Seconds until a jet has done something to a wall 8 cells thick, 40 cells away.
function jetOn(world, wall, type, force, done, most = 10) {
    const w = world(100, 60);
    box(w, 50, 0, 8, 60, wall);
    return secondsUntil(w, most, done, w => {
        for (let t = 0; t < 2; t++) shoot(w, 10, 30, 1, 0, force, type);
    });
}
const fewer = (type, n) => w => w.count(type) < 480 - n;

test('hot jets need time, and more force means less of it', () => each((world, at) => {
    const lit = w => burning(w) > 0 || w.count(WOOD) < 470, melted = w => w.count(LAVA) > 0 || w.count(STONE) < 478;
    between(jetOn(world, WOOD, FIRE, 0.1 / FIRE_LIMIT, lit), 1, 5, `weak flame on wood, ${at}`);
    between(jetOn(world, WOOD, FIRE, 0.3 / FIRE_LIMIT, lit), 0.1, 1, `flame on wood, ${at}`);
    assert.equal(jetOn(world, STONE, FIRE, 0.1 / FIRE_LIMIT, melted), Infinity, `weak flame on stone, ${at}`);
    between(jetOn(world, STONE, FIRE, 0.5 / FIRE_LIMIT, melted), 0.15, 1.5, `flame on stone, ${at}`);
    between(jetOn(world, ICE, FIRE, 0.3 / FIRE_LIMIT, fewer(ICE, 10)), 0.15, 1.5, `flame on ice, ${at}`);
    between(jetOn(world, ICE, STEAM, 0.3, fewer(ICE, 10)), 0.1, 1, `steam on ice, ${at}`);
    between(jetOn(world, ICE, LAVA, 0.1, fewer(ICE, 10)), 0.1, 1.5, `lava on ice, ${at}`);
    between(jetOn(world, WOOD, LAVA, 0.1, lit), 0.05, 1.5, `lava on wood, ${at}`);
}, 2));

test('steam never lights anything, however hard it blows', () => each((world, at) => {
    for (const wall of [WOOD, WOOD_OILED]) assert.equal(jetOn(world, wall, STEAM, 1, w => burning(w) > 0, 2), Infinity, at);
    const w = world(100, 60);
    box(w, 30, 50, 40, 10, OIL);
    for (let t = 0; t < 120; t++) { shoot(w, 50, 20, 0, 1, 1, STEAM); run(w, 1); assert.equal(burning(w) + w.count(FIRE), 0, at); }
}, 2));

// Mud kept the sideways speed that it landed with, and a drop of water beside it kept following it.
test('mud from a jet has no sideways speed left once it lies still', () => each((world, at) => {
    const w = world(100, 60);
    box(w, 60, 30, 40, 30, STONE);
    fire(w, SLUDGE, 0.8, 60, { y: 55 });
    run(w, 1200);
    assert.ok(w.count(SLUDGE) > 50, at);
    for (let i = 0; i < w.size; i++) if (w.cells[i] === SLUDGE) assert.equal(w.vx[i], 0, at);
}, 1));

test('no jet makes a thing hotter than itself or colder than water', () => {
    const most = (type, force) => {
        const { shot } = BY_ID[type], rate = speedFor(shot, force) / shot.top;
        // Some leave a bit faster than others. Acid fizzes into steam on ash.
        const degrees = Math.min(MAX_TEMP, jetTemp(shot, shot.hot ? rate * 1.07 : rate, START[type]));
        return type === ACID ? Math.max(105, degrees) : degrees;
    };
    for (const type of [FIRE, STEAM, LAVA, ACID, WATER, SAND, GRAVEL, OIL]) for (const wall of [STONE, GLASS, ICE, SAND, WATER, ASH, SLUDGE, WOOD]) for (const force of [0.2, 0.6, 1]) {
        const w = make(100, 60, 3);
        box(w, 50, 0, 8, 60, wall);
        for (let t = 0; t < 60; t++) { shoot(w, 10, 30, 1, 0, force, type); step(w); }
        const seen = Array.from(w.temp, (t, i) => CAP[w.cells[i]] === 0 ? 20 : w.seen(i));
        const limit = burning(w) > 0 ? Math.max(1100, most(type, force)) : most(type, force); // wood lit by hot sand
        const start = START[wall], where = `${BY_ID[type].key} on ${BY_ID[wall].key} at ${force}`;
        assert.ok(Math.max(...seen) <= Math.max(limit + 1, start), `${Math.max(...seen)}, ${where}`);
        assert.ok(Math.min(...seen) >= Math.min(start, 0) - 0.01, `${Math.min(...seen)}, ${where}`);
    }
    const ash = make(100, 60);
    hotBox(ash, 50, 0, 8, 60, ASH, 700);
    for (let t = 0; t < 60; t++) { shoot(ash, 10, 30, 1, 0, 0.5, WATER); step(ash); }
    assert.ok(Math.min(...ash.temp) >= 19.9, `${Math.min(...ash.temp)}`);
});

test('a jet never gains power from what it hits, and every material can be vaporized', () => {
    for (const { id, key } of MATERIALS) if (CAP[id] > 0 && id !== NANOBOT) assert.ok(GONE_AT[id] > 0 && GONE_AT[id] < Infinity, key);
    const w = make(100, 60);
    hotBox(w, 50, 0, 8, 60, STONE, 849);
    for (let t = 0; t < 60; t++) {
        shoot(w, 10, 30, 1, 0, 1, FIRE);
        step(w);
        for (let p = 0; p < w.flying.n * SLOT; p += SLOT) assert.ok(w.flying.data[p + POWER] <= 1);
    }
});

// Particles gone after one second at 20, 60 and 100 percent force. A wall 8 thick holds 480.
const LOSSES = {
    [STONE]: { [FIRE]: [0, 4, 28], [LAVA]: [0, 3, 34], [STEAM]: [0, 0, 41], [WATER]: [0, 0, 16], [ACID]: [38, 68, 108], [SAND]: [0, 3, 51], [GRAVEL]: [0, 16, 62], [ASH]: [0, 0, 10] },
    [WOOD]: { [FIRE]: [0, 0, 32], [LAVA]: [1, 3, 36], [STEAM]: [0, 9, 48], [WATER]: [0, 11, 17], [SAND]: [0, 45, 79], [GRAVEL]: [1, 64, 109], [WET_SAND]: [0, 1, 54], [SLUDGE]: [0, 0, 53] },
    [GLASS]: { [FIRE]: [0, 5, 27], [STEAM]: [0, 150, 151], [WATER]: [0, 97, 198], [SAND]: [0, 127, 421] },
    [ICE]: { [FIRE]: [0, 74, 32], [LAVA]: [73, 132, 254], [STEAM]: [4, 103, 49], [WATER]: [2, 45, 180], [SAND]: [0, 81, 388], [GRAVEL]: [3, 96, 386] }
};
test('jets take as much off a wall as planned', () => {
    for (const wall of Object.keys(LOSSES).map(Number)) for (const [type, planned] of Object.entries(LOSSES[wall])) {
        [0.2, 0.6, 1].forEach((force, k) => {
            let lost = 0;
            for (let seed = 1; seed <= 4; seed++) {
                const w = make(100, 60, seed * 1000 + wall);
                box(w, 60, 0, 8, 60, wall);
                for (let t = 0; t < 120; t++) { shoot(w, 10, 30, 1, 0, force, Number(type)); step(w); }
                lost += (480 - w.count(wall)) / 4;
            }
            const spare = Math.max(10, planned[k] * 0.4);
            between(lost, planned[k] - spare, planned[k] + spare, `${BY_ID[type].key} on ${BY_ID[wall].key} at ${force}`);
        });
    }
});

test('an explosion lights wood, warms stone and turns ice to steam', () => each((world, at) => {
    const blow = wall => {
        const w = world(60, 60);
        box(w, 0, 40, 60, 20, wall);
        box(w, 28, 38, 4, 2, NANOBOT);
        for (let i = 0; i < w.size; i++) if (w.cells[i] === NANOBOT) w.life[i] = -1;
        run(w, 20);
        return w;
    };
    assert.ok(burning(blow(WOOD)) > 0, at);
    const stone = blow(STONE);
    assert.ok(stone.temp.some((t, i) => stone.cells[i] === STONE && t > 60), at);
    const ice = blow(ICE);
    assert.ok(ice.count(STEAM) + ice.count(WATER) > 0, at);
}, 2));

// --- Heat from force ---

test('friction heats a jet with the square of its speed, and hot things by a range of their own', () => {
    assert.equal(jetTemp(BY_ID[SAND].shot, 1, 20), 420);
    assert.equal(jetTemp(BY_ID[SAND].shot, 0.5, 20), 120);
    assert.equal(jetTemp(BY_ID[FIRE].shot, 0, 1100), 1200);
    assert.equal(jetTemp(BY_ID[FIRE].shot, 1, 1100), 5200);
    for (const { id, key, shot } of FLIES) {
        if (id === LIGHT) continue; // it has a heat of its own, see light.test.js
        let last = -Infinity;
        for (let k = 0; k <= 20; k++) {
            const now = jetTemp(shot, speedFor(shot, k / 20) / shot.top, START[id]);
            assert.ok(now > last, `${key} at ${k * 5}`);
            last = now;
        }
    }
    // What a jet would do by itself if it got any hotter: boil, burn and explode.
    for (const [type, limit] of [[WATER, 100], [ACID, 100], [WET_SAND, 100], [SLUDGE, 100], [OIL, 230], [NANOBOT, 200]]) {
        assert.ok(jetTemp(BY_ID[type].shot, 1, START[type]) < limit, BY_ID[type].key);
    }
});

test('a sand jet makes stone hot at full force, and leaves it cool when it is gentle', () => each((world, at) => {
    const stoneAfter = force => {
        const w = world(100, 60);
        box(w, 50, 0, 40, 60, STONE);
        for (let t = 0; t < 120; t++) { shoot(w, 10, 30, 1, 0, force, SAND); if (!w.coarse || t % 2) step(w, w.coarse ? 2 : 1); }
        return hottest(w, STONE);
    };
    assert.ok(stoneAfter(0.4) < 30, `${stoneAfter(0.4)}, ${at}`);
    between(stoneAfter(1), 250, 420, at);
}));

test('sand at full force sets wood on fire, and at 80 percent it does not', () => each((world, at) => {
    const lit = force => {
        const w = world(100, 60);
        box(w, 50, 0, 40, 60, WOOD);
        for (let t = 0; t < 120; t++) { shoot(w, 10, 30, 1, 0, force, SAND); if (!w.coarse || t % 2) step(w, w.coarse ? 2 : 1); }
        return burning(w);
    };
    assert.equal(lit(0.8), 0, at);
    assert.ok(lit(1) > 0, at);
}));

test('a pond in a full water jet gets warm and never boils', () => {
    const w = make(120, 60);
    box(w, 30, 52, 60, 8, WATER);
    for (let t = 0; t < 1200; t++) {
        if (w.count(WATER) < 900) shoot(w, 60, 10, 0, 1, 1, WATER); // or the pond would fill the screen
        step(w);
    }
    assert.ok(hottest(w, WATER) < 100, `${hottest(w, WATER)}`);
    assert.ok(w.count(WATER) >= 480, `${w.count(WATER)}`);
});

test('grains that are hot from friction glow while they fly', () => {
    const pixel = degrees => {
        const w = make(40, 40), pixels = new Uint32Array(w.size), touched = new Uint8Array(w.chunkCount);
        w.flying.add(20.5, 20.5, 0.5, 0, GRAVEL, 10, 0, 100, degrees);
        drawStreaks(w, new PixelLight(pixels, 40, 40), touched);
        const p = pixels[20 * 40 + 20];
        return [p & 255, p >> 8 & 255, p >> 16 & 255];
    };
    const cold = pixel(20), warm = pixel(250), hot = pixel(500), glowing = pixel(1200);
    assert.deepEqual(warm, cold);
    assert.ok(hot[0] > cold[0] && hot[2] < cold[2], `${hot}`);
    assert.ok(glowing[0] - glowing[2] > hot[0] - hot[2], `${glowing}`);
});

// --- Spread ---

test('the spread setting goes from a line over what each material does by itself to a fan', () => {
    for (const { shot, key } of SHOOTABLE) for (let force = 0; force <= 1; force += 0.1) {
        const own = shot.spread[1] + (shot.spread[0] - shot.spread[1]) * (1 - force * (shot.limit ?? 1)) ** 1.5;
        assert.equal(spreadFor(shot, force, 0.5), own, key);
        assert.equal(spreadFor(shot, force, 0), 0, key);
        assert.ok(Math.abs(spreadFor(shot, force, 1) - 0.8) < 1e-9, key);
        for (let s = 0; s < 1; s += 0.05) assert.ok(spreadFor(shot, force, s + 0.05) > spreadFor(shot, force, s), `${key} at ${force}, ${s}`);
    }
});

test('the narrowest jet stays as thin as its nozzle, and the widest is a fan', () => each((world, at) => {
    const angles = setting => {
        const w = world(300, 200), found = [];
        while (w.flying.n < 200) shoot(w, 20, 100, 1, 0, 0.6, SAND, setting);
        for (let p = 0; p < w.flying.n * SLOT; p += SLOT) found.push(Math.atan2(w.flying.data[p + VY], w.flying.data[p + VX]) * 180 / Math.PI);
        return Math.max(...found) - Math.min(...found);
    };
    assert.ok(angles(0) < 1, `${angles(0)} degrees, ${at}`); // gravity bends it a little
    assert.ok(angles(1) > 60, `${angles(1)} degrees, ${at}`);
    const w = world(300, 200);
    for (let t = 0; t < 30; t++) { shoot(w, 20, 100, 1, 0, 1, WATER, 0); step(w); }
    for (let p = 0; p < w.flying.n * SLOT; p += SLOT) if (w.flying.data[p + VX] > 0) between(w.flying.data[p + Y], 99, 103, at);
}));

// --- Nano bots ---

// Bots shot to the right from row 60, high above the floor: all that there are, in the air and landed.
function swarm(world, force, ticks, width = 320) {
    const w = world(width, 180);
    fire(w, NANOBOT, force, 20, { y: 60, coarse: w.coarse });
    const shot = flying(w, NANOBOT) + w.count(NANOBOT);
    run(w, ticks);
    const rows = [];
    w.cells.forEach((t, i) => { if (t === NANOBOT) rows.push(Math.floor(i / width)); });
    for (let p = 0; p < w.flying.n * SLOT; p += SLOT) if (w.flying.data[p + KIND] === NANOBOT) rows.push(w.flying.data[p + Y]);
    return { w, shot, rows };
}

test('nano bots from the jet float on when its force is spent', () => each((world, at) => {
    for (const force of [0.1, 0.3, 0.5, 0.8]) {
        const { rows } = swarm(world, force, 60);
        between(rows.reduce((sum, row) => sum + row, 0) / rows.length, 50, 70, `${at}, force ${force}`);
    }
}));

test('the edge of the screen takes no nano bots away', () => each((world, at) => {
    const { shot, rows } = swarm(world, 1, 30, 60);
    assert.ok(shot > 10, at);
    assert.equal(rows.length, shot, at);
}));

test('nano bots from the jet still eat, and explode when they find nothing', () => each((world, at) => {
    const alone = swarm(world, 0.5, 60);
    assert.equal(alone.rows.length, alone.shot, at);
    run(alone.w, 100);
    assert.equal(alone.w.count(NANOBOT) + flying(alone.w, NANOBOT), 0, at);
    const w = world(200, 100);
    box(w, 60, 0, 40, 100, SAND);
    fire(w, NANOBOT, 0.5, 20, { coarse: w.coarse });
    run(w, 60);
    assert.ok(w.count(SAND) < 3990, `${w.count(SAND)}, ${at}`);
}));

test('fire has a limit: its full force is 85 percent of what it has in it', () => {
    const { shot } = BY_ID[FIRE], free = { ...shot, limit: 1 };
    assert.equal(shot.limit, 0.85);
    for (const force of [0, 0.3, 1]) {
        assert.equal(speedFor(shot, force), speedFor(free, force * 0.85));
        assert.equal(spreadFor(shot, force, 0.5), spreadFor(free, force * 0.85, 0.5));
    }
    between(describe(FIRE, 1).celsius, 3420, 3430, 'full');
    assert.equal(describe(FIRE, 1).effect, 'Melts stone');
    for (const { id, key, shot } of SHOOTABLE) assert.equal(shot.limit === undefined, id !== FIRE, key);
});
