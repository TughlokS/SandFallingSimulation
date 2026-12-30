import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPE, MATERIALS, BY_ID, STATE, STATE_OF } from '../src/elements.js';
import { step } from '../src/sim/step.js';
import { shoot } from '../src/sim/jet.js';
import { KIND, SLOT, DUST } from '../src/sim/flying.js';
import {
    make, box, hotBox, run, each, particles, awakeCount, meanRow, secondsUntil, flames, isBurning, burning, wood, hottest
} from './helpers.js';

const { EMPTY, SAND, WATER, STONE, FIRE, WOOD, SMOKE, STEAM, ACID, OIL, WOOD_OILED, LAVA, ASH, NANOBOT, GRAVEL, GLASS, WET_SAND, SLUDGE, ICE } = TYPE;
// Counts how often cells turn into a type.
function made(w, type) {
    const seen = { n: 0 }, set = w.set.bind(w);
    w.set = (i, x, y, t, ...rest) => { if (t === type && w.cells[i] !== t) seen.n++; set(i, x, y, t, ...rest); };
    return seen;
}
const flying = (w, type) => { let n = 0; for (let p = 0; p < w.flying.n * SLOT; p += SLOT) if (w.flying.data[p + KIND] === type) n++; return n; };

// --- Fire ---

// Fires usually go out in a second or two, but now and then an ember glows on inside.
const goOut = w => { for (let t = 0; t < 2500 && burning(w) > 0; t += 50) run(w, 50); };

test('water puts out burning wood under water', () => each((world, at) => {
    const w = world();
    box(w, 0, 10, 100, 50, WATER);
    box(w, 45, 40, 8, 8, WOOD_OILED, 250);
    goOut(w);
    assert.equal(burning(w), 0, at);
    assert.ok(wood(w) > 40, `${wood(w)} of 64 left, ${at}`);
}));

test('water poured on burning wood nearly always saves it', () => {
    let saved = 0;
    each((world, at) => {
        const w = world();
        box(w, 30, 50, 40, 10, WOOD);
        for (let t = 0; t < 90; t++) { flames(w, 30, 70, 49); run(w, 1); }
        assert.ok(burning(w) > 0, at);
        box(w, 30, 20, 40, 15, WATER);
        goOut(w);
        if (burning(w) === 0 && wood(w) > 300) saved++;
    });
    assert.ok(saved >= 7, `${saved} of 8`); // rarely a hidden ember comes back once the water has run off
});

test('damp wood has to dry before it burns, and then it does', () => each((world, at) => {
    const [dry, damp] = [0, -400].map(life => {
        const w = world();
        box(w, 40, 40, 20, 4, WOOD, life);
        return secondsUntil(w, 25, w => burning(w) > 20, w => flames(w, 40, 60, 44));
    });
    assert.ok(dry < 3, `dry ${dry}, ${at}`);
    assert.ok(damp > dry * 2 && damp < 25, `dry ${dry}, damp ${damp}, ${at}`);
}, 2));

test('water poured on burning oil makes a fireball, but oil on water just burns', () => each((world, at) => {
    const scene = poured => {
        const w = world();
        box(w, 0, 50, 100, 10, poured ? OIL : WATER, poured ? 0 : undefined);
        if (!poured) box(w, 0, 47, 100, 3, OIL, 0);
        box(w, 0, poured ? 50 : 47, 100, 1, OIL, 80);
        if (poured) box(w, 40, 30, 20, 6, WATER);
        let thrown = 0;
        for (let t = 0; t < 120; t++) { run(w, 1); thrown = Math.max(thrown, flying(w, OIL)); }
        return thrown;
    };
    assert.ok(scene(true) > 5, `thrown ${scene(true)}, ${at}`);
    assert.ok(scene(false) < 2, `on water ${scene(false)}, ${at}`);
}));

