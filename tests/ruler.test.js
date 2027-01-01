// The rulers: which value is where, and what the bubble beside them shows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPE, BY_KEY, MATERIALS } from '../src/elements.js';
import { SETTINGS, CELL_SIZE } from '../src/tool-state.js';
import { stillColor } from '../src/render/colors.js';
import { spreadFor } from '../src/sim/jet.js';
import { strikesOf } from '../src/sim/electric.js';
import { stamp } from '../src/input/tools.js';
import { positionOf, valueAt, pictureOf } from '../src/ui/ruler-shapes.js';
import { make } from './helpers.js';

const ALL = { ...SETTINGS, grid: CELL_SIZE };
const cellsOf = ({ width, height, covers }) => {
    const out = [];
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (covers(x, y)) out.push(`${x},${y}`);
    return out;
};

test('every value has a place on its ruler, and comes back from there', () => {
    for (const [name, setting] of Object.entries(ALL)) {
        for (let v = setting.min; v <= setting.max; v += setting.step) assert.equal(valueAt(setting, positionOf(setting, v)), v, `${name} ${v}`);
        assert.equal(valueAt(setting, -1), setting.min);
        assert.equal(valueAt(setting, 2), setting.max);
    }
});

test('small brushes get more room than large ones', () => {
    const { brush } = SETTINGS, room = v => positionOf(brush, v + 1) - positionOf(brush, v);
    assert.ok(room(1) > 2 * room(45));
});

test('the cell size has a mark for every value, and long ones for whole numbers', () => {
    const { min, max, step, marks, isLong } = CELL_SIZE;
    assert.equal(marks, (max - min) / step);
    for (let i = 0; i <= marks; i++) assert.equal(isLong(i), Number.isInteger(valueAt(CELL_SIZE, i / marks) / 4));
});

test('the bubble shows exactly what one press of the brush draws', () => {
    for (let size = 1; size <= 50; size++) {
        const w = make(60, 60), drawn = [];
        stamp(w, 30, 30, size, TYPE.STONE);
        const low = 30 - ((size - 1) >> 1);
        w.cells.forEach((t, i) => { if (t) drawn.push(`${i % 60 - low},${Math.floor(i / 60) - low}`); });
        assert.deepEqual(cellsOf(pictureOf('brush', size, 4, BY_KEY.stone)), drawn, `size ${size}`);
    }
});

test('the hole of the eraser is as large as the eraser, with sand all around', () => {
    for (const cell of [2, 4, 20]) for (let size = 1; size <= 50; size++) {
        const picture = pictureOf('eraser', size, cell, BY_KEY.water), { width, covers } = picture;
        const row = Array.from({ length: width }, (_, x) => covers(x, width >> 1));
        assert.equal(row.filter(sand => !sand).length, size);
        assert.ok(row[0] && row[width - 1]);
        assert.equal(row.indexOf(false), (width - size) / 2);
    }
});

test('the spray gets wider with the spread, and the grid shows one grain', () => {
    const high = setting => new Set(cellsOf(pictureOf('jet', setting, 2, BY_KEY.sand)).map(c => c.split(',')[1])).size;
    assert.ok(high(0) < high(50) && high(50) < high(80) && high(80) < high(100));
    assert.deepEqual(cellsOf(pictureOf('grid', 4, 4, BY_KEY.sand)), ['0,0']);
});

test('the spray has the spread of the material in hand, and a solid one shows sand', () => {
    const high = key => new Set(cellsOf(pictureOf('jet', 50, 2, BY_KEY[key])).map(c => c.split(',')[1])).size;
    const spread = key => spreadFor(BY_KEY[key].shot, 0.5, 0.5);
    assert.ok(spread('smoke') > 1.3 * spread('lava') && high('smoke') > high('lava'));
    assert.equal(pictureOf('jet', 50, 2, BY_KEY.steel).type, TYPE.SAND);
    assert.equal(high('steel'), high('sand'));
});

test('every bubble is in the colors of the material in hand', () => {
    for (const material of MATERIALS) for (const tool of ['brush', 'eraser', 'grid']) assert.equal(pictureOf(tool, 5, 4, material).type, material.id, material.key);
    const colors = key => new Set(Array.from({ length: 50 }, (_, i) => stillColor(BY_KEY[key].id, i / 50)));
    for (const a of MATERIALS) for (const b of MATERIALS) if (a !== b) assert.notDeepEqual(colors(a.key), colors(b.key), `${a.key} ${b.key}`);
    assert.ok(colors('fire').size > 2);
    assert.deepEqual(colors('fire'), colors('fire'), 'it never flickers');
});

test('with lightning in hand, the brush bubble shows as many bolts as strike', () => {
    for (let size = 1; size <= 50; size++) {
        const picture = pictureOf('brush', size, 4, BY_KEY.electricity), { type, width, height, covers } = picture;
        assert.equal(type, TYPE.ELECTRIC);
        assert.ok(width >= size && width <= Math.max(size, 12));
        for (let y = 0; y < height; y++) {
            let bolts = 0;
            for (let x = 0; x < width; x++) if (covers(x, y) && !covers(x - 1, y)) bolts++;
            assert.equal(bolts, strikesOf(size), `size ${size}, row ${y}`);
        }
        // Each one hangs together from top to bottom.
        for (let y = 1; y < height; y++) for (let x = 0; x < width; x++) {
            if (covers(x, y) && !covers(x - 1, y)) { let joined = false; for (let n = x; covers(n, y); n++) joined ||= covers(n, y - 1); assert.ok(joined, `size ${size}, ${x}, ${y}`); }
        }
    }
});
