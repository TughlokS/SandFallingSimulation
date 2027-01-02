// Light: how it flies, what it goes through, what it bounces off and what it does to the rest.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPE, BY_ID, MATERIALS, OPEN, MAX_TEMP, LIFE_MIN, DIMS, MIRRORS } from '../src/elements.js';
import { shoot, describe, firstHit, lightTemp, lightJoules, jetTemp, speedFor } from '../src/sim/jet.js';
import { radiate, face } from '../src/sim/light.js';
import { step } from '../src/sim/step.js';
import { X, Y, VX, VY, PX, PY, KIND, SHADE, POWER, TEMP, SLOT, SPENT, LANDED, LEFT, LAMP } from '../src/sim/flying.js';
import { stamp, fill, canFill, nearest } from '../src/input/tools.js';
import { UndoHistory } from '../src/history/undo.js';
import { Playback } from '../src/history/playback.js';
import { ladder } from '../src/ui/card-facts.js';
import { search } from '../src/ui/library-search.js';
import { pictureOf } from '../src/ui/ruler-shapes.js';
import { make, box, run, each, awakeCount, temp, hottest, burning, between, particles, wood } from './helpers.js';

const { EMPTY, LIGHT, STONE, STEEL, GLASS, WATER, ICE, ACID, SAND, GRAVEL, LAVA, WOOD, OIL, ASH, SMOKE, STEAM, NITROGEN, NANOBOT, MOLTEN_METAL, WET_SAND, SLUDGE, FIRE, ELECTRIC } = TYPE;

// What of it is doing something: flying if nothing else is asked for.
const rays = (w, doing = 0) => {
    const { data: d, n } = w.flying, all = [];
    for (let p = 0; p < n * SLOT; p += SLOT) if ((d[p + KIND] & ~SPENT) === LIGHT && Math.floor(d[p + SHADE]) === doing && (doing !== 0 || d[p + KIND] === LIGHT)) all.push({ x: d[p + X], y: d[p + Y], vx: d[p + VX], vy: d[p + VY], fromX: d[p + PX], fromY: d[p + PY], power: d[p + POWER], degrees: d[p + TEMP] });
    return all;
};
// The jet for some ticks, in steps of one or two.
function beam(w, x, y, dx, dy, force, ticks, more = () => {}) {
    const many = w.coarse ? 2 : 1;
    for (let t = 0; t < ticks; t += many) {
        for (let k = 0; k < many; k++) shoot(w, x, y, dx, dy, force, LIGHT, 0.5, k > 0);
        step(w, many);
        more(w, t + many);
    }
}
const onto = (world, type, force, ticks, more) => { const w = world(120, 120); box(w, 20, 60, 80, 60, type); beam(w, 60, 10, 0, 1, force, ticks, more); return w; };

// Without the heat that is stored up for melting.
const seen = (w, type) => w.cells.reduce((most, t, i) => t === type ? Math.max(most, w.seen(i)) : most, -Infinity);

// --- Flight ---

test('light flies straight and equally fast at any force, and leaves at all four edges', () => each((world, at) => {
    for (const force of [0.1, 0.5, 1]) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const w = world(300, 300);
        shoot(w, 150, 150, dx, dy, force, LIGHT);
        assert.equal(rays(w).length, 6, at);
        for (const r of rays(w)) between(Math.hypot(r.vx, r.vy), 49.9, 50.1, at);
        step(w);
        for (const r of rays(w)) between(Math.hypot(r.x - r.fromX, r.y - r.fromY), 49.9, 50.1, at);
        for (let k = 0; k < 6; k++) step(w);
        assert.equal(w.flying.n, 0, at);
        assert.equal(particles(w), 0, at);
    }
}, 1));