test('sand smothers burning oil, burning wood and flames', () => each((world, at) => {
    const w = world();
    box(w, 30, 40, 1, 20, STONE); box(w, 70, 40, 1, 20, STONE);
    box(w, 31, 52, 39, 8, OIL, 0);
    box(w, 31, 52, 39, 1, OIL, 80);
    box(w, 31, 20, 39, 20, SAND);
    run(w, 900);
    assert.equal(burning(w), 0, at);
    assert.ok(w.count(OIL) > 100, `${w.count(OIL)} of 312 oil left, ${at}`);
    const v = world();
    box(v, 40, 50, 20, 10, WOOD_OILED, 0);
    box(v, 40, 50, 20, 2, WOOD_OILED, 250);
    box(v, 20, 30, 60, 30, SAND);
    box(v, 40, 50, 20, 10, WOOD_OILED, 0);
    box(v, 40, 50, 20, 2, WOOD_OILED, 250);
    run(v, 1800); // it may smolder for a few seconds
    assert.equal(burning(v), 0, at);
    assert.ok(wood(v) > 140, `${wood(v)} of 200 wood left, ${at}`);
    const age = under => { const f = world(); box(f, 0, 59, 100, 1, under); box(f, 20, 58, 60, 1, FIRE); run(f, 12); let n = 0; for (let x = 0; x < 100; x++) if (f.cells[58 * 100 + x] === FIRE) n++; return n; };
    assert.ok(age(SAND) <= age(GLASS), at);
}));

test('steam chokes flames', () => each((world, at) => {
    const left = gas => {
        const w = world();
        box(w, 30, 20, 40, 30, gas);
        for (let y = 20; y < 50; y += 2) for (let x = 30; x < 70; x += 2) w.set(y * 100 + x, x, y, FIRE);
        run(w, 25);
        return w.count(FIRE);
    };
    assert.ok(left(STEAM) < left(SMOKE) * 0.6 + 1, `${left(STEAM)} and ${left(SMOKE)}, ${at}`);
}));

// --- Heat ---

test('glowing stone and gravel light wood and oil, and cold rock does not', () => each((world, at) => {
    for (const rock of [STONE, GRAVEL]) for (const fuel of [WOOD, WOOD_OILED, OIL]) for (const heat of [800, 200]) {
        const w = world();
        box(w, 38, 40, 1, 20, STONE); box(w, 61, 40, 1, 20, STONE);
        hotBox(w, 39, 50, 22, 10, rock, heat);
        box(w, 39, 47, 22, 3, fuel);
        assert.equal(secondsUntil(w, 6, w => burning(w) > 0) < 6, heat > 200, `${BY_ID[rock].key} at ${heat} and ${BY_ID[fuel].key}, ${at}`);
    }
}, 2));

test('hot rock boils water, cools down, and sometimes cracks', () => {
    let cracked = 0;
    each((world, at) => {
        const w = world(), steam = made(w, STEAM);
        hotBox(w, 30, 56, 40, 4, STONE, 800);
        box(w, 0, 20, 100, 20, WATER);
        assert.ok(secondsUntil(w, 40, w => hottest(w, STONE) < 100) < 40, at);
        assert.ok(steam.n > 20, `${steam.n} steam, ${at}`);
        cracked += w.count(GRAVEL);
    });
    assert.ok(cracked > 5, `${cracked} cracked`);
});

test('flames make stone glow but never melt it, however thin it is', () => each((world, at) => {
    const w = world();
    box(w, 40, 40, 20, 4, STONE); box(w, 70, 20, 1, 20, STONE); box(w, 20, 20, 3, 3, STONE);
    for (let t = 0; t < 1800; t++) {
        flames(w, 40, 60, 44); flames(w, 39, 61, 39);
        for (let y = 19; y < 41; y++) { flames(w, 69, 70, y); flames(w, 71, 72, y); }
        for (let y = 19; y < 24; y++) flames(w, 19, 24, y);
        run(w, 1);
    }
    assert.ok(hottest(w, STONE) > 500, `${hottest(w, STONE)}, ${at}`);
    assert.equal(w.count(LAVA), 0, at);
}, 1));

// --- Glass ---

test('lava turns sand into glass, and not all of it', () => each((world, at) => {
    const w = world();
    box(w, 30, 40, 1, 20, STONE); box(w, 70, 40, 1, 20, STONE);
    box(w, 31, 50, 39, 10, SAND);
    box(w, 31, 45, 39, 5, LAVA);
    const glass = made(w, GLASS);
    run(w, 1200);
    assert.ok(glass.n > 25, `${glass.n} glass made, ${at}`);
    assert.ok(w.count(SAND) > 100, `${w.count(SAND)} sand left, ${at}`);
}));

