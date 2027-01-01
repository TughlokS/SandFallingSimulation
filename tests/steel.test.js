// Steel: a solid that carries heat far, and Molten Metal, what it melts into.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPE, BY_ID, CAP, STATE, STATE_OF } from '../src/elements.js';
import { canShoot, shoot, describe } from '../src/sim/jet.js';
import { step } from '../src/sim/step.js';
import { explode } from '../src/sim/blast.js';
import { thermometer } from '../src/input/tools.js';
import { ToolState } from '../src/tool-state.js';
import { X, KIND, SLOT, DUST } from '../src/sim/flying.js';
import { make, box, hotBox, run, each, between, awakeCount, meanRow, secondsUntil, flames, hottest, insulate, temp } from './helpers.js';

const { EMPTY, SAND, WATER, STONE, FIRE, OIL, LAVA, NANOBOT, GRAVEL, STEEL, MOLTEN_METAL, NITROGEN, ACID, ICE, GLASS, STEAM, SMOKE } = TYPE;

const inAir = (w, type) => {
    let n = 0;
    for (let p = 0; p < w.flying.n * SLOT; p += SLOT) if (w.flying.data[p + KIND] === type) n++;
    return n;
};
// Hold the jet for a while, in steps of one or two ticks.
function jet(w, seconds, type, force, { x = 20, y = 50, dx = 1, dy = 0 } = {}) {
    for (let t = 0; t < seconds * 120; t++) {
        shoot(w, x, y, dx, dy, force, type);
        if (!w.coarse || t % 2) step(w, w.coarse ? 2 : 1);
    }
}

test('steel is a solid that no jet shoots, and molten metal is shot', () => {
    assert.equal(canShoot(STEEL), false);
    assert.equal(canShoot(MOLTEN_METAL), true);
    const tools = new ToolState();
    tools.setTool('jet');
    assert.deepEqual(['steel', 'molten-metal'].map(key => { tools.element = key; return tools.tool; }), ['brush', 'jet']);
});

test('nothing ever throws steel into the air, only its dust', () => each((world, at) => {
    const w = world(120, 60);
    box(w, 60, 0, 12, 60, STEEL);
    for (const type of [MOLTEN_METAL, GRAVEL, FIRE, NITROGEN, WATER]) for (let t = 0; t < 30; t++) {
        jet(w, 1 / 60, type, 1, { y: 30 });
        assert.equal(inAir(w, STEEL), 0, `${BY_ID[type].key}, ${at}`);
    }
    explode(w, 62, 30, 9);
    assert.equal(inAir(w, STEEL), 0, at);
}, 2));

test('heat runs far along a bar of steel, and hardly at all along one of stone', () => each((world, at) => {
    const bar = type => {
        const w = world(120, 40);
        box(w, 10, 20, 100, 4, type);
        for (let t = 0; t < 600; t++) {
            for (let y = 20; y < 24; y++) for (let x = 10; x < 14; x++) { w.temp[y * 120 + x] = type === STONE ? 800 : 1100; w.markWarm(x, y); }
            run(w, 1);
        }
        return temp(w, 50, 21);
    };
    assert.ok(bar(STEEL) > 200, `${bar(STEEL)}, ${at}`);
    assert.ok(bar(STONE) < 25, `${bar(STONE)}, ${at}`);
}, 1));

test('heat in steel spreads evenly to all sides, never jumps a gap, and none is lost or made', () => each((world, at) => {
    const w = world(160, 100);
    insulate(w);
    box(w, 10, 10, 81, 80, STEEL);
    box(w, 93, 10, 50, 80, STEEL); // behind a gap of two cells
    hotBox(w, 45, 45, 11, 11, STEEL, 1200);
    const heat = () => w.cells.reduce((sum, t, i) => sum + CAP[t] * (w.temp[i] - 20), 0);
    const before = heat();
    run(w, 300);
    assert.ok(Math.abs(heat() - before) < before * 0.001, `${heat()} of ${before}, ${at}`);
    const middle = temp(w, 50, 50), sides = [temp(w, 30, 50), temp(w, 70, 50), temp(w, 50, 30), temp(w, 50, 70)];
    assert.ok(middle > Math.max(...sides) && Math.min(...sides) > 25, `${middle} and ${sides}, ${at}`);
    assert.ok(Math.max(...sides) - Math.min(...sides) < (Math.max(...sides) - 20) * 0.1, `${sides}, ${at}`);
    assert.equal(temp(w, 100, 50), 20, at);
}, 1));

