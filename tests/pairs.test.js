// Everything against everything.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPE, MATERIALS, BY_ID, HOLDS, POROUS, OILY, IN_WATER, IN_OIL } from '../src/elements.js';
import { make, run } from './helpers.js';

const { EMPTY, WATER, WOOD, ACID, OIL, WOOD_OILED, NANOBOT, GRAVEL, WET_SAND, SLUDGE } = TYPE;

test('every pair, in every layout, keeps valid cells', () => {
    for (const a of MATERIALS) for (const b of MATERIALS) if (a.id <= b.id) for (const coarse of [false, true]) {
        const w = make(48, 40, a.id * 32 + b.id + 1);
        w.coarse = coarse;
        for (let y = 12; y < 36; y++) for (let x = 6; x < 42; x++) {
            const t = y < 20 ? a.id : y < 28 ? ((x >> 1) & 1 ? a.id : b.id) : b.id;
            w.set(y * 48 + x, x, y, t);
        }
        for (let t = 0; t < 12; t++) {
            run(w, 20);
            for (let i = 0; i < w.size; i++) {
                const e = BY_ID[w.cells[i]], l = w.life[i], where = `${a.key} + ${b.key}: ${e?.key} with life ${l}`;
                assert.ok(e, where);
                if (e.id === ACID) assert.ok(l >= 1 && l <= 8, where);
                else if (e.id === WOOD_OILED) assert.ok((l >= -OILY - 96 && l <= -OILY - 48) || (l > 0 && l <= 200), where);
                else if (e.id === WOOD) assert.ok((l >= -72 && l <= 200) || (l > -OILY - 52 && l < -OILY), where);
                else if (e.id === WET_SAND) assert.ok(l >= -84 && l <= -42, where);
                else if (e.id === SLUDGE) assert.ok(l >= -144 && l <= -72, where);
                else if (POROUS[e.id]) {
                    assert.ok(l <= 0 && l >= -OILY ? -l <= HOLDS[e.id | IN_WATER] : Math.abs(l) > OILY && Math.abs(l) - OILY <= HOLDS[e.id | IN_OIL], where);
                    assert.ok(l < -OILY || l > -HOLDS[e.id | IN_WATER] / 2 - 4 || e.id === GRAVEL, where);
                }
                else if (e.id === OIL) assert.ok(l >= -180 && l <= 90, where);
                else if (e.id === NANOBOT) assert.ok(l >= -16 && l <= 90 && l !== 0, where);
                else if (e.id !== EMPTY) assert.ok(l >= 0 && l <= 1800, where);
                if (e.id === WATER) assert.equal(l, 0, where);
            }
        }
    }
});

test('a cell packs and unpacks without losing anything', () => {
    const w = make(8, 8);
    for (const { id } of MATERIALS) for (const life of [-700, -1, 0, 1, 300, 2300]) for (const shade of [0, 29]) for (const vy of [0, 127]) {
        w.cells[0] = id; w.life[0] = life; w.shade[0] = shade; w.vy[0] = vy;
        const packed = w.packCell(0);
        w.unpackCell(9, packed);
        assert.deepEqual([w.cells[9], w.life[9], w.shade[9], w.vy[9]], [id, life, shade, vy]);
        assert.notEqual(packed, 0);
    }
});
