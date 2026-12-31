import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPE, MATERIALS, BY_ID, OILY, DROP } from '../src/elements.js';
import { make, box, hotBox, run, at, temp, particles, awakeCount, meanRow, secondsUntil, flames, wood, hottest } from './helpers.js';
import { stamp } from '../src/input/tools.js';

const { SAND, WATER, STONE, FIRE, WOOD, SMOKE, ACID, OIL, LAVA, ASH, GRAVEL, WET_SAND, SLUDGE, NANOBOT, WOOD_OILED } = TYPE;

for (const type of [WATER, OIL, ACID, SAND, ASH, GRAVEL, LAVA]) {
    test(`${MATERIALS.find(e => e.id === type).label} leaves a peak evenly to both sides (F1)`, () => {
        let left = 0, right = 0;
        for (let trial = 0; trial < 40; trial++) {
            const w = make(80, 50, 1000 + trial * 77);
            box(w, 40, 30, 1, 20, STONE);
            box(w, 40, 5, 1, 20, type);
            run(w, type === ACID ? 32 : 45); // acid eats the post, so stop earlier
            for (let i = 0; i < w.size; i++) if (w.cells[i] === type) { const x = i % 80; if (x < 40) left++; else if (x > 40) right++; }
        }
        const share = left / (left + right);
        assert.ok(share > 0.4 && share < 0.6, `left share ${share}`);
    });
}

test('water cools lava it touches, not lava across a gap (F2)', () => {
    const cooled = gap => {
        const w = make();
        box(w, 0, 50, 100, 10, STONE);
        box(w, 40, 49, 20, 1, STONE);
        for (let y = 40; y < 50; y++) { box(w, 39, y, 1, 1, STONE); box(w, 60, y, 1, 1, STONE); }
        box(w, 45, 48, 1, 1, LAVA);
        box(w, 45 + gap, 41, 1, 8, WATER);
        for (let y = 40; y < 49; y++) { box(w, 44, y, 1, 1, STONE); if (gap > 1) box(w, 46, y, 1, 1, STONE); box(w, 46 + gap, y, 1, 1, STONE); }
        run(w, 20);
        return 1250 - temp(w, 45, 48);
    };
    assert.ok(cooled(1) > cooled(3) + 40, `touching lost ${cooled(1)}, behind a wall ${cooled(3)}`);
});

test('water puts lava out completely', () => {
    const w = make();
    box(w, 20, 55, 60, 5, LAVA);
    box(w, 20, 20, 60, 25, WATER);
    const out = secondsUntil(w, 40, w => w.count(LAVA) === 0);
    assert.ok(out < 40, `${w.count(LAVA)} lava left`);
});

test('water cools hot stone', () => {
    const w = make(100, 80);
    box(w, 29, 0, 1, 80, STONE); box(w, 70, 0, 1, 80, STONE);
    hotBox(w, 30, 76, 40, 4, STONE, 800);
    box(w, 30, 46, 40, 30, WATER);
    const cool = secondsUntil(w, 40, w => hottest(w, STONE) < 100);
    assert.ok(cool < 40, `hottest ${hottest(w, STONE)}`);
});

test('lava heats stone, then the heat fades away', () => {
    const w = make();
    box(w, 0, 50, 100, 10, STONE);
    box(w, 40, 40, 20, 10, LAVA);
    run(w, 150);
    let hot = 0;
    for (let x = 40; x < 60; x++) hot = Math.max(hot, temp(w, x, 51));
    assert.ok(hot > 100, `hottest ${hot}`);
    const rest = secondsUntil(w, 240, w => awakeCount(w) === 0);
    assert.ok(rest < 240, `${awakeCount(w)} chunks awake or warm`);
    assert.equal(w.count(LAVA), 0);
    assert.ok(w.temp.every(t => t === 20));
});

test('water comes to rest, level, and costs nothing (F7, P4)', () => {
    const w = make(200, 100);
    box(w, 90, 10, 20, 80, WATER);
    run(w, 1500);
    assert.equal(w.count(WATER), 1600);
    assert.equal(awakeCount(w), 0, 'still awake');
    const depths = Array.from({ length: 200 }, (_, x) => { let d = 0; for (let y = 0; y < 100; y++) if (at(w, x, y) === WATER) d++; return d; });
    assert.ok(Math.max(...depths) - Math.min(...depths) <= 1, `depth ${Math.min(...depths)} to ${Math.max(...depths)}`);
});

test('settled sand sleeps', () => {
    const w = make(200, 100);
    box(w, 90, 10, 20, 80, SAND);
    run(w, 400);
    assert.equal(awakeCount(w), 0);
});

test('a sleeping pile wakes when its support is removed', () => {
    const w = make();
    box(w, 20, 40, 40, 1, STONE);
    box(w, 20, 30, 40, 10, SAND);
    run(w, 300);
    box(w, 0, 40, 100, 1, TYPE.EMPTY);
    run(w, 200);
    assert.equal(w.count(SAND), 400);
    for (let y = 0; y < 40; y++) for (let x = 0; x < 100; x++) assert.notEqual(at(w, x, y), SAND);
});