test('the rays of a jet go on without a gap and only sway, so the beam never blinks', () => {
    const w = make(400, 100), ends = [];
    for (let t = 0; t < 40; t++) {
        shoot(w, 10, 50, 1, 0, 0.3, LIGHT);
        step(w);
        ends.push(rays(w));
    }
    for (let t = 20; t < 40; t++) {
        assert.equal(ends[t].length, ends[20].length);
        // Every ray but the first ones starts where the one before it in the same lane ends.
        for (const r of ends[t]) if (r.fromX > 70) assert.ok(ends[t].some(o => Math.hypot(o.x - r.fromX, o.y - r.fromY) < 1.5), `tick ${t}`);
    }
});

test('there is no gap either when two ticks go at once', () => {
    const w = make(700, 100);
    for (let t = 0; t < 20; t++) {
        shoot(w, 10, 50, 1, 0, 0.5, LIGHT);
        shoot(w, 10, 50, 1, 0, 0.5, LIGHT, 0.5, true);
        step(w, 2);
    }
    for (let x = 12; x < 600; x += 7) assert.equal(rays(w).filter(r => r.fromX <= x && r.x > x).length, 6, `at ${x}`);
});

test('light keeps the strength that it lands with, so that it is drawn as bright as it was', () => {
    for (const type of [STONE, WOOD, SAND]) {
        const w = make(200, 100);
        box(w, 130, 0, 70, 100, type);
        for (let t = 0; t < 6; t++) { shoot(w, 10, 50, 1, 0, 0.5, LIGHT, 0); step(w); }
        assert.equal(rays(w, LANDED).length, 6);
        for (const r of rays(w, LANDED)) assert.ok(r.power === 1 && r.x > 100, `${r.power} at ${r.x}`);
    }
});

test('the brush glows and its rays stay for a moment where they end, and quick taps share one glow', () => {
    const w = make(200, 100);
    box(w, 150, 0, 50, 100, STONE);
    radiate(w, 100, 50, 20, 8);
    for (let t = 0; t < 12; t++) step(w);
    assert.ok(rays(w, LAMP).length === 1 && rays(w, LANDED).length > 3 && rays(w, LEFT).length > 20);
    radiate(w, 104, 52, 20, 8);
    assert.deepEqual(rays(w, LAMP).map(r => [r.x, r.y]), [[104.5, 52.5]]);
    run(w, 62);
    assert.equal(w.flying.n, 0);
    // None inside of a wall, and sand that falls on it puts it out.
    radiate(w, 180, 50, 20, 8);
    assert.equal(rays(w, LAMP).length, 0);
    radiate(w, 100, 50, 20, 8);
    box(w, 90, 40, 20, 20, SAND);
    step(w);
    assert.equal(rays(w, LAMP).length + rays(w, LAMP + 0.5).length, 1); // drawn once more
    step(w);
    assert.equal(rays(w, LAMP).length, 0);
});

test('the brush sends it away from the cursor, more with a larger one, and nothing lands in the grid', () => each((world, at) => {
    const w = world(400, 400), v = world(400, 400);
    radiate(w, 200, 200, 50, 20);
    radiate(v, 200, 200, 1, 20);
    assert.ok(rays(w).length > 5 * rays(v).length && rays(v).length > 10, `${rays(w).length} and ${rays(v).length}, ${at}`);
    const before = rays(w).map(r => Math.hypot(r.x - 200.5, r.y - 200.5));
    step(w);
    rays(w).forEach((r, k) => between(Math.hypot(r.x - 200.5, r.y - 200.5) - before[k], 11.9, 12.1, at));
    assert.equal(particles(w), 0, at);
    stamp(v, 200, 200, 10, LIGHT); // as the drawing tools do it
    assert.equal(particles(v), 0, at);
}, 1));

test('the brush gives nothing inside of a wall', () => {
    const w = make();
    box(w, 0, 0, 100, 60, STONE);
    radiate(w, 50, 30, 20, 20);
    assert.equal(w.flying.n, 0);
    assert.equal(canFill(w, 50, 30, LIGHT), false);
});

test('fill spreads loose light through a gap, and only there', () => {
    const w = make();
    box(w, 20, 10, 60, 40, STONE);
    box(w, 30, 20, 40, 20, EMPTY);
    fill(w, 50, 30, LIGHT);
    between(rays(w).length, 20, 20, 'for 800 cells');
    for (const r of rays(w)) assert.ok(r.x >= 30 && r.x < 70 && r.y >= 20 && r.y < 40);
    assert.equal(w.count(STONE), 1600);
});

