// Electricity: bolts through the air, and charge that runs through what conducts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPE, STATE, STATE_OF, BY_ID, CAP, MAX_TEMP } from '../src/elements.js';
import { World } from '../src/sim/world.js';
import { step } from '../src/sim/step.js';
import { zap, isLit, FULL, LIT, RESTS } from '../src/sim/electric.js';
import { shoot, describe, firstHit, canShoot } from '../src/sim/jet.js';
import { KIND, X, Y, PX, PY, SHADE, SLOT, DUST, ARC, POWER } from '../src/sim/flying.js';
import { UndoHistory } from '../src/history/undo.js';
import { Playback } from '../src/history/playback.js';
import { stamp, fill } from '../src/input/tools.js';
import { make, box, run, each, between, awakeCount, secondsUntil, burning, hottest, insulate, temp, at as cellAt } from './helpers.js';

const { EMPTY, ELECTRIC, STEEL, MOLTEN_METAL, WATER, ACID, LAVA, SLUDGE, WET_SAND, SAND, STONE, WOOD, WOOD_OILED,
    GLASS, OIL, ICE, NANOBOT, FIRE, SMOKE, STEAM, GRAVEL, ASH } = TYPE;

const tick = w => step(w, w.coarse ? 2 : 1);
const lit = w => w.charge.reduce((n, c) => n + (c > 0 ? 1 : 0), 0);
// The bolts in the air right now, as the ends of their pieces.
function bolts(w) {
    const { data: d, n } = w.flying, pieces = [];
    for (let p = 0; p < n * SLOT; p += SLOT) if (d[p + KIND] === (ELECTRIC | DUST)) pieces.push([d[p + PX], d[p + PY], d[p + X], d[p + Y], d[p + SHADE], d[p + POWER]]);
    return pieces;
}
// Hold the jet for some seconds.
function jet(w, seconds, force, { x = 10, y = w.height / 2, dx = 1, dy = 0, spread = 0.5 } = {}, always = () => {}) {
    const ticks = w.coarse ? 2 : 1;
    for (let t = 0; t < seconds * 120; t += ticks) {
        for (let k = 0; k < ticks; k++) shoot(w, x, y, dx, dy, force, ELECTRIC, spread);
        step(w, ticks);
        always(w);
    }
}
// How far a full charge gets along a bar of this, put in at its left end.
function runsFar(world, type, length = 900, change = () => {}) {
    const w = world(length, 7);
    box(w, 0, 0, length, 7, STONE);
    box(w, 0, 2, length, 3, type);
    change(w);
    zap(w, 3 * length, FULL);
    let far = 0;
    for (let t = 0; t < 400 && w.litCount > 0; t++) {
        w.charge.forEach((c, i) => { if (c > 0) far = Math.max(far, i % length); });
        tick(w);
    }
    assert.equal(w.litCount, 0);
    return far;
}

test('a charge runs far through steel, and not far through anything else that conducts', () => each((world, at) => {
    between(runsFar(world, STEEL), 600, 800, `steel, ${at}`);
    between(runsFar(world, MOLTEN_METAL), 400, 600, `molten metal, ${at}`);
    for (const [type, low, high] of [[ACID, 27, 40], [LAVA, 19, 30], [WATER, 15, 25], [SLUDGE, 10, 18], [WET_SAND, 8, 16]]) {
        between(runsFar(world, type, 60), low, high, `${BY_ID[type].key}, ${at}`);
    }
}, 1));

test('it passes no gap, and nothing that insulates', () => each((world, at) => {
    for (const type of [EMPTY, WOOD, WOOD_OILED, GLASS, STONE, ICE, SAND, GRAVEL, ASH, OIL]) {
        const far = runsFar(world, STEEL, 100, w => box(w, 50, 2, 1, 3, type));
        assert.ok(far < 50, `${BY_ID[type].key}: ${far}, ${at}`);
    }
    assert.equal(zap(make(), 30, FULL), false); // air
}, 1));

test('it goes on from one conductor into the next', () => each((world, at) => {
    const far = runsFar(world, STEEL, 200, w => { box(w, 50, 2, 10, 3, WATER); });
    assert.ok(far > 150, `${far}, ${at}`);
}, 1));

