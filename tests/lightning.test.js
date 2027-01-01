// How lightning finds its way: toward what conducts, into one laser, and down from the brush.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPE, BY_ID } from '../src/elements.js';
import { crater } from '../src/sim/blast.js';
import { shoot } from '../src/sim/jet.js';
import { step } from '../src/sim/step.js';
import { bolt, strikeDown, strikesOf } from '../src/sim/electric.js';
import { KIND, X, Y, PX, PY, SHADE, SLOT, DUST, ARC, BURSTS, PATH, VX, POWER } from '../src/sim/flying.js';
import { stamp } from '../src/input/tools.js';
import { box, each, insulate, make, run, burning } from './helpers.js';

const { EMPTY, ELECTRIC, WOOD, OIL, NANOBOT, STEEL, WATER, STONE, GLASS, WET_SAND, MOLTEN_METAL, SAND, LAVA, GRAVEL, ASH } = TYPE;

// The pieces of lightning in the air, as [x0, y0, x1, y1, look, power].
function bolts(w) {
    const { data: d, n } = w.flying, pieces = [];
    for (let p = 0; p < n * SLOT; p += SLOT) if (d[p + KIND] === (ELECTRIC | DUST)) pieces.push([d[p + PX], d[p + PY], d[p + X], d[p + Y], d[p + SHADE], d[p + POWER]]);
    return pieces;
}
const touches = (pieces, x0, y0, x1, y1) => pieces.some(([, , x, y]) => x >= x0 - 1 && x <= x1 + 1 && y >= y0 - 1 && y <= y1 + 1);

// How many of 400 ticks of the jet, shot to the right along row 150, reach a box of 6 x 60 that
// starts 60 cells to the side of it.
function pulled(world, type, force, { spread = 0.5, more = () => {} } = {}) {
    const w = world(300, 300);
    box(w, 130, 30, 6, 60, type);
    more(w);
    let n = 0;
    for (let t = 0; t < 400; t++) {
        shoot(w, 60, 150, 1, 0, force, ELECTRIC, spread);
        if (touches(bolts(w), 130, 30, 136, 90)) n++;
        w.flying.clear();
        for (const k of ['charge']) w[k].fill(0);
        w.litCount = 0;
        w.front.count = 0;
    }
    return n;
}

test('a gentle bolt bends far to the side, toward metal', () => each((world, at) => {
    const steel = pulled(world, STEEL, 0.3), glass = pulled(world, GLASS, 0.3);
    assert.ok(steel > 100 && steel > 8 * (glass + 1), `${steel} reach steel and ${glass} glass, ${at}`);
}, 1));

test('the better something conducts, the more bolts it gets', () => each((world, at) => {
    const w = world(300, 300), hits = { [STEEL]: 0, [WATER]: 0 };
    box(w, 120, 60, 6, 60, STEEL); // both are equally far from the jet
    box(w, 120, 180, 6, 60, WATER);
    for (let t = 0; t < 600; t++) {
        shoot(w, 60, 150, 1, 0, 0.3, ELECTRIC);
        if (touches(bolts(w), 120, 60, 126, 120)) hits[STEEL]++;
        if (touches(bolts(w), 120, 180, 126, 240)) hits[WATER]++;
        w.flying.clear();
    }
    assert.ok(hits[STEEL] > 1.5 * hits[WATER] && hits[WATER] > 5, `${hits[STEEL]} steel, ${hits[WATER]} water, ${at}`);
    const alone = [STEEL, MOLTEN_METAL, WATER, WET_SAND].map(type => pulled(world, type, 0.3));
    assert.ok(alone[0] > alone[2] && alone[1] > alone[2] && alone[2] > alone[3], `${alone}, ${at}`);
}, 1));

test('bolts bend less with more force, and not at all at full force', () => each((world, at) => {
    const w = world(300, 300);
    box(w, 130, 30, 6, 60, STEEL);
    const reach = bend => {
        let n = 0;
        for (let t = 0; t < 400; t++) { bolt(w, 60, 150, 0, 400, 100, 10, bend); if (touches(bolts(w), 130, 30, 136, 90)) n++; w.flying.clear(); }
        return n;
    };
    const [none, some, most] = [0, 0.3, 1].map(reach);
    assert.ok(most > 1.3 * some && some > none + 5, `${[none, some, most]}, ${at}`);
    const [half, strong, full] = [0.6, 0.8, 1].map(force => pulled(world, STEEL, force));
    assert.ok(half > strong && strong > full, `${[half, strong, full]}, ${at}`);
}, 1));