test('a strong fire jet melts steel, the melt sets again, and the fire brush does not melt it', () => each((world, at) => {
    const w = world(120, 60);
    box(w, 60, 0, 8, 60, STEEL);
    let melted = 0;
    for (let t = 0; t < 12; t++) { jet(w, 0.25, FIRE, 0.8, { x: 10, y: 30 }); melted = Math.max(melted, w.count(MOLTEN_METAL)); }
    assert.ok(melted > 4, `${melted}, ${at}`);
    const metal = w.count(STEEL) + w.count(MOLTEN_METAL);
    between(secondsUntil(w, 120, w => w.count(MOLTEN_METAL) === 0), 1, 119, at);
    assert.ok(w.count(STEEL) >= metal - 2, `${w.count(STEEL)} of ${metal}, ${at}`);
    const v = world(120, 60);
    box(v, 50, 30, 40, 10, STEEL);
    for (let t = 0; t < 900; t++) { v.torch = { x: 70, y: 29, size: 20 }; flames(v, 60, 80, 29); run(v, 1); }
    assert.equal(v.count(STEEL), 400, at);
    between(hottest(v, STEEL), 60, 1100, at);
}, 1));

test('sand and water never get through a wall of steel at 70 percent', () => each((world, at) => {
    for (const type of [SAND, WATER]) {
        const w = world(200, 100);
        box(w, 80, 0, 10, 100, STEEL);
        for (let t = 0; t < 60; t++) {
            jet(w, 0.2, type, 0.7);
            for (let p = 0; p < w.flying.n * SLOT; p += SLOT) {
                const kind = w.flying.data[p + KIND];
                assert.ok(kind >= DUST || w.flying.data[p + X] < 90, `${BY_ID[type].key} after ${t / 5} s, ${at}`);
            }
            w.cells.fill(EMPTY, 95 * 200); // or it would pile up over the wall
            box(w, 80, 95, 10, 5, STEEL);
        }
        assert.ok(w.count(STEEL) > 850, `${w.count(STEEL)}, ${at}`);
    }
}, 1));

test('steel leaves only dust, never gravel or sand', () => {
    const w = make(120, 60);
    box(w, 60, 0, 12, 60, STEEL);
    jet(w, 3, WATER, 1, { y: 30 });
    assert.ok(w.count(STEEL) < 720, `${w.count(STEEL)}`);
    assert.equal(w.count(GRAVEL) + w.count(SAND), 0);
});

test('drops of molten metal end as steel on the floor, through air, water and oil', () => each((world, at) => {
    for (const around of [EMPTY, WATER, OIL]) {
        const w = world(80, 120), where = `${BY_ID[around].key}, ${at}`;
        if (around !== EMPTY) box(w, 0, 60, 80, 60, around);
        box(w, 36, 10, 8, 8, MOLTEN_METAL);
        run(w, 60);
        between(secondsUntil(w, 120, w => w.count(STEEL) === 64), 0, 119, where);
        run(w, 60);
        assert.equal(w.count(STEEL), 64, where);
        const held = new Set(), queue = []; // everything that hangs on the floor, over its corners too
        w.cells.forEach((t, i) => { if (t === STEEL && i >= 119 * 80) { held.add(i); queue.push(i); } });
        for (const i of queue) for (const d of [-81, -80, -79, -1, 1, 79, 80, 81]) {
            if (w.cells[i + d] === STEEL && !held.has(i + d)) { held.add(i + d); queue.push(i + d); }
        }
        assert.equal(held.size, 64, where);
    }
}, 2));

test('molten metal sinks through lava and sets under it, and lava on top of it does not mind', () => each((world, at) => {
    for (const [above, below] of [[MOLTEN_METAL, LAVA], [LAVA, MOLTEN_METAL]]) {
        const w = world(40, 40), where = `${BY_ID[above].key} on ${BY_ID[below].key}, ${at}`;
        box(w, 6, 20, 28, 8, above);
        box(w, 6, 28, 28, 8, below);
        between(secondsUntil(w, 400, w => awakeCount(w) === 0 && w.flying.n === 0), 1, 399, where);
        assert.equal(w.count(LAVA) + w.count(MOLTEN_METAL), 0, where);
        assert.ok(w.count(STEEL) > 215 && meanRow(w, STEEL) > meanRow(w, STONE) + 3, `${w.count(STEEL)} at ${meanRow(w, STEEL)}, ${where}`);
    }
}, 1));