test('a cell of light never stays', () => {
    const w = make();
    box(w, 10, 10, 20, 20, LIGHT);
    step(w);
    step(w);
    assert.equal(particles(w), 0);
    run(w, 120);
    assert.equal(awakeCount(w), 0);
});

test('light in a steel box goes out two seconds after the jet stops, and there is never too much', () => each((world, at) => {
    const w = world(500, 300);
    box(w, 0, 0, 500, 300, STEEL);
    box(w, 6, 6, 488, 288, EMPTY);
    let most = 0;
    beam(w, 200, 150, 0.8, 0.6, 0.5, 400, w => { most = Math.max(most, rays(w).length); });
    between(most, 800, 1500, at);
    for (let k = 0; k < 60; k++) { radiate(w, 250, 150, 50, 2); step(w, 2); most = Math.max(most, rays(w).length); }
    between(most, 800, 1500, at);
    for (let t = 0; t < 242; t++) step(w);
    assert.equal(w.flying.n, 0, at);
    assert.equal(w.count(STEEL), 500 * 300 - 488 * 288, at);
}, 1));

test('passing light wakes nothing', () => {
    const w = make(300, 100);
    box(w, 0, 60, 300, 40, STONE);
    run(w, 300);
    assert.equal(awakeCount(w), 0);
    for (let t = 0; t < 60; t++) { shoot(w, 10, 30, 1, 0, 1, LIGHT); step(w); assert.equal(awakeCount(w), 0); }
});

// --- Heat ---

test('its heat climbs with force as planned, and passes the fire jet near 84%', () => {
    const { shot } = BY_ID[LIGHT], fire = BY_ID[FIRE].shot, hot = f => lightTemp(shot, f), flame = f => jetTemp(fire, speedFor(fire, f) / fire.top, 1100);
    assert.equal(hot(0), 200);
    assert.equal(Math.round(hot(1)), 30000);
    assert.equal(describe(LIGHT, 1).celsius, 30000);
    between(hot(0.5), 295, 305, 'at 50%');
    between(hot(0.75), 700, 800, 'at 75%');
    for (let f = 0; f < 0.83; f += 0.01) assert.ok(hot(f) < flame(f), `${f}`);
    for (let f = 0.86; f <= 1; f += 0.01) assert.ok(hot(f) > flame(f), `${f}`);
    for (let f = 0.01; f <= 1; f += 0.01) assert.ok(hot(f) > hot(f - 0.01) && lightJoules(shot, f) >= lightJoules(shot, f - 0.01));
    assert.deepEqual([describe(LIGHT, 0.3).effect, describe(LIGHT, 0.83).effect, describe(LIGHT, 1).effect], ['Warms what it hits', 'Melts stone', 'Vaporizes stone']);
});

test('nothing gets hotter than the light that hits it', () => each((world, at) => {
    for (const type of [SAND, STONE, STEEL, GLASS, GRAVEL, ASH]) for (const force of [0.3, 0.6, 0.69]) {
        const w = onto(world, type, force, 240), most = lightTemp(BY_ID[LIGHT].shot, force);
        assert.ok(seen(w, type) <= most, `${BY_ID[type].key} at ${force}: ${seen(w, type)} of ${most}, ${at}`);
        assert.equal(w.count(type), 4800, at);
        if (force === 0.6 && type !== STEEL && type !== GLASS) assert.ok(hottest(w, type) > 150, `${BY_ID[type].key} stays cold, ${at}`);
    }
    const w = onto(world, STONE, 1, 60);
    assert.ok(Math.max(...w.temp) <= MAX_TEMP, at);
}, 1));