test('bolts do not bend toward metal behind a wall', () => each((world, at) => {
    const open = pulled(world, STEEL, 0.3), hidden = pulled(world, STEEL, 0.3, { more: w => box(w, 60, 96, 200, 4, STONE) });
    assert.equal(hidden, 0, at);
    let near = 0; // nor do they gather at the wall in front of it
    const ends = behind => {
        const w = world(300, 300);
        box(w, 130, 30, 6, 60, behind);
        box(w, 60, 96, 200, 4, STONE);
        let n = 0;
        for (let t = 0; t < 400; t++) { shoot(w, 60, 150, 1, 0, 0.3, ELECTRIC); if (touches(bolts(w), 60, 100, 260, 100)) n++; w.flying.clear(); }
        return n;
    };
    const steel = ends(STEEL), nothing = ends(EMPTY);
    assert.ok(Math.abs(steel - nothing) < 45, `${steel} at the wall with steel behind it, ${nothing} without, ${at}`);
    assert.ok(open > 100, `${open}, ${at}`);
}, 1));

// --- From bolts to one laser ---

// Shot to the right along the middle for a while: the pieces that are in the air then.
function shot(world, force, { width = 600, high = 200, ticks = 24 } = {}) {
    const w = world(width, high), all = [];
    for (let t = 0; t < ticks; t++) {
        w.flying.clear();
        shoot(w, 10, high / 2, 1, 0, force, ELECTRIC);
        all.push(...bolts(w));
        w.steps++;
    }
    return all;
}
const long = ([x0, y0, x1, y1]) => Math.hypot(x1 - x0, y1 - y0);
// How far from a straight line the light of the thick pieces is, on average.
function strays(pieces, middle) {
    let sum = 0, all = 0;
    for (const p of pieces) if (p[4] !== ARC && p[2] > 60) { sum += Math.abs(p[3] - middle) * long(p) * p[5]; all += long(p) * p[5]; }
    return sum / all;
}

test('no straight line shows up between the bolts: what they join into is jagged and gets straight bit by bit', () => each((world, at) => {
    let last = Infinity;
    for (const force of [0.6, 0.66, 0.72, 0.78, 0.84]) {
        const pieces = shot(world, force), thick = pieces.filter(p => p[4] !== ARC);
        assert.ok(thick.length > 0 && thick.every(p => long(p) < 14), `${Math.max(...thick.map(long))} at ${force}, ${at}`);
        const now = strays(pieces, 100);
        assert.ok(now < last && now > 0.05, `${now} after ${last} at ${force}, ${at}`);
        last = now;
    }
    assert.equal(strays(shot(world, 1), 100), 0);
}, 1));

test('loose bolts zigzag less, the more have joined', () => each((world, at) => {
    const wide = force => { const ends = shot(world, force, { ticks: 200 }).filter(p => p[4] === ARC && p[2] > 150 && p[2] < 250).map(p => Math.abs(p[3] - 100)); return ends.reduce((a, b) => a + b, 0) / ends.length; };
    const [few, half, most] = [0.55, 0.65, 0.75].map(wide); // later the branches that leave it for good are most of them
    assert.ok(few > 1.15 * half && half > 1.15 * most, `${[few, half, most]}, ${at}`);
}, 1));

test('the light grows evenly from bolts to laser', () => each((world, at) => {
    const light = force => shot(world, force, { ticks: 120 }).reduce((sum, p) => sum + long(p) * p[5] * (p[4] === ARC ? 0.3 : 1), 0) / 120;
    let before = light(0.52);
    for (let force = 0.56; force < 0.93; force += 0.04) {
        const now = light(force);
        assert.ok(now > 0.7 * before && now < 2.4 * before, `${now} after ${before} at ${force}, ${at}`);
        before = now;
    }
}, 1));

test('at full force some branches still shoot off to the sides, and run forward', () => each((world, at) => {
    const around = shot(world, 1, { ticks: 120 }).filter(p => p[4] === ARC);
    const away = around.filter(p => Math.abs(p[3] - 100) > 14);
    assert.ok(away.length > 60, `${away.length} pieces far from it, ${at}`);
    assert.ok(away.filter(p => p[2] > p[0]).length > 0.8 * away.length, at);
}, 1));