test('ash floats up through water, oil too, and sand sinks (F6)', () => {
    for (const type of [ASH, OIL]) {
        const w = make();
        box(w, 0, 50, 100, 10, type);
        box(w, 0, 20, 100, 10, WATER);
        run(w, 1000);
        assert.ok(meanRow(w, type) < meanRow(w, WATER), `${type}`);
    }
    const w = make();
    box(w, 0, 50, 100, 10, WATER);
    box(w, 0, 20, 100, 5, GRAVEL);
    run(w, 300);
    assert.ok(meanRow(w, GRAVEL) > meanRow(w, WATER));
});

test('smoke is not destroyed by displaced water (F8)', () => {
    let lost = 0;
    for (let trial = 0; trial < 20; trial++) {
        const w = make(60, 40, trial + 1);
        box(w, 0, 30, 60, 10, WATER);
        box(w, 10, 28, 40, 1, SMOKE, 500);
        box(w, 10, 22, 40, 4, GRAVEL);
        run(w, 20);
        lost += 40 - w.count(SMOKE);
    }
    assert.equal(lost, 0);
});

test('nothing is lost or created while inert particles move', () => {
    const w = make();
    box(w, 10, 5, 30, 15, SAND);
    box(w, 30, 20, 30, 15, GRAVEL);
    box(w, 50, 5, 30, 15, ASH);
    const before = particles(w);
    run(w, 500);
    assert.equal(particles(w), before);
});

test('fire burns a whole block of wood', () => {
    for (const type of [WOOD, WOOD_OILED]) {
        for (let seed = 1; seed < 6; seed++) {
            const w = make(100, 60, seed * 31);
            box(w, 30, 30, 30, 20, type);
            for (let t = 0; t < 60; t++) { flames(w, 30, 60, 29); run(w, 1); }
            run(w, 6000);
            assert.equal(wood(w), 0, `type ${type} seed ${seed}`);
        }
    }
});

test('oil soaks into wood, then stops', () => {
    const held = w => w.life.reduce((n, l) => n + (l < -OILY ? -l - OILY : 0), 0);
    const w = make();
    box(w, 20, 50, 60, 1, STONE);
    box(w, 40, 48, 4, 2, WOOD);
    box(w, 20, 30, 1, 20, STONE);
    box(w, 79, 30, 1, 20, STONE);
    box(w, 30, 40, 30, 3, OIL);
    run(w, 3000);
    assert.equal(w.count(WOOD), 0);
    assert.ok(held(w) > 8 * 80, `${held(w)} units`);
    assert.ok(Math.abs(w.count(OIL) + held(w) / DROP - 90) <= 1, `${w.count(OIL)} particles and ${held(w)} units`);
    assert.equal(awakeCount(w), 0);
});

test('water puts out fire and gets warmer, and acid dissolves a bit more stone than its own amount', () => {
    const w = make();
    box(w, 40, 40, 10, 3, FIRE);
    box(w, 40, 30, 10, 6, WATER);
    run(w, 60);
    assert.equal(w.count(FIRE), 0);
    assert.ok(hottest(w, WATER) > 21, `${hottest(w, WATER)}`);
    const a = make();
    box(a, 0, 50, 100, 10, STONE);
    box(a, 40, 40, 10, 5, ACID);
    run(a, 1500);
    assert.equal(a.count(ACID), 0);
    assert.ok(a.count(STONE) > 920 && a.count(STONE) < 950, `${a.count(STONE)} stone left`);
});

test('a nano bot with nothing to eat explodes and is gone', () => {
    const w = make();
    box(w, 50, 30, 1, 1, NANOBOT);
    run(w, 100);
    assert.equal(w.count(NANOBOT), 0);
});

test('every pair of elements runs with valid cells', () => {
    for (const a of MATERIALS) for (const b of MATERIALS) {
        const w = make(48, 40, a.id * 20 + b.id + 1);
        box(w, 8, 24, 32, 12, a.id);
        box(w, 8, 6, 32, 12, b.id);
        run(w, 150);
        for (let i = 0; i < w.size; i++) {
            assert.ok(BY_ID[w.cells[i]]);
            if (w.cells[i] === 0) continue;
            assert.ok(w.life[i] >= -OILY - 144 && w.life[i] <= OILY + 144, `${a.key} + ${b.key}: life ${w.life[i]}`);
        }
    }
});

test('water levels out across a very wide screen', () => {
    const w = make(860, 100);
    box(w, 0, 10, 40, 86, WATER);
    run(w, 6000);
    const depths = Array.from({ length: 860 }, (_, x) => { let d = 0; for (let y = 0; y < 100; y++) if (at(w, x, y) === WATER) d++; return d; });
    assert.ok(Math.max(...depths) - Math.min(...depths) <= 1, `depth ${Math.min(...depths)} to ${Math.max(...depths)}`);
    assert.equal(awakeCount(w), 0);
});