test('a closed ring of steel goes dark again', () => each((world, at) => {
    const w = world(80, 80);
    box(w, 10, 10, 60, 60, STEEL);
    box(w, 14, 14, 52, 52, EMPTY);
    assert.equal(zap(w, 12 * 80 + 40, FULL), true);
    let ticks = 0, most = 0;
    while (w.litCount > 0 && ticks < 1000) { tick(w); ticks += w.coarse ? 2 : 1; most = Math.max(most, w.litCount); }
    assert.ok(ticks < 200, `${ticks} ticks, ${at}`);
    assert.ok(most > 300, `${most}, ${at}`);
    assert.equal(lit(w), 0, at);
    assert.equal(w.count(STEEL), 3600 - 2704, at);
}, 1));

test('a cell that is lit, or was a moment ago, takes no other charge', () => {
    const w = make(20, 20);
    box(w, 0, 10, 20, 2, STEEL);
    assert.equal(zap(w, 10 * 20 + 5, FULL), true);
    assert.equal(zap(w, 10 * 20 + 5, FULL), false);
    for (let t = 0; t < LIT; t++) step(w);
    assert.equal(isLit(w, 10 * 20 + 5), false);
    assert.equal(zap(w, 10 * 20 + 5, FULL), false);
    for (let t = 0; t < RESTS; t++) step(w);
    assert.equal(zap(w, 10 * 20 + 5, FULL), true);
});

test('charge warms what it runs through, less the weaker it gets', () => {
    const w = make(60, 6);
    insulate(w);
    box(w, 0, 5, 60, 1, WATER); // one row, on the floor
    zap(w, 5 * 60, FULL);
    for (let t = 0; t < 10; t++) step(w);
    const warmth = x => temp(w, x, 5) - 20;
    between(warmth(1), 2, 5, 'beside it');
    assert.ok(warmth(16) < warmth(1) / 2 && warmth(16) > 0, `${warmth(16)}`);
    assert.equal(temp(w, 40, 5), 20);
});

test('nano bots at the end of a wire blow up', () => each((world, at) => {
    const w = world(120, 60);
    box(w, 10, 40, 80, 2, STEEL);
    box(w, 90, 38, 4, 4, NANOBOT);
    box(w, 90, 42, 4, 18, STONE);
    let burst = 0;
    for (let t = 0; t < 60; t++) { zap(w, 40 * 120 + 10, FULL); run(w, 1); burst = Math.max(burst, w.count(FIRE)); }
    assert.ok(w.count(NANOBOT) < 8, `${w.count(NANOBOT)} of 16 left, ${at}`); // some float away in time
    assert.ok(burst > 5, `${burst}, ${at}`);
}));

test('a bolt is jagged, stands still while it can be seen, and is soon gone', () => each((world, at) => {
    const w = world(400, 100);
    while (w.flying.n < 20) shoot(w, 10, 50, 1, 0, 0.5, ELECTRIC);
    const pieces = bolts(w);
    for (const [x0, y0, x1, y1] of pieces) between(Math.hypot(x1 - x0, y1 - y0), 0, 7.1, at);
    assert.ok(new Set(pieces.map(p => Math.floor(p[3]))).size > 5, `straight, ${at}`);
    tick(w);
    assert.deepEqual(bolts(w), pieces, at);
    for (let t = 0; t < 14; t++) tick(w);
    assert.equal(w.flying.n, 0, at);
    assert.equal(awakeCount(w), 0, at);
}));

// Bolts one at a time in open air, as their pieces.
function loose(world, count, force = 0.5, change = () => {}) {
    const w = world(1000, 500), all = [];
    change(w);
    while (all.length < count) {
        w.flying.clear();
        const before = bolts(w).length;
        shoot(w, 100, 250, 1, 0, force, ELECTRIC);
        if (bolts(w).length > before) all.push(bolts(w));
    }
    return all;
}
const far = ([, , x, y]) => Math.hypot(x - 100, y - 250);