test('the branches that leave the laser are only light: they burn, charge and set off nothing', () => each((world, at) => {
    for (const type of [WOOD, STEEL, NANOBOT]) {
        const w = world(300, 100);
        box(w, 30, 10, 250, 4, type);
        box(w, 30, 86, 250, 4, type);
        insulate(w);
        for (let t = 0; t < 120; t++) { shoot(w, 10, 50, 1, 0, 1, ELECTRIC); w.flying.clear(); }
        assert.ok(w.temp.every((c, i) => w.cells[i] !== type || c <= 20), `${type}, ${at}`);
        assert.equal(w.litCount, 0, `${type}, ${at}`);
        assert.equal(w.cells.filter(c => c === type).length, 2000, `${type}, ${at}`);
    }
}, 1));

// --- Strikes from the brush ---

const held = (w, x, y, size, seconds, see) => {
    const waits = [], ticks = w.coarse ? 2 : 1;
    for (let t = 0; t < seconds * 120; t += ticks) { strikeDown(w, x, y, size, waits, t === 0 ? 0 : ticks); see?.(t); step(w, ticks); }
};

test('one bolt for a small brush, and one more for every ten cells', () => {
    for (const [size, many] of [[1, 1], [5, 1], [9, 1], [10, 2], [19, 2], [20, 3], [30, 4], [40, 5], [49, 5], [50, 6]]) assert.equal(strikesOf(size), many, `size ${size}`);
});

test('a strike comes down from the brush to the ground at once, each in its own part of the brush', () => each((world, at) => {
    for (const size of [1, 50]) {
        const w = world(200, 160), ends = [];
        box(w, 0, 150, 200, 10, STONE);
        held(w, 100, 20, size, 2, () => { for (const p of bolts(w)) if (p[3] > 145) ends.push(p[2]); });
        const low = Math.min(...ends), high = Math.max(...ends);
        assert.ok(ends.length > 4 && low > 0 && high < 200, `${ends.length}, size ${size}, ${at}`);
        if (size === 50) assert.ok(high - low > 30, `${high - low}, ${at}`);
    }
    const w = world(200, 160);
    box(w, 0, 150, 200, 10, STONE);
    strikeDown(w, 100, 20, 5, [], 0); // a short tap
    assert.ok(bolts(w).some(p => p[3] > 145), at);
}, 2));

test('strikes come one after the other, and no part of the brush strikes more than 2.5 times a second', () => each((world, at) => {
    const w = world(300, 100), waits = [];
    box(w, 0, 90, 300, 10, STONE);
    const all = [], parts = [[], [], [], [], [], []], seen = new Set();
    for (let t = 0; t < 120 * 6; t++) {
        strikeDown(w, 150, 30, 50, waits, t === 0 ? 0 : 1);
        for (const one of w.struck) if (!seen.has(one)) { seen.add(one); parts[Math.floor((one[3] - 125.5) * 6 / 50)].push(t); all.push(t); }
        w.flying.clear();
        w.steps++;
    }
    for (const part of parts) {
        assert.ok(part.length >= 4, `${part.length}, ${at}`);
        for (let k = 1; k < part.length; k++) assert.ok(part[k] - part[k - 1] >= 48, `${part[k] - part[k - 1]}, ${at}`);
    }
    assert.ok(new Set(all.slice(0, 6)).size >= 4, `${all.slice(0, 6)}, ${at}`);
}, 2));

test('a steel pole takes the strikes around it, and gets a charge', () => each((world, at) => {
    const near = pole => {
        const w = world(300, 160);
        insulate(w);
        box(w, 0, 150, 300, 10, STONE);
        if (pole) box(w, 170, 70, 3, 80, STEEL);
        const hits = new Set();
        let lit = 0;
        held(w, 130, 15, 5, 12, () => { for (const one of w.struck) if (one[1] > 168 && one[1] < 175 && one[2] < 148) hits.add(one); lit = Math.max(lit, w.litCount); });
        return [hits.size, lit];
    };
    const [hits, lit] = near(true), [none] = near(false);
    assert.ok(hits > 8 && none === 0 && lit > 50, `${hits} with it, ${none} without, ${lit} lit, ${at}`);
}, 2));