// --- Gravity and flow ---

const meanDepth = (w, type) => {
    let sum = 0, n = 0;
    for (let i = 0; i < w.size; i++) if (w.cells[i] === type) { sum += (i / w.width) | 0; n++; }
    return sum / n;
};

test('particles fall like real objects, with fine and coarse steps alike', () => {
    for (const coarse of [false, true]) for (const type of [SAND, WATER]) {
        const w = make(400, 300);
        w.coarse = coarse;
        for (let x = 0; x < 400; x += 4) box(w, x, 0, 1, 1, type);
        for (const [steps, seconds] of [[15, 0.25], [15, 0.5], [15, 0.75]]) {
            run(w, steps);
            const ideal = 0.5 * 900 * seconds * seconds;
            const depth = meanDepth(w, type);
            assert.ok(Math.abs(depth - ideal) < ideal * 0.05 + 2, `coarse ${coarse}: ${depth} after ${seconds} s, expected ${ideal}`);
        }
    }
});

test('things sink in liquids equally fast with fine and coarse steps', () => {
    for (const [type, liquid] of [[SAND, WATER], [GRAVEL, OIL], [WET_SAND, WATER], [WATER, OIL], [LAVA, OIL], [SLUDGE, WATER]]) {
        const [fine, coarse] = [false, true].map(coarse => {
            const w = Object.assign(make(400, 90), { coarse });
            box(w, 0, 20, 400, 70, liquid);
            for (let x = 0; x < 400; x += 4) box(w, x, 20, 1, 1, type);
            run(w, 24);
            let n = 0, sum = 0;
            w.cells.forEach((t, i) => { if (t === type || (type === SAND && t === WET_SAND)) { n++; sum += Math.floor(i / 400) - 20; } });
            return sum / n;
        });
        assert.ok(Math.abs(coarse - fine) < fine * 0.1, `${BY_ID[type].label} in ${BY_ID[liquid].label}: ${fine} cells deep, ${coarse} with coarse steps`);
    }
});

test('a poured stream stays together in the air and does not stack into a tower', () => {
    for (const coarse of [false, true]) for (const type of [SAND, WATER]) {
        const w = make(300, 170);
        w.coarse = coarse;
        for (let i = 0; i < 60; i++) { stamp(w, 150, 22, 12, type); run(w, 1); }
        for (let y = 0; y < 80; y++) for (let x = 0; x < 300; x++) {
            if (Math.abs(x - 150) > 8) assert.notEqual(at(w, x, y), type, `stray at ${x},${y}`);
        }
        run(w, 90);
        for (let y = 0; y < 90; y++) for (let x = 0; x < 300; x++) assert.notEqual(at(w, x, y), type, `tower at ${x},${y}`);
    }
});

test('water shoots off a ledge in an arc instead of dropping at its edge', () => {
    const w = make(300, 170);
    box(w, 120, 80, 60, 2, STONE);
    let farthest = 0;
    for (let i = 0; i < 90; i++) {
        stamp(w, 150, 22, 12, WATER);
        run(w, 1);
        for (let y = 90; y < 120; y++) for (let x = 181; x < 300; x++) if (at(w, x, y) === WATER) farthest = Math.max(farthest, x - 180);
    }
    assert.ok(farthest > 15, `only ${farthest} cells past the edge`);
});

test('a flame lives about a second and stays short, with fine and coarse steps alike', () => {
    for (const coarse of [false, true]) {
        const w = make(200, 300);
        w.coarse = coarse;
        let tallest = 0;
        for (let i = 0; i < 180; i++) {
            stamp(w, 100, 280, 5, FIRE);
            run(w, 1);
            for (let k = 0; k < w.size; k++) if (w.cells[k] === FIRE) { tallest = Math.max(tallest, 280 - ((k / 200) | 0)); break; }
        }
        assert.ok(tallest > 40 && tallest < 90, `coarse ${coarse}: ${tallest} cells tall`);
        run(w, 90);
        assert.equal(w.count(FIRE), 0, 'still burning after 1.5 s');
    }
});

test('steam fades away in open air, but drips from a cool roof', () => {
    for (const roof of [false, true]) for (const coarse of [false, true]) {
        const w = make(200, 160);
        w.coarse = coarse;
        if (roof) { box(w, 60, 60, 80, 5, STONE); box(w, 60, 65, 1, 95, STONE); box(w, 139, 65, 1, 95, STONE); }
        for (let i = 0; i < 60; i++) { stamp(w, 100, 140, 8, TYPE.STEAM); run(w, 1); }
        let water = 0;
        for (let i = 0; i < 360; i++) { run(w, 1); water = Math.max(water, w.count(WATER)); }
        assert.equal(w.count(TYPE.STEAM), 0, 'steam left');
        if (roof) assert.ok(water > 20, `only ${water} droplets under a roof`);
        else assert.equal(water, 0, 'rain in open air');
    }
});