test('bolts end at all kinds of distances: most are short, and a few go far', () => each((world, at) => {
    const ends = loose(world, 300, 0.4).map(pieces => Math.max(...pieces.map(far))).sort((a, b) => a - b), middle = ends[150];
    assert.ok(ends[295] > 1.7 * middle, `${ends[295]} and ${middle}, ${at}`);
    for (const end of ends) assert.ok(ends.filter(e => Math.abs(e - end) < middle * 0.03).length < 45, `a ring at ${end}, ${at}`);
}, 1));

test('a bolt gets dimmer on its way, forks, and ends in fine threads', () => each((world, at) => {
    const mean = list => list.reduce((a, b) => a + b, 0) / list.length;
    let tips = 0;
    const all = loose(world, 60), first = [], last = [];
    for (const pieces of all) {
        const sorted = [...pieces].sort((a, b) => far(a) - far(b)), some = Math.ceil(pieces.length / 5);
        first.push(mean(sorted.slice(0, some).map(p => p[5])));
        last.push(mean(sorted.slice(-some).map(p => p[5])));
        const starts = new Set(pieces.map(([x, y]) => `${x} ${y}`));
        tips += pieces.filter(([, , x, y]) => !starts.has(`${x} ${y}`)).length;
    }
    assert.ok(mean(last) < 0.7 * mean(first), `${mean(last)} and ${mean(first)}, ${at}`);
    assert.ok(tips / all.length > 5, `${tips / all.length} ends for each, ${at}`);
}, 1));

test('a bolt that hits a wall crawls along it, and into metal it finds there', () => each((world, at) => {
    const wall = w => box(w, 160, 0, 20, 500, STONE);
    let most = 0;
    for (const pieces of loose(world, 100, 0.4, wall)) {
        for (const [, , x] of pieces) assert.ok(x < 162, `${x}, ${at}`);
        const along = pieces.filter(([x0, , x1]) => x0 >= 158 && x1 >= 158).map(([, y0, , y1]) => Math.abs(y1 - y0));
        most = Math.max(most, along.reduce((a, b) => a + b, 0));
    }
    assert.ok(most > 12, `${most}, ${at}`);
}, 1));

const beams = w => bolts(w).filter(([, , , , look]) => look !== ARC);

test('with more force bolts join into one straight beam, with lightning around it', () => each((world, at) => {
    const shot = (force, spread) => { const w = world(400, 100); tick(w); for (let t = 0; t < 10; t++) { shoot(w, 10, 50, 1, 0, force, ELECTRIC, spread); tick(w); } return w; };
    assert.equal(beams(shot(0.5)).length, 0, at);
    const w = shot(1), straight = beams(w), around = bolts(w).filter(b => b[4] === ARC);
    assert.ok(straight.length > 0, at);
    for (const [, y0, x1, y1] of straight) { assert.equal(y0, y1); assert.ok(x1 > 395, `${x1}, ${at}`); }
    assert.ok(around.length > 10, `${around.length}, ${at}`);
    const close = around.filter(([, y0, , y1]) => Math.abs(y0 - 50) < 14 && Math.abs(y1 - 50) < 14);
    assert.ok(close.length > 0.4 * around.length, `${close.length} of ${around.length}, ${at}`); // the others leave it for good
    assert.equal(beams(shot(1, 1)).length, 0, `a wide fan, ${at}`);
    assert.ok(beams(shot(0.5, 0)).length > 0, `a thin line, ${at}`);
}, 2));

test('the full beam has no end in the air', () => each((world, at) => {
    const w = world(1600, 40);
    shoot(w, 10, 20, 1, 0, 1, ELECTRIC);
    assert.ok(beams(w).some(([, , x]) => x > 1595), at);
}, 1));