test('a strike lights wood and oil and sets off nano bots, and on metal it runs right in', () => each((world, at) => {
    for (const type of [WOOD, OIL]) {
        const w = world(100, 60);
        box(w, 0, 45, 100, 15, type);
        let fire = 0;
        held(w, 50, 10, 5, 1.5, () => { fire = Math.max(fire, burning(w)); });
        assert.ok(fire > 0, `${type}, ${at}`);
    }
    const bots = world(60, 40);
    box(bots, 20, 30, 20, 10, NANOBOT);
    held(bots, 30, 5, 5, 1);
    run(bots, 60);
    assert.equal(bots.count(NANOBOT), 0, at);
    const inside = world(60, 40);
    box(inside, 0, 0, 60, 40, STEEL);
    held(inside, 30, 20, 9, 0.2);
    assert.ok(inside.litCount > 100, at);
}, 2));

test('a brush at the edge or partly outside still strikes, and it does not get slow', () => {
    for (const [x, y] of [[0, 0], [299, 5], [-10, 60], [310, -20], [150, 99], [150, 130]]) {
        const w = make(300, 100);
        box(w, 0, 90, 300, 10, WATER);
        held(w, x, y, 50, 1);
        for (const p of bolts(w)) assert.ok(p.every(Number.isFinite));
    }
});

// --- Glass tubes in sand ---

// The cells of one material, and how many groups that touch they are in.
function groups(w, type) {
    const seen = new Uint8Array(w.cells.length), out = [];
    w.cells.forEach((t, i) => {
        if (t !== type || seen[i]) return;
        const group = [i];
        seen[i] = 1;
        for (const c of group) for (const dy of [-1, 0, 1]) for (const dx of [-1, 0, 1]) {
            const n = c + dy * w.width + dx;
            if (w.cells[n] === type && !seen[n]) { seen[n] = 1; group.push(n); }
        }
        out.push(group);
    });
    return out;
}

test('a strike into dry sand leaves one thin tube of glass that goes down, and nothing is made or lost', () => each((world, at) => {
    let forked = 0;
    for (let k = 0; k < 12; k++) {
        const w = world(80, 80);
        box(w, 0, 40, 80, 40, SAND);
        for (let t = 0; t < k; t++) w.rand();
        strikeDown(w, 20 + 3 * k, 10, 5, [], 0);
        run(w, 60);
        const tubes = groups(w, GLASS);
        assert.equal(tubes.length, 1, at);
        const rows = tubes[0].map(i => Math.floor(i / 80)), deep = Math.max(...rows) - Math.min(...rows) + 1;
        assert.ok(tubes[0].length >= 5 && tubes[0].length <= 15 && deep >= 4 && Math.min(...rows) <= 45, `${tubes[0].length} cells, ${deep} deep, ${at}`);
        if (rows.length > new Set(rows).size) forked++;
        assert.equal(w.count(SAND) + w.count(GLASS), 3200, at);
    }
    assert.ok(forked > 1, `${forked}, ${at}`);
}, 2));

test('wet sand takes the charge instead, and no tube grows into it or into anything else', () => each((world, at) => {
    const w = world(80, 80);
    box(w, 0, 40, 80, 40, WET_SAND);
    let lit = 0;
    held(w, 40, 10, 5, 1, () => { lit = Math.max(lit, w.litCount); });
    assert.ok(lit > 5 && w.count(GLASS) === 0, `${lit}, ${at}`);
    const thin = world(80, 80);
    box(thin, 0, 40, 80, 3, SAND);
    box(thin, 0, 43, 80, 37, STONE);
    held(thin, 40, 10, 5, 2);
    assert.equal(thin.count(STONE), 80 * 37, at);
}, 1));

test('holding the brush over a beach does not turn it to glass', () => each((world, at) => {
    const w = world(200, 120);
    box(w, 0, 80, 200, 40, SAND);
    let first = 0;
    held(w, 100, 20, 50, 20, t => { if (t === 600) first = w.count(GLASS); });
    const glass = w.count(GLASS), all = glass + everywhere(w, SAND);
    assert.ok(first > 10 && glass < 0.05 * 8000, `${first}, then ${glass}, ${at}`);
    assert.ok(all > 7985 && all <= 8000 && w.count(LAVA) === 0, // grains that fly may wear down, as in a jet
         `${all} and ${w.count(LAVA)} lava, ${at}`);
}, 1));

// --- What a review of all this found ---