test('wood and oil light at a high force and not at a low one, and never from the brush', () => each((world, at) => {
    assert.equal(burning(onto(world, WOOD, 0.45, 360)), 0, at);
    assert.ok(burning(onto(world, WOOD, 0.72, 120)) > 0, at);
    assert.ok(burning(onto(world, OIL, 0.72, 60)) > 0, at);
    const w = world(120, 120);
    box(w, 20, 60, 80, 30, OIL);
    box(w, 20, 90, 80, 30, WOOD);
    for (let t = 0; t < 600; t++) { radiate(w, 60, 40, 50); step(w); }
    assert.equal(burning(w), 0, at);
    assert.equal(wood(w), 2400, at); // some of it has soaked up oil
}, 1));

test('sand turns to glass, and the light goes on through it', () => each((world, at) => {
    const w = onto(world, SAND, 0.78, 360);
    assert.ok(w.count(GLASS) > 40, `${w.count(GLASS)}, ${at}`);
    assert.equal(w.count(LAVA), 0, at);
    let deepest = 0;
    for (let i = 0; i < w.size; i++) if (w.cells[i] === GLASS) deepest = Math.max(deepest, Math.floor(i / 120));
    assert.ok(deepest > 75, `${deepest}, ${at}`);
}, 2));

test('stone and gravel melt at 83%, and full force cuts through everything', () => each((world, at) => {
    for (const type of [STONE, GRAVEL]) assert.ok(onto(world, type, 0.83, 120).count(LAVA) > 0, `${BY_ID[type].key}, ${at}`);
    for (const type of [STONE, GRAVEL, SAND, STEEL, GLASS, WOOD, LAVA]) {
        const w = world(120, 120);
        box(w, 20, 60, 80, 12, type);
        if (type === LAVA) { box(w, 18, 58, 2, 16, STONE); box(w, 100, 58, 2, 16, STONE); box(w, 18, 72, 84, 2, GLASS); }
        let out = false;
        beam(w, 60, 10, 0, 1, 1, 480, w => { out ||= rays(w).some(r => r.y > 90); });
        assert.ok(out, `${BY_ID[type].key}, ${at}`);
    }
}, 1));

test('a beam above 4,000 degrees does not get stuck in the lava that it makes', () => each((world, at) => {
    const w = onto(world, STONE, 0.92, 480);
    assert.ok(w.count(STONE) + w.count(LAVA) < 4800 - 100, `${w.count(STONE)} left, ${at}`);
}, 1));

test('ash is used up, and wet things dry first', () => each((world, at) => {
    assert.ok(onto(world, ASH, 0.9, 60).count(ASH) < 4700, at);
    for (const type of [WET_SAND, SLUDGE]) {
        const w = onto(world, type, 0.72, 20), i = w.cells.indexOf(type);
        assert.ok(i >= 0 && w.seen(i) <= 100, at);
    }
}, 1));

// --- Clear things ---

// How strong a beam is behind a layer of something.
function behind(world, type, deep, force = 0.3) {
    const w = world(400, 40);
    box(w, 100, 0, deep, 40, type);
    let sum = 0, n = 0;
    for (let t = 0; t < 40; t++) {
        shoot(w, 10, 20, 1, 0, force, LIGHT, 0);
        step(w);
        for (const r of rays(w)) if (r.x > 101 + deep) { sum += r.power; n++; }
    }
    return n && sum / n;
}
test('glass, water, acid and ice let it through, and take their share', () => each((world, at) => {
    for (const type of [GLASS, WATER, ACID, ICE]) {
        for (const deep of [10, 40]) {
            const left = behind(world, type, deep), expected = (1 - DIMS[type]) ** deep;
            between(left, expected * 0.93, expected * 1.07, `${deep} of ${BY_ID[type].key}, ${at}`);
        }
    }
    assert.equal(behind(world, STONE, 2), 0);
    assert.equal(behind(world, WOOD, 2), 0);
    between(behind(world, FIRE, 2), 0.99, 1, at);
}, 1));

