// How lightning finds its way: toward what conducts, into one laser, and down from the brush.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPE, BY_ID } from '../src/elements.js';
import { shoot } from '../src/sim/jet.js';
import { bolt } from '../src/sim/electric.js';
import { KIND, X, Y, PX, PY, SHADE, SLOT, DUST, POWER } from '../src/sim/flying.js';
import { box, each, between } from './helpers.js';

const { EMPTY, ELECTRIC, STEEL, WATER, STONE, GLASS, WET_SAND, MOLTEN_METAL } = TYPE;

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