test('acid never eats glass', () => each((world, at) => {
    const w = world();
    box(w, 20, 40, 60, 2, GLASS);
    box(w, 20, 20, 2, 20, GLASS); box(w, 78, 20, 2, 20, GLASS);
    box(w, 22, 25, 56, 15, ACID);
    run(w, 1500);
    assert.equal(w.count(GLASS), 200, at);
    assert.equal(w.count(ACID), 840, at);
    assert.equal(awakeCount(w), 0, at);
}));

test('glass shatters into sand when it is hit, or when it is hot and gets wet', () => each((world, at) => {
    const w = world();
    box(w, 60, 0, 2, 60, GLASS);
    for (let t = 0; t < 60; t++) { shoot(w, 10, 30, 1, 0, 0.6, GRAVEL); step(w); }
    assert.ok(w.count(GLASS) < 105, `${w.count(GLASS)} of 120 left, ${at}`);
    for (const cold of [WATER, ICE]) {
        const v = world();
        hotBox(v, 30, 40, 40, 2, GLASS, 300);
        box(v, 30, 35, 40, 5, cold);
        run(v, 200);
        assert.ok(v.count(GLASS) < 60, `${v.count(GLASS)} of 80 left, ${BY_ID[cold].key}, ${at}`);
        assert.ok(v.count(SAND) + v.count(WET_SAND) > 5, at);
    }
}));

// --- Wet sand and sludge ---

test('water makes sand wet, wet sand holds steep walls, and it dries again', () => each((world, at) => {
    const w = world();
    box(w, 0, 50, 100, 10, SAND);
    box(w, 0, 30, 100, 5, WATER);
    run(w, 600);
    assert.ok(w.count(WET_SAND) > 80, `${w.count(WET_SAND)}, ${at}`);
    assert.equal(w.count(STONE), 0, at);
    const width = type => {
        const v = world();
        box(v, 45, 20, 10, 40, type);
        run(v, 200);
        let least = 100, most = 0;
        v.cells.forEach((t, i) => { if (t) { least = Math.min(least, i % 100); most = Math.max(most, i % 100); } });
        return most - least;
    };
    assert.ok(width(WET_SAND) < width(SAND) - 6, `${width(WET_SAND)} and ${width(SAND)}, ${at}`);
    const d = world();
    box(d, 40, 55, 20, 5, WET_SAND);
    run(d, 14000);
    assert.equal(d.count(SAND), 100, `${d.count(WET_SAND)} still wet, ${at}`);
    assert.equal(awakeCount(d), 0, at);
}, 2));

test('a beach comes to rest and does not drink the lake', () => each((world, at) => {
    const w = world(160, 60);
    box(w, 0, 40, 60, 20, SAND);
    box(w, 60, 45, 100, 15, WATER);
    run(w, 6000);
    assert.ok(w.count(WATER) > 1350, `${w.count(WATER)} of 1500 left, ${at}`);
    assert.equal(awakeCount(w), 0, at);
}, 2));

test('ash floats for a while, then turns to sludge and sinks', () => each((world, at) => {
    const w = world();
    box(w, 0, 40, 100, 20, WATER);
    box(w, 20, 20, 60, 4, ASH);
    run(w, 120);
    assert.ok(w.count(ASH) > 60, at);
    run(w, 2400);
    assert.equal(w.count(ASH), 0, `${w.count(ASH)} ash left, ${at}`);
    assert.ok(w.count(SLUDGE) > 200, at);
    assert.ok(meanRow(w, SLUDGE) > meanRow(w, WATER), at);
    run(w, 1500);
    assert.equal(awakeCount(w), 0, at);
}, 2));

test('heat dries wet sand and sludge', () => each((world, at) => {
    for (const [wet, dry] of [[WET_SAND, SAND], [SLUDGE, ASH]]) {
        const w = world();
        box(w, 30, 45, 1, 15, STONE); box(w, 70, 45, 1, 15, STONE);
        box(w, 31, 55, 39, 5, wet);
        const took = secondsUntil(w, 12, w => w.count(dry) > 20, w => flames(w, 31, 70, 54));
        assert.ok(took < 12, `${w.count(dry)} ${BY_ID[dry].key}, ${at}`);
    }
}, 2));

// --- Acid ---