test('smoke, steam and nitrogen scatter it, and smoke the most of all dims it', () => each((world, at) => {
    const cloud = type => {
        const w = world(300, 120);
        box(w, 100, 0, 30, 120, type);
        for (let k = 0; k < 20; k++) shoot(w, 60, 60, 1, 0, 0.3, LIGHT, 0);
        step(w);
        step(w);
        const out = rays(w).filter(r => r.x > 130);
        return { turned: out.reduce((n, r) => n + Math.abs(r.vy / r.vx), 0) / out.length, power: out.reduce((n, r) => n + r.power, 0) / out.length };
    };
    const [smoke, steam, nitrogen, water] = [SMOKE, STEAM, NITROGEN, WATER].map(cloud);
    assert.ok(Math.min(smoke.turned, steam.turned, nitrogen.turned) > 0.05 && water.turned < 0.001, at);
    assert.ok(smoke.power < 0.8 * Math.min(steam.power, nitrogen.power), at);
}, 1));

test('water and ice warm along the way, and glass melts only at a high force', () => each((world, at) => {
    const w = onto(world, WATER, 0.7, 240);
    assert.ok(hottest(w, WATER) > 40, `${hottest(w, WATER)}, ${at}`);
    assert.ok(onto(world, ICE, 0.75, 240).count(WATER) > 10, at);
    assert.equal(onto(world, GLASS, 0.75, 240).count(GLASS), 4800, at);
    assert.ok(onto(world, GLASS, 0.9, 240).count(GLASS) < 4800, at);
    const v = onto(world, WATER, 1, 60);
    assert.ok(v.count(STEAM) > 100, at);
}, 1));

// --- Mirrors ---

// A slab of steel that is tilted by some degrees.
function mirror(w, cx, cy, degrees, thick, long = 120) {
    const a = degrees * Math.PI / 180;
    for (let y = 0; y < w.height; y++) for (let x = 0; x < w.width; x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy, along = dx * Math.cos(a) - dy * Math.sin(a), deep = dx * Math.sin(a) + dy * Math.cos(a);
        if (Math.abs(along) < long / 2 && deep >= 0 && deep < thick) w.set(y * w.width + x, x, y, STEEL, 20);
    }
}
test('a beam comes back from slanted steel the way it should, also when that is thin', () => each((world, at) => {
    for (const degrees of [0, 10, 20, 30, 45, 60]) for (const thick of [1.42, 4, 10]) {
        const a = degrees * Math.PI / 180, wanted = Math.atan2(-Math.cos(2 * a), -Math.sin(2 * a));
        let off = 0, n = 0;
        for (let from = -12; from <= 12; from += 3) {
            const w = world(300, 300);
            mirror(w, 150, 200, degrees, thick);
            for (let t = 0; t < 7; t++) { shoot(w, 150 + from, 80, 0, 1, 0.5, LIGHT, 0); step(w); }
            for (const r of rays(w)) {
                if (r.power > 0.95 || r.power < 0.9) continue; // one bounce
                let gap = Math.atan2(r.vy, r.vx) - wanted;
                gap = Math.atan2(Math.sin(gap), Math.cos(gap));
                off += Math.abs(gap) * 180 / Math.PI;
                n++;
            }
        }
        assert.ok(n > 20 && off / n < 3, `${degrees} degrees, ${thick} thick: off by ${(off / n).toFixed(1)}, ${n} rays, ${at}`);
    }
}, 1));

test('a mirror in a narrow gap faces across it, and a speck sends light straight back', () => {
    const w = make(60, 60);
    box(w, 0, 20, 60, 4, STEEL);
    box(w, 0, 29, 60, 4, STEEL); // five cells further down
    const { x, y } = face(w, 30, 28, 31, 29, 40, 10);
    assert.ok(Math.abs(x) < 0.01 && y < -0.99, `${x}, ${y}`);
    w.clear();
    box(w, 30, 30, 1, 1, STEEL);
    const back = face(w, 29, 30, 30, 30, 5, 0);
    assert.deepEqual([back.x, Math.abs(back.y)], [-1, 0]);
});