// The most strikes that land in one place in one second, and all there were.
function busiest(w, seconds, hold) {
    const ends = [], ticks = w.coarse ? 2 : 1;
    for (let t = 0; t < seconds * 120; t += ticks) {
        w.flying.clear();
        hold(t, ticks);
        if (w.flying.n > 0) ends.push([t, ...w.struck.at(-1).slice(1, 3)]);
        step(w, ticks);
    }
    let most = 0;
    for (const [t0, x0, y0] of ends) most = Math.max(most, ends.filter(([t, x, y]) => t >= t0 && t < t0 + 120 && Math.hypot(x - x0, y - y0) < 6).length);
    return [most, ends.length];
}

test('no place flashes more than three times a second: not a pole under a large brush, nor at the edge, nor with quick taps', () => each((world, at) => {
    const pole = world(300, 160), waits = [];
    box(pole, 150, 60, 3, 100, STEEL);
    const [onPole, all] = busiest(pole, 6, (t, ticks) => strikeDown(pole, 150, 20, 50, waits, t ? ticks : 0));
    assert.ok(onPole <= 3 && all >= 10, `${onPole} on the pole, ${all} in all, ${at}`);
    for (const x of [0, -200]) {
        const edge = world(300, 160), waits = [];
        box(edge, 0, 150, 300, 10, STONE);
        const [most, all] = busiest(edge, 6, (t, ticks) => strikeDown(edge, x, 20, 50, waits, t ? ticks : 0));
        assert.ok(most <= 3 && (x === 0 ? all > 5 : all === 0), `${most} of ${all} at ${x}, ${at}`);
    }
    for (const size of [1, 9]) {
        const taps = world(300, 160);
        box(taps, 0, 150, 300, 10, STONE);
        const [most, all] = busiest(taps, 6, t => { if (t % 16 === 0) strikeDown(taps, 150, 20, size, [], 0); });
        assert.ok(most <= 3 && all >= 6, `${most} of ${all} taps, size ${size}, ${at}`);
    }
}, 2));

test('a tap on or inside of a material shows a strike too', () => each((world, at) => {
    for (const type of [WOOD, STONE, SAND, GLASS, OIL, NANOBOT, STEEL]) for (const top of [0, 60]) {
        const w = world(100, 120);
        box(w, 0, top, 100, 120 - top, type);
        strikeDown(w, 50, 90, 5, [], 0);
        assert.ok(bolts(w).length >= 4, `${bolts(w).length} in ${BY_ID[type].key} from ${top}, ${at}`);
    }
}, 1));

test('no glass hangs in the air where lightning struck falling sand', () => each((world, at) => {
    const w = world(120, 120);
    for (let k = 0; k < 14; k++) {
        for (let t = 0; t < 30; t++) { stamp(w, 60, 20, 12, SAND); step(w, 1); }
        for (const x of [55, 60, 65]) { strikeDown(w, x, 5, 1, [], 0); run(w, 2); }
        run(w, 240);
        for (const group of groups(w, GLASS)) assert.ok(group.some(i => i + w.width >= w.cells.length || w.cells[i + w.width] !== EMPTY && !group.includes(i + w.width)), `${group.length} cells, ${at}`);
        w.clear();
        w.struck.length = 0;
    }
}, 2));

test('the beam keeps out of walls beside a narrow gap', () => each((world, at) => {
    for (const force of [0.62, 0.66, 0.7, 0.8, 0.92]) {
        const w = world(500, 100);
        box(w, 200, 0, 100, 46, STEEL);
        box(w, 200, 55, 100, 45, STEEL);
        insulate(w);
        for (let t = 0; t < 60; t++) {
            w.flying.clear();
            shoot(w, 10, 50.5, 1, 0, force, ELECTRIC);
            for (const [x0, y0, x1, y1, look] of bolts(w)) if (look !== ARC) for (let s = 0, all = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))); s < all; s++) { // the cells that are drawn
                const i = Math.floor(y0 + (y1 - y0) * s / all) * 500 + Math.floor(x0 + (x1 - x0) * s / all);
                assert.notEqual(w.cells[i], STEEL, `${[x0, y0, x1, y1].map(Math.round)} at ${force}, ${at}`);
            }
            w.steps++;
        }
    }
}, 1));

test('the picture of the beam gets straight up to full force, and not before', () => each((world, at) => {
    const [most, full] = [0.9, 1].map(force => strays(shot(world, force), 100));
    assert.ok(most > 0.3 && full === 0, `${most} and ${full}, ${at}`);
}, 1));