test('a little acid in a lot of water becomes harmless, and strong acid stays strong', () => each((world, at) => {
    const w = world();
    box(w, 0, 40, 100, 20, WATER);
    box(w, 48, 35, 4, 4, ACID);
    run(w, 6000);
    assert.ok(w.count(ACID) < 5, `${w.count(ACID)} acid left, ${at}`);
    assert.ok(w.count(WATER) + w.count(ACID) >= 2010, at);
    const v = world();
    box(v, 0, 40, 100, 20, ACID);
    box(v, 48, 35, 4, 4, WATER);
    run(v, 3000);
    assert.equal(v.count(ACID), 2016, at);
}, 2));

test('strength is only ever used up or shared, never created', () => each((world, at) => {
    const w = world();
    const strength = () => w.cells.reduce((n, t, i) => n + (t === ACID ? w.life[i] : 0), 0);
    box(w, 0, 30, 50, 30, ACID); box(w, 50, 30, 50, 30, WATER);
    let last = strength();
    for (let t = 0; t < 600; t++) { run(w, 1); const now = strength(); assert.ok(now <= last, at); last = now; }
}, 2));

test('ash neutralizes acid, and lava boils it instead of vanishing', () => each((world, at) => {
    const w = world();
    box(w, 40, 40, 1, 20, GLASS); box(w, 60, 40, 1, 20, GLASS);
    box(w, 41, 52, 19, 6, ACID);
    box(w, 41, 30, 19, 20, ASH);
    run(w, 1500);
    assert.ok(w.count(ACID) < 12, `${w.count(ACID)} acid left, ${at}`);
    const v = world();
    box(v, 30, 40, 1, 20, GLASS); box(v, 70, 40, 1, 20, GLASS);
    box(v, 31, 55, 39, 5, LAVA);
    box(v, 31, 45, 39, 5, ACID);
    const fumes = made(v, SMOKE);
    run(v, 60);
    assert.ok(fumes.n > 30, `${fumes.n} fumes, ${at}`);
    assert.ok(v.count(LAVA) + v.count(STONE) + v.count(GRAVEL) > 150, at);
}));

test('acid leaves steam alone', () => each((world, at) => {
    const w = world();
    box(w, 0, 50, 100, 10, ACID);
    box(w, 0, 40, 100, 10, STEAM);
    run(w, 60);
    assert.equal(w.count(ACID), 1000, at);
}));

test('smoke and steam rain weak acid, but steam or smoke alone does not', () => {
    const drops = [0, 0, 0];
    each(world => [[SMOKE, STEAM], [STEAM, STEAM], [SMOKE, SMOKE]].forEach((pair, k) => {
        const w = world(), rain = made(w, ACID);
        for (let y = 20; y < 50; y++) for (let x = 20; x < 80; x++) w.set(y * 100 + x, x, y, pair[(x + y) & 1]);
        run(w, 200);
        drops[k] += rain.n;
    }));
    assert.ok(drops[0] > 40 && drops[0] < 3000, `${drops}`);
    assert.equal(drops[1] + drops[2], 0);
});

// --- Nano bots ---

test('fire sets off a swarm of nano bots in a chain', () => each((world, at) => {
    const w = world();
    box(w, 10, 57, 80, 3, NANOBOT);
    run(w, 10);
    const before = w.count(NANOBOT);
    box(w, 10, 55, 12, 2, FIRE);
    run(w, 70);
    const v = world();
    box(v, 10, 57, 80, 3, NANOBOT);
    run(v, 80);
    assert.ok(w.count(NANOBOT) < v.count(NANOBOT) * 0.6, `${before}, then ${w.count(NANOBOT)} or ${v.count(NANOBOT)}, ${at}`);
}));

test('explosions throw loose things into the air', () => each((world, at) => {
    const w = world();
    box(w, 0, 50, 100, 10, SAND);
    box(w, 40, 40, 20, 1, NANOBOT, -3);
    box(w, 40, 47, 20, 3, NANOBOT, -3);
    let thrown = 0;
    for (let t = 0; t < 30; t++) { run(w, 1); thrown = Math.max(thrown, flying(w, SAND)); }
    assert.ok(thrown > 20, `${thrown}, ${at}`);
}));

test('nano bots do not always survive eating lava or acid', () => each((world, at) => {
    const w = world();
    box(w, 20, 40, 60, 20, ACID);
    box(w, 45, 30, 10, 2, NANOBOT);
    run(w, 1200);
    assert.ok(w.count(ACID) > 700, `${w.count(ACID)} acid left, ${at}`);
    assert.equal(w.count(NANOBOT), 0, at);
}, 2));