test('steel keeps 92% in a bounce and less when it glows, and molten metal 75%', () => each((world, at) => {
    const bounce = (type, degrees) => {
        const w = world(200, 100);
        box(w, 100, 0, 20, 100, type);
        for (let i = 0; i < w.size; i++) if (w.cells[i] === type) w.temp[i] = degrees;
        shoot(w, 20, 50, 1, 0, 0.3, LIGHT, 0);
        for (let t = 0; t < 3; t++) { if (rays(w).every(r => r.vx < 0)) break; step(w); }
        const back = rays(w).filter(r => r.vx < 0);
        assert.equal(back.length, 6, at);
        return back.reduce((n, r) => n + r.power, 0) / back.length;
    };
    between(bounce(STEEL, 20), 0.919, 0.921, at);
    between(bounce(STEEL, 1400), 0.75, 0.78, at);
    between(bounce(MOLTEN_METAL, 1600), 0.749, 0.751, at);
}, 1));

test('metal reflects light less and less from about 87% force on, and not at all at 100%', () => each((world, at) => {
    const reflected = (type, degrees, force) => {
        const w = world(300, 300);
        box(w, 150, 0, 60, 300, type);
        for (let i = 0; i < w.size; i++) if (w.cells[i] === type) w.temp[i] = degrees;
        let most = 0;
        beam(w, 20, 150, 0.9, 0.436, force, 240, w => { for (const r of rays(w)) if (r.vx < 0) most = Math.max(most, r.power); });
        return most;
    };
    for (const [type, degrees] of [[STEEL, 20], [STEEL, 1400], [MOLTEN_METAL, 1600]]) assert.equal(reflected(type, degrees, 1), 0, `${BY_ID[type].key} at ${degrees}, ${at}`);
    assert.equal(reflected(STEEL, 20, 0.996), 0, at); // shown as 100%
    between(reflected(STEEL, 20, 0.85), 0.919, 0.921, at);
    between(reflected(STEEL, 20, 0.95), 0.4, 0.6, at);
}, 1));

test('steel holds below 80%, and no light gets out of a closed ring', () => each((world, at) => {
    for (const [type, force] of [[STEEL, 0.8], [STONE, 0.7]]) {
        const w = world(200, 200);
        for (let y = 0; y < 200; y++) for (let x = 0; x < 200; x++) if (Math.abs(Math.hypot(x - 100, y - 100) - 60) < 0.8) w.set(y * 200 + x, x, y, type);
        for (let t = 0; t < 600; t++) {
            const a = t * 0.1;
            shoot(w, 100, 100, Math.cos(a), Math.sin(a), force, LIGHT);
            step(w);
            for (const r of rays(w)) assert.ok(Math.hypot(r.x - 100, r.y - 100) < 63, `${BY_ID[type].key}, ${at}`);
        }
    }
}, 1));

test('light that steel is drawn over goes out', () => {
    const w = make();
    radiate(w, 50, 30, 10, 20);
    box(w, 30, 10, 40, 40, STEEL);
    step(w);
    step(w);
    assert.equal(w.flying.n, 0);
});

// --- Nano bots ---

test('weak light keeps nano bots alive without heating them, and strong light sets them off', () => each((world, at) => {
    const swarm = force => {
        const w = world(80, 80);
        box(w, 30, 30, 20, 20, STONE); // in a jar that they can't eat in this time
        box(w, 36, 36, 8, 8, NANOBOT);
        for (let i = 0; i < w.size; i++) if (w.cells[i] === STONE) w.cells[i] = GLASS;
        return w;
    };
    const w = swarm(), bot = w.cells.indexOf(NANOBOT);
    for (let i = 0; i < w.size; i++) if (w.cells[i] === NANOBOT) w.life[i] = 20;
    for (let t = 0; t < 12; t++) { shoot(w, 5, 40, 1, 0, 0.4, LIGHT, 0); step(w); }
    let charged = 0;
    for (let i = 0; i < w.size; i++) if (w.cells[i] === NANOBOT && w.life[i] > 70) charged++;
    assert.ok(charged > 30, `${charged}, ${at}`);
    assert.ok(hottest(w, NANOBOT) < 40, at);
    assert.ok(bot >= 0 && LIFE_MIN[NANOBOT] === 90);
    const v = swarm();
    for (let t = 0; t < 40; t++) { shoot(v, 5, 40, 1, 0, 0.85, LIGHT, 0); step(v); }
    assert.ok(v.count(NANOBOT) < 64, at);
}, 1));