test('the air never fills up with lightning on a wide screen', () => {
    for (const force of [0.6, 0.72, 0.8, 0.85, 0.92, 1]) {
        const w = make(1720, 650);
        let most = 0;
        for (let t = 0; t < 400; t++) { shoot(w, 100, 300, 0.97, 0.24, force, ELECTRIC); most = Math.max(most, w.flying.n); step(w, 1); }
        assert.ok(most < 4500, `${most} at ${force}`);
    }
});

// --- Taps with a large brush, and the blast where a strike lands ---

// Everything of one material, also what flies.
const everywhere = (w, type) => { let n = w.count(type); for (let p = 0; p < w.flying.n * SLOT; p += SLOT) if (w.flying.data[p + KIND] === type) n++; return n; };

test('one tap brings a strike from every part of the brush, one shortly after the other', () => each((world, at) => {
    for (const size of [5, 10, 25, 50]) {
        const w = world(300, 120), waits = [], done = [], when = [], ticks = w.coarse ? 2 : 1;
        box(w, 0, 110, 300, 10, STONE);
        strikeDown(w, 150, 20, size, waits, 0, done);
        const seen = new Set(w.struck);
        when.push(0);
        for (let t = ticks; t <= 90; t += ticks) {
            step(w, ticks);
            strikeDown(w, 150, 20, size, waits, ticks, done, true);
            for (const one of w.struck) if (!seen.has(one)) { seen.add(one); when.push(t); }
        }
        assert.equal(when.length, strikesOf(size), `size ${size}, ${at}`);
        if (size === 50) assert.ok(new Set(when).size >= 5 && when[3] < 50, `${when}, ${at}`);
    }
}, 4));

test('a strike throws powder up and away, leaves a small crater, and nothing is made or lost', () => each((world, at) => {
    for (const type of [SAND, GRAVEL, ASH, WET_SAND]) {
        const w = world(120, 100);
        box(w, 0, 60, 120, 40, type);
        strikeDown(w, 60, 20, 1, [], 0);
        const x = Math.floor(w.struck[0][1]);
        let up = 0, highest = 100;
        for (let p = 0; p < w.flying.n * SLOT; p += SLOT) if (w.flying.data[p + KIND] === type) up++;
        assert.ok(up >= 8 && up <= 60, `${up} fly, ${BY_ID[type].key}, ${at}`);
        for (let t = 0; t < 40; t++) { step(w, 1); for (let p = 0; p < w.flying.n * SLOT; p += SLOT) if (w.flying.data[p + KIND] === type) highest = Math.min(highest, w.flying.data[p + Y]); }
        assert.ok(highest < 56 && highest > 5, `up to row ${highest}, ${BY_ID[type].key} at ${x}, ${at}`);
        assert.equal(everywhere(w, type) + w.count(GLASS), 120 * 40, `${BY_ID[type].key}, ${at}`);
    }
}, 2));

test('a strike breaks through a thin roof of wood and goes on, and bores into a thick beam and sets it on fire', () => each((world, at) => {
    const roof = world(120, 100);
    box(roof, 0, 40, 120, 3, WOOD);
    box(roof, 0, 90, 120, 10, STONE);
    strikeDown(roof, 60, 10, 1, [], 0);
    assert.ok(roof.struck[0][2] > 85, `${roof.struck[0]}, ${at}`);
    const lost = 360 - roof.count(WOOD);
    assert.ok(lost >= 4 && lost <= 40, `${lost}, ${at}`);
    const beam = world(120, 100);
    box(beam, 0, 40, 120, 60, WOOD);
    strikeDown(beam, 60, 10, 1, [], 0);
    const deep = beam.struck[0][2] - 40, gone = 7200 - beam.count(WOOD);
    assert.ok(deep >= 2 && deep < 14 && gone >= 5 && gone <= 40, `${deep} deep, ${gone} gone, ${at}`);
    run(beam, 10);
    assert.ok(burning(beam) > 3, `${burning(beam)}, ${at}`);
}, 3));

test('a strike does not break stone, steel or glass', () => each((world, at) => {
    for (const type of [STONE, STEEL, GLASS]) {
        const w = world(80, 60);
        box(w, 0, 40, 80, 20, type);
        strikeDown(w, 40, 10, 1, [], 0);
        assert.equal(w.count(type), 1600, `${BY_ID[type].key}, ${at}`);
    }
}, 2));

// --- The same blasts where the jet's lightning lands ---