test('a weaker beam frays: it gets thinner, its end moves a little all the time, and loose bolts go on from there', () => each((world, at) => {
    const w = world(1600, 200), ends = [];
    for (let t = 0; t < 60; t++) {
        shoot(w, 10, 100, 1, 0, 0.72, ELECTRIC);
        const core = beams(w).sort((a, b) => a[2] - b[2]), last = core.at(-1);
        ends.push(last[2]);
        assert.ok(last[5] < 0.7 * core[0][5], `${last[5]} and ${core[0][5]}, ${at}`);
        w.flying.clear();
        tick(w);
    }
    assert.ok(new Set(ends).size > 25 && Math.max(...ends) - Math.min(...ends) > 15, `${ends.map(Math.round)}, ${at}`);
    for (let t = 1; t < 60; t++) assert.ok(Math.abs(ends[t] - ends[t - 1]) < 12, `a jump of ${ends[t] - ends[t - 1]}, ${at}`);
    let beyond = 0;
    for (let t = 0; t < 20; t++) { shoot(w, 10, 100, 1, 0, 0.72, ELECTRIC); beyond += bolts(w).filter(b => b[4] === ARC && b[2] > Math.max(...ends) + 20).length; w.flying.clear(); }
    assert.ok(beyond > 20, `${beyond}, ${at}`);
}, 1));

test('the beam and its arcs stop at a wall, also one of corners', () => each((world, at) => {
    const w = world(200, 100);
    for (let y = 0; y < 100; y++) box(w, 60 + (y % 20 < 10 ? y % 20 : 20 - y % 20), y, 1, 1, STEEL);
    insulate(w);
    for (let t = 0; t < 20; t++) {
        w.temp.fill(20);
        shoot(w, 10, 45, 1, 0.01, 0.65, ELECTRIC); // at full force it cuts through
        for (const [, , x1] of bolts(w)) assert.ok(x1 < 72, `${x1}, ${at}`);
        tick(w);
    }
}, 2));

test('the full beam is as hot as lightning and cuts deeper than fire, but takes no more than it has heat for', () => each((world, at) => {
    const left = (type, jetOf, seconds, force = 1) => {
        const w = world(200, 60);
        box(w, 60, 0, 140, 60, type);
        for (let t = 0; t < seconds * 60; t++) { for (let k = 0; k < 2; k++) shoot(w, 10, 30, 1, 0, force, jetOf); run(w, 1); }
        assert.ok(hottest(w, type) <= MAX_TEMP, at);
        let deep = 0;
        while (deep < 140 && w.cells[30 * 200 + 60 + deep] !== type) deep++;
        return { gone: 8400 - w.count(type), deep };
    };
    for (const type of [STONE, GLASS]) {
        const beam = left(type, ELECTRIC, 0.1), fire = left(type, FIRE, 0.1);
        assert.ok(beam.deep > fire.deep && beam.gone > fire.gone, `${BY_ID[type].key}: ${beam.deep} and ${fire.deep}, ${at}`);
    }
    between(left(STEEL, ELECTRIC, 0.2).gone, 10, 24 * 300000 / 45000, `steel, ${at}`); // half of the heat runs off through it
    assert.ok(left(STONE, ELECTRIC, 0.2, 0.6).gone < 10, at); // hardly a beam yet
    assert.ok(describe(ELECTRIC, 1).celsius > 5 * describe(FIRE, 1).celsius);
}, 2));

test('the beam goes on behind what it turned to vapor, in the same tick', () => each((world, at) => {
    const w = world(200, 60);
    box(w, 60, 0, 1, 60, STONE);
    box(w, 100, 0, 1, 60, STEEL);
    shoot(w, 10, 30, 1, 0, 1, ELECTRIC);
    assert.equal(w.cells[30 * 200 + 60] === STONE, false, at);
    assert.equal(w.cells[30 * 200 + 100] === STEEL, false, at);
    assert.ok(beams(w).some(([, , x1]) => x1 > 195), at);
}));

test('a beam that starts just outside the grid ends, and changes nothing there', () => {
    for (const [x, y, dx, dy] of [[30.8, 60.1, 0.6, -0.8], [30.8, -0.1, 0.6, 0.8], [-0.1, 30.8, 0.8, 0.6], [100.1, 30.8, -0.8, 0.6]]) {
        const w = make(100, 60);
        box(w, 0, 0, 100, 60, STONE);
        shoot(w, x, y, dx, dy, 1, ELECTRIC);
        for (const type of w.cells) assert.ok(BY_ID[type]);
    }
});