// --- The rest of the game ---

test('light on every material keeps valid cells, at any force', () => {
    for (const { id, key } of MATERIALS) for (const force of [0.2, 0.7, 0.9, 1]) for (const coarse of [false, true]) {
        const w = make(80, 60, id * 7 + 1);
        w.coarse = coarse;
        box(w, 30, 20, 40, 40, id);
        beam(w, 5, 30, 0.95, 0.312, force, 120);
        for (let i = 0; i < w.size; i++) {
            assert.ok(BY_ID[w.cells[i]] && Number.isFinite(w.temp[i]) && w.temp[i] <= MAX_TEMP, key);
            if (w.cells[i] === LIGHT) assert.equal(id, LIGHT);
        }
        for (let p = 0; p < w.flying.n * SLOT; p++) assert.ok(Number.isFinite(w.flying.data[p]), key);
    }
});

test('undo, redo and rewind bring back a scene with light in the air', () => {
    const w = make(200, 100), undo = new UndoHistory(w), play = new Playback(w), look = () => [Array.from(w.cells), Array.from(w.flying.save() ?? [])];
    box(w, 100, 0, 6, 100, STEEL);
    const before = look();
    undo.record();
    beam(w, 10, 50, 0.9, 0.436, 0.6, 6);
    const after = look();
    assert.ok(after[1].length > 0);
    undo.undo();
    assert.deepEqual(look(), before);
    undo.redo();
    assert.deepEqual(look(), after);
    play.reset();
    const seen = [look()];
    for (let t = 0; t < 30; t++) { shoot(w, 10, 50, 0.9, 0.436, 0.6, LIGHT); step(w); play.save(); seen.push(look()); }
    for (let k = 29; k >= 0; k--) { assert.ok(play.stepBack()); assert.deepEqual(look(), seen[k]); }
});

test('the aim looks through clear things and stops at a mirror', () => {
    const w = make(200, 100);
    box(w, 60, 0, 5, 100, GLASS);
    const hits = () => { const at = firstHit(w, 10, 50, 1, 0, 0.5, LIGHT); return at && w.cells[at.y * 200 + at.x]; };
    assert.equal(hits(), GLASS); // nothing behind it
    box(w, 120, 0, 5, 100, STEEL);
    assert.equal(hits(), STEEL);
    box(w, 90, 0, 5, 100, WOOD);
    assert.equal(hits(), WOOD);
    w.clear();
    assert.equal(hits(), null);
});

test('the library, the card, the picker and the slider know it', () => {
    for (const word of ['light', 'laser', 'sun', 'beam', 'lamp']) assert.ok(search(word).some(e => e.id === LIGHT), word);
    assert.deepEqual(ladder(BY_ID[LIGHT]).map(r => [r.celsius, r.text]), [[30000, 'Full jet'], [200, 'Usually']]);
    const w = make();
    radiate(w, 50, 30, 1, 8);
    assert.deepEqual([nearest(w, 50, 30, 5).type, nearest(w, 50, 30, 5).celsius], [LIGHT, 200]);
    for (const size of [1, 5, 50]) {
        const { type, width, height, covers } = pictureOf('brush', size, 2, BY_ID[LIGHT]);
        let n = 0;
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (covers(x, y)) n++;
        assert.ok(type === LIGHT && n > 5 && n < width * height / 2, `${size}: ${n}`);
    }
});

test('only metal is a mirror, and nothing is clear and a mirror', () => {
    assert.deepEqual(MATERIALS.filter(e => MIRRORS[e.id] !== 0).map(e => e.id).sort(), [STEEL, MOLTEN_METAL].sort());
    for (const { id } of MATERIALS) assert.ok(MIRRORS[id] === 0 || (DIMS[id] === 0 && !OPEN[id]));
    assert.equal(DIMS[ELECTRIC], 0);
});