// --- Jets ---

function jet(w, type, force, ticks, y = 30) {
    for (let t = 0; t < ticks; t++) { shoot(w, 10, y, 1, 0, force, type); step(w); }
}
const matter = w => { let n = particles(w); for (let p = 0; p < w.flying.n * SLOT; p += SLOT) if (!(w.flying.data[p + KIND] & DUST)) n++; return n; };

test('sand and stone grind each other down, so less is left than there was', () => {
    let share = 0;
    each((world, at) => {
        const w = world(140, 60);
        box(w, 80, 0, 30, 60, STONE);
        let shot = 0;
        const add = w.flying.add.bind(w.flying);
        let counting = false;
        w.flying.add = (...a) => { if (counting && a[4] === SAND) shot++; return add(...a); };
        for (let t = 0; t < 240; t++) { counting = true; shoot(w, 10, 30, 1, 0, 0.85, SAND); counting = false; step(w); }
        const broken = 1800 - w.count(STONE);
        assert.ok(broken > 60, `${broken} broken, ${at}`);
        assert.ok(matter(w) < 1800 + shot, at);
        share += (1800 + shot - matter(w)) / shot / 8;
        assert.ok(w.count(GRAVEL) + w.count(SAND) > 0, at);
    });
    assert.ok(share > 0.3 && share < 0.95, `${share} of the sand and stone was lost`);
});

test('a sand jet wears a gravel pile down to sand', () => each((world, at) => {
    const w = world();
    box(w, 50, 20, 50, 40, GRAVEL);
    jet(w, SAND, 0.9, 120, 40);
    run(w, 200);
    assert.ok(w.count(GRAVEL) < 1900, `${w.count(GRAVEL)} of 2000 left, ${at}`);
}));

test('a laser through sand leaves a glass tube', () => each((world, at) => {
    const w = world();
    box(w, 40, 20, 60, 40, SAND);
    jet(w, FIRE, 1, 60, 40);
    assert.ok(w.count(GLASS) > 20, `${w.count(GLASS)}, ${at}`);
}));

test('water jets wet sand and put out wood, and acid jets leave glass alone', () => each((world, at) => {
    const w = world();
    box(w, 50, 20, 50, 40, SAND);
    jet(w, WATER, 0.4, 60, 40);
    assert.ok(w.count(WET_SAND) > 10, at);
    const v = world();
    hotBox(v, 50, 10, 4, 50, WOOD_OILED, 900);
    for (let i = 0; i < v.size; i++) if (v.cells[i] === WOOD_OILED) v.life[i] = 280;
    jet(v, WATER, 0.5, 180);
    let damp = 0;
    v.cells.forEach((t, i) => { if (t === WOOD_OILED && v.life[i] < 0) damp++; });
    assert.ok(damp > 10, `${damp}, ${at}`);
    const a = world();
    box(a, 50, 0, 3, 60, GLASS);
    jet(a, ACID, 0.2, 120);
    assert.equal(a.count(GLASS), 180, at);
}, 2));

// --- Everything against everything ---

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
                else if (e.id === WOOD || e.id === WOOD_OILED) assert.ok(l >= -700 && l <= 300, where);
                else if (e.id === OIL) assert.ok(l >= -180 && l <= 90, where);
                else if (e.id === NANOBOT) assert.ok(l >= -16 && l <= 90 && l !== 0, where);
                else if (e.id !== EMPTY) assert.ok(l >= 0 && l <= 1800, where);
                if ([SAND, WATER, ASH, WET_SAND, SLUDGE].includes(e.id)) assert.equal(l, 0, where);
            }
        }
    }
});

test('every pair comes to rest in the end', () => {
    const never = [];
    for (const a of MATERIALS) for (const b of MATERIALS) if (a.id < b.id) {
        const w = make(40, 40, a.id * 32 + b.id + 5);
        box(w, 6, 20, 28, 8, a.id);
        box(w, 6, 28, 28, 8, b.id);
        let t = 0;
        while ((awakeCount(w) || w.flying.n) && t < 400) { run(w, 100); t++; }
        if (t === 400) never.push(`${a.key} + ${b.key}`);
    }
    assert.deepEqual(never, []);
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