test('no bolt gets through a wall one cell thick, not even between two corners', () => each((world, at) => {
    for (const type of [STONE, GLASS, STEEL, WOOD]) {
        const w = world(200, 100);
        // Stairs: every cell touches the next one only at a corner.
        for (let y = 0; y < 100; y++) box(w, 60 + (y % 20 < 10 ? y % 20 : 20 - y % 20), y, 1, 1, type);
        insulate(w);
        for (let t = 0; t < 60; t++) {
            shoot(w, 10, 50, 1, 0, 0.35, ELECTRIC);
            for (const [, y0, x1, y1] of bolts(w)) assert.ok(x1 < 72, `${BY_ID[type].key}, ${x1} ${y0} ${y1}, ${at}`);
            tick(w);
        }
    }
}, 2));

test('bolts turn toward metal', () => each((world, at) => {
    const hits = type => {
        const w = world(200, 120);
        box(w, 100, 45, 4, 4, type); // beside the line of the jet, which goes along row 60
        let n = 0;
        for (let t = 0; t < 400; t++) {
            shoot(w, 60, 60, 1, 0, 0.5, ELECTRIC);
            n += bolts(w).some(([, , x, y]) => x >= 99.5 && x <= 104.5 && y >= 44.5 && y <= 49.5) ? 1 : 0;
            w.flying.clear();
        }
        return n;
    };
    const metal = hits(STEEL), glass = hits(GLASS);
    assert.ok(metal > 2 * glass + 10, `${metal} hit steel and ${glass} glass, ${at}`);
}, 1));

test('the jet lights wood and oil, and sets off nano bots', () => each((world, at) => {
    for (const type of [WOOD, WOOD_OILED, OIL]) {
        const w = world(120, 60);
        box(w, 0, 50, 120, 10, STONE);
        box(w, 60, 30, 20, 20, type);
        box(w, 80, 30, 2, 20, STONE);
        box(w, 58, 34, 2, 16, STONE);
        jet(w, 1, 0.4, { y: 25, dx: 0.98, dy: 0.17 });
        assert.ok(burning(w) > 0 || w.count(type) < 300, `${BY_ID[type].key}, ${at}`);
    }
    const w = world(120, 60);
    box(w, 60, 20, 20, 20, NANOBOT);
    jet(w, 0.5, 0.4);
    run(w, 30);
    assert.ok(w.count(NANOBOT) < 5, `${w.count(NANOBOT)}, ${at}`); // one may float away
}, 2));

test('a strong bolt turns sand to glass and melts stone, a weak one does not', () => each((world, at) => {
    const shot = (type, force, seconds = 1) => {
        const w = world(120, 60);
        box(w, 60, 0, 30, 60, type);
        jet(w, seconds, force);
        return w;
    };
    assert.ok(shot(SAND, 0.7, 2).count(GLASS) > 10, at);
    assert.equal(shot(SAND, 0.2).count(GLASS), 0, at);
    const stone = shot(STONE, 1);
    assert.ok(stone.count(STONE) < 1790, `${stone.count(STONE)}, ${at}`);
    assert.equal(shot(STONE, 0.3, 2).count(STONE), 1800, at);
    assert.ok(shot(ICE, 0.7).count(ICE) < 1780, at);
    assert.ok(shot(GLASS, 1).count(GLASS) < 1790, at);
    const steel = shot(STEEL, 0.5, 3);
    assert.equal(steel.count(STEEL), 1800, at); // it runs off through steel
    between(hottest(steel, STEEL), 25, 400, at);
}, 1));

test('it does nothing to fire, smoke and steam', () => {
    for (const type of [FIRE, SMOKE, STEAM]) {
        const w = make(60, 40);
        box(w, 20, 10, 20, 20, type);
        const before = [w.cells.slice(), w.life.slice()];
        for (let k = 0; k < 20; k++) shoot(w, 2, 20, 1, 0, 1, ELECTRIC);
        assert.deepEqual([w.cells, w.life], before, BY_ID[type].key);
    }
});

test('loose bolts over a pond warm the water and the pond stays', () => each((world, at) => {
    const w = world(120, 60);
    box(w, 0, 50, 120, 10, STONE);
    box(w, 30, 40, 2, 10, STONE); box(w, 92, 40, 2, 10, STONE);
    box(w, 32, 42, 60, 8, WATER);
    jet(w, 5, 0.5, { x: 60, y: 5, dx: 0, dy: 1 });
    between(hottest(w, WATER), 25, 400, at); // above 100 it is boiling
    assert.ok(w.count(WATER) > 300, `${w.count(WATER)}, ${at}`);
}, 1));