const flashes = w => bolts(w).filter(p => p[4] === BURSTS && long(p) < 2);
// The jet held at a wall or a floor. see gets the flashes that started in each tick.
function blasting(w, x, y, dx, dy, force, ticks, see) {
    const d = Math.hypot(dx, dy);
    for (let t = 0; t < ticks; t++) {
        const before = new Set(w.struck);
        shoot(w, x, y, dx / d, dy / d, force, ELECTRIC);
        see?.(w.struck.filter(one => !before.has(one)), t);
        step(w, 1);
    }
}

test('the stronger the lightning, the more a crater throws', () => each((world, at) => {
    const [soft, half, strong] = [0.25, 0.6, 1].map(scale => {
        const w = world(60, 60);
        box(w, 0, 30, 60, 30, SAND);
        crater(w, 30, 30, 0, 1, scale);
        return w.flying.n;
    });
    assert.ok(soft > 0 && half > 2 * soft && strong > 1.5 * half, `${[soft, half, strong]}, ${at}`);
}, 2));

test('the jet throws powder too, more with each blast the more force it has, and back to where it came from', () => each((world, at) => {
    const thrown = force => {
        const w = world(200, 120);
        box(w, 0, 60, 200, 60, SAND);
        let all = 0, blasts = 0;
        for (let t = 0; t < 120; t++) {
            const before = w.struck.length === 0 ? undefined : w.struck.at(-1);
            shoot(w, 60, 20, 0.6, 0.8, force, ELECTRIC);
            for (let p = 0; p < w.flying.n * SLOT; p += SLOT) if (w.flying.data[p + KIND] === SAND && w.flying.data[p + PATH] === 0) all++;
            blasts += w.struck.length - 1 - w.struck.lastIndexOf(before);
            step(w, 1);
        }
        assert.ok(everywhere(w, SAND) + w.count(GLASS) <= 12000, at);
        return all / blasts;
    };
    const [soft, half, strong] = [0.25, 0.5, 0.7].map(thrown);
    assert.ok(soft > 2 && half > soft && strong > soft, `${[soft, half, strong]}, ${at}`);
    const wall = world(200, 120);
    box(wall, 120, 0, 80, 120, SAND);
    let back = 0, on = 0;
    for (let t = 0; t < 60; t++) {
        shoot(wall, 20, 60, 1, 0, 0.7, ELECTRIC);
        for (let p = 0; p < wall.flying.n * SLOT; p += SLOT) if (wall.flying.data[p + KIND] === SAND && wall.flying.data[p + PATH] === 0) wall.flying.data[p + VX] < 0 ? back++ : on++;
        step(wall, 1);
    }
    assert.ok(back > 3 * on, `${back} back, ${on} on, ${at}`);
}, 2));

test('a strong jet breaks through thin wood, and a gentle one only singes it', () => each((world, at) => {
    const gone = force => {
        const w = world(200, 120);
        box(w, 100, 0, 3, 120, WOOD);
        blasting(w, 20, 60, 1, 0, force, 24);
        return 360 - w.count(WOOD);
    };
    const [soft, strong] = [0.15, 0.7].map(gone);
    assert.ok(strong > 15 && strong > 3 * soft, `${soft}, ${strong}, ${at}`);
}, 2));

test('the jet blasts no place more than three times a second either, bolts or laser', () => each((world, at) => {
    for (const force of [0.3, 0.6, 0.8, 1]) for (const type of [STONE, SAND]) {
        const w = world(200, 120), all = [];
        box(w, 120, 0, 80, 120, type);
        blasting(w, 20, 60, 1, 0, force, 360, (now, t) => { for (const one of now) all.push([t, one[1], one[2]]); });
        assert.ok(all.length >= 3, `${all.length} at ${force}, ${at}`);
        for (const [t0, x0, y0] of all) assert.ok(all.filter(([t, x, y]) => t >= t0 && t < t0 + 120 && Math.hypot(x - x0, y - y0) < 6).length <= 3, `${force}, ${at}`);
    }
}, 1));

test('the full laser blasts where it lands, and its side branches do not', () => each((world, at) => {
    const w = world(300, 100);
    box(w, 250, 0, 50, 100, STONE);
    box(w, 30, 20, 200, 3, WOOD);
    insulate(w);
    let many = 0;
    blasting(w, 10, 50, 1, 0, 1, 120, now => { many += now.length; for (const one of now) assert.ok(one[1] > 240, `${one}, ${at}`); });
    assert.ok(many > 0 && w.count(WOOD) === 600, `${many}, ${at}`);
}, 1));