test('very cold steel is brittle', () => {
    const lost = degrees => {
        let n = 0;
        for (let seed = 1; seed <= 6; seed++) {
            const w = make(120, 60, seed * 91);
            hotBox(w, 60, 0, 10, 60, STEEL, degrees);
            jet(w, 1, GRAVEL, 0.8, { y: 30 });
            n += 600 - w.count(STEEL);
        }
        return n;
    };
    const warm = lost(20), cold = lost(-150);
    assert.ok(cold > warm * 1.8 + 5, `${cold} and ${warm}`);
});

test('an explosion heats steel and leaves it whole', () => each((world, at) => {
    const w = world(60, 60);
    box(w, 20, 30, 20, 20, STEEL);
    for (let k = 0; k < 5; k++) explode(w, 30, 30, 9);
    assert.equal(w.count(STEEL), 400, at);
    assert.ok(hottest(w, STEEL) > 200, `${hottest(w, STEEL)}, ${at}`);
}));

test('acid and nano bots eat steel, slower than stone', () => each((world, at) => {
    const left = (type, eater, seconds) => {
        const w = world(60, 60);
        box(w, 0, 40, 60, 20, type);
        box(w, 20, 36, 20, 4, eater);
        run(w, seconds * 60);
        return w.count(type);
    };
    for (const [eater, seconds] of [[ACID, 1], [NANOBOT, 0.5]]) {
        const stone = 1200 - left(STONE, eater, seconds), steel = 1200 - left(STEEL, eater, seconds), where = `${steel} steel and ${stone} stone, ${BY_ID[eater].key}, ${at}`;
        assert.ok(steel > 0 && steel < stone * 0.9, where);
    }
}));

test('molten metal boils water, melts ice, lights oil and leaves stone solid', () => each((world, at) => {
    const pour = under => {
        const w = world(80, 60);
        box(w, 0, 40, 80, 20, under);
        box(w, 30, 28, 20, 8, MOLTEN_METAL);
        return w;
    };
    const water = pour(WATER);
    let steam = 0;
    for (let t = 0; t < 180; t++) { run(water, 1); steam = Math.max(steam, water.count(TYPE.STEAM)); }
    assert.ok(steam > 30, `${steam}, ${at}`);
    const ice = pour(ICE);
    run(ice, 300);
    assert.ok(ice.count(ICE) < 1540, `${ice.count(ICE)}, ${at}`);
    const oil = pour(OIL);
    run(oil, 90);
    assert.ok(oil.count(FIRE) > 5, `${oil.count(FIRE)}, ${at}`);
    const stone = pour(STONE);
    run(stone, 1200);
    assert.equal(stone.count(LAVA), 0, at);
    assert.equal(stone.count(STONE), 1600, at);
}, 1));

test('a deep pool of molten metal melts no stone, gravel or glass, not even for a while', () => each((world, at) => {
    for (const type of [STONE, GRAVEL, GLASS]) {
        const w = world(60, 60);
        box(w, 0, 10, 60, 50, type);
        box(w, 10, 10, 40, 40, MOLTEN_METAL);
        for (let t = 0; t < 40; t++) {
            run(w, 30);
            assert.equal(w.count(LAVA), 0, `${BY_ID[type].key} after ${t / 2} s, ${at}`);
        }
    }
}, 1));

test('the thermometer and the jet say what the metal does', () => {
    const w = make(40, 40);
    hotBox(w, 10, 10, 5, 5, STEEL, 1700);
    hotBox(w, 20, 10, 5, 5, MOLTEN_METAL, 1300);
    assert.deepEqual(thermometer(w, 12, 12), { type: STEEL, celsius: 1450, state: 'melting' });
    assert.deepEqual(thermometer(w, 22, 12), { type: MOLTEN_METAL, celsius: 1450, state: 'hardening' });
    assert.equal(describe(MOLTEN_METAL, 0.2).effect, 'Sets wood on fire');
    assert.equal(describe(MOLTEN_METAL, 0.9).effect, 'Melts stone');
    assert.equal(describe(MOLTEN_METAL, 1).celsius, 1800);
    assert.equal(STATE_OF[STEEL], STATE.STATIC);
});

test('no gas breaks steel, however hard it is shot, unless the steel is brittle', () => each((world, at) => {
    const lost = (gas, degrees) => {
        const w = world(120, 60);
        hotBox(w, 60, 0, 6, 60, STEEL, degrees);
        jet(w, 3, gas, 1, { y: 30 });
        return 360 - w.count(STEEL);
    };
    for (const gas of [STEAM, SMOKE]) assert.equal(lost(gas, 20), 0, `${BY_ID[gas].key}, ${at}`);
    assert.ok(lost(STEAM, -150) > 5, at);
    assert.ok(lost(NITROGEN, 20) > 5, at); // it makes it brittle first
}, 2));