test('the brush draws sparks in open cells only, and they crackle out', () => each((world, at) => {
    const w = world(80, 60);
    box(w, 0, 40, 80, 20, SAND);
    stamp(w, 40, 38, 20, ELECTRIC);
    assert.equal(w.count(SAND), 1600, at);
    assert.ok(w.count(ELECTRIC) > 100, at);
    let jumped = 0;
    for (let t = 0; t < 10; t++) { tick(w); jumped += bolts(w).length; }
    assert.ok(jumped > 20, `${jumped}, ${at}`);
    assert.ok(secondsUntil(w, 5, w => w.count(ELECTRIC) === 0) < 1, at);
    assert.ok(secondsUntil(w, 60, w => awakeCount(w) === 0 && w.flying.n === 0) < 60, at);
}));

test('sparks go into metal, light oil and set off nano bots', () => each((world, at) => {
    const held = (w, x, y, seconds) => { let most = 0; for (let t = 0; t < seconds * 60; t++) { stamp(w, x, y, 5, ELECTRIC); run(w, 1); most = Math.max(most, w.litCount); } return most; };
    const w = world(100, 40);
    box(w, 0, 20, 100, 3, STEEL);
    between(held(w, 50, 17, 0.5), 100, 300, `steel, ${at}`);
    const oil = world(60, 40);
    box(oil, 0, 25, 60, 15, OIL);
    held(oil, 30, 22, 1.5);
    assert.ok(burning(oil) > 0 || oil.count(OIL) < 850, at);
    const bots = world(60, 40);
    box(bots, 25, 20, 10, 10, NANOBOT);
    held(bots, 30, 17, 0.5);
    run(bots, 30);
    assert.equal(bots.count(NANOBOT), 0, at);
}, 2));

test('the brush warms stone and sand, and does not melt them', () => each((world, at) => {
    for (const type of [STONE, SAND]) {
        const w = world(80, 60);
        box(w, 0, 30, 80, 30, type);
        for (let t = 0; t < 5 * 60; t++) { stamp(w, 40, 25, 12, ELECTRIC); run(w, 1); }
        assert.equal(w.count(type), 2400, `${BY_ID[type].key}, ${at}`);
        between(hottest(w, type), 25, 480, `${BY_ID[type].key}, ${at}`);
    }
}, 1));

test('undo in the middle of a bolt brings back the scene without any charge', () => {
    const w = make(120, 60), history = new UndoHistory(w);
    box(w, 50, 10, 4, 40, STEEL);
    box(w, 60, 40, 30, 10, WATER);
    const cells = w.cells.slice(), temps = w.temp.slice();
    history.record();
    jet(w, 0.3, 1);
    assert.ok(w.litCount > 0);
    history.undo();
    assert.equal(w.litCount, 0);
    assert.equal(lit(w), 0);
    assert.deepEqual([w.cells, w.temp], [cells, temps]);
    for (let t = 0; t < 30; t++) step(w);
    assert.equal(lit(w), 0);
    assert.equal(w.flying.n, 0);
});

test('stepping back and forward in the middle of a bolt gives the same scenes, without any charge', () => {
    const w = make(120, 60), play = new Playback(w), seen = [];
    box(w, 50, 10, 4, 40, STEEL);
    box(w, 60, 0, 30, 60, SAND);
    w.markEdits();
    play.save();
    const look = () => [w.cells.slice(), w.flying.save()];
    for (let f = 0; f < 40; f++) {
        for (let k = 0; k < 2; k++) { shoot(w, 10, 30, 1, 0, 0.7, ELECTRIC); step(w); }
        play.save();
        seen.push(look());
    }
    assert.ok(w.litCount > 0);
    for (let f = 38; f >= 20; f--) {
        assert.ok(play.stepBack());
        assert.equal(lit(w) + w.litCount, 0);
        assert.deepEqual(look(), seen[f], `back to ${f}`);
    }
    for (let f = 21; f < 40; f++) {
        assert.ok(play.stepForward());
        assert.deepEqual(look(), seen[f], `on to ${f}`);
    }
});

test('clearing and resizing in the middle of a bolt leave nothing behind', () => {
    for (const change of [w => w.clear(), w => w.resize(90, 70), w => w.resize(150, 50)]) {
        const w = make(120, 60);
        box(w, 20, 20, 60, 30, STEEL);
        jet(w, 0.2, 1);
        assert.ok(w.litCount > 0);
        change(w);
        assert.equal(w.litCount, 0);
        assert.equal(w.charge.length, w.size);
        assert.equal(lit(w), 0);
        for (let t = 0; t < 20; t++) { shoot(w, 5, 25, 1, 0, 1, ELECTRIC); step(w); }
    }
});

test('a screen full of steel never has more cells lit than there is room for', () => {
    const w = new World(860, 360, 5);
    box(w, 30, 0, 830, 360, STEEL);
    let most = 0;
    for (let t = 0; t < 120; t++) { shoot(w, 5, 180, 1, 0, 1, ELECTRIC); step(w); most = Math.max(most, w.litCount); }
    assert.ok(most > 20000 && most <= 60000, `${most}`);
    assert.equal(lit(w), w.litCount);
    for (let t = 0; t < 400 && w.litCount > 0; t++) step(w);
    assert.equal(lit(w), 0);
});

test('filling a room with sparks does not break anything', () => {
    const w = make(200, 120);
    box(w, 0, 60, 200, 4, STEEL);
    fill(w, 5, 5, ELECTRIC);
    assert.ok(w.count(ELECTRIC) > 10000);
    run(w, 60);
    assert.equal(w.count(ELECTRIC), 0);
    assert.equal(w.count(STEEL), 800);
});

test('the values beside the cursor are its voltage and its reach', () => {
    assert.ok(canShoot(ELECTRIC));
    let last = { volts: 0, reach: 0, celsius: null };
    for (let k = 0; k <= 20; k++) {
        const now = describe(ELECTRIC, k / 20);
        assert.deepEqual(Object.keys(now).sort(), ['celsius', 'effect', 'reach', 'volts']);
        assert.ok(now.volts > last.volts && (now.reach > last.reach || last.reach === Infinity) && now.celsius >= last.celsius, `${k}`);
        last = now;
    }
    between(describe(ELECTRIC, 0).volts, 900, 1100, 'gentle');
    between(last.volts, 9e6, 11e6, 'full');
    assert.equal(last.reach, Infinity); // the full beam goes on until it hits something
    between(describe(ELECTRIC, 1, 1).reach, 6.9, 7.1, 'a fan, in meters');
    assert.equal(describe(ELECTRIC, 0.3).celsius, null); // it has no beam yet
    assert.equal(describe(ELECTRIC, 1).celsius, 27800); // air that lightning runs through
    assert.equal(describe(ELECTRIC, 1, 1).celsius, null); // a fan never gets one
    assert.equal(describe(ELECTRIC, 0.3).effect, 'Runs through metal and water');
    assert.equal(describe(ELECTRIC, 0.65).effect, 'Melts stone');
    assert.equal(describe(ELECTRIC, 1).effect, 'Vaporizes stone');
});

test('what the jet will hit is only as far away as it reaches', () => {
    const w = make(400, 100);
    box(w, 150, 0, 5, 100, STONE);
    assert.equal(firstHit(w, 10, 50, 1, 0, 0.05, ELECTRIC), null); // reaches 48 cells
    assert.deepEqual(firstHit(w, 10, 50, 1, 0, 0.5, ELECTRIC), { x: 150, y: 50 });
    assert.equal(firstHit(w, 10, 50, -1, 0, 0.5, ELECTRIC), null);
});

test('it is a spark, which is open for other things like fire is', () => {
    assert.equal(STATE_OF[ELECTRIC], STATE.SPARK);
    assert.equal(CAP[ELECTRIC], 0);
    const w = make(20, 40);
    box(w, 0, 20, 20, 1, ELECTRIC);
    box(w, 10, 5, 1, 1, SAND);
    run(w, 60);
    assert.equal(cellAt(w, 10, 39), SAND);
});
