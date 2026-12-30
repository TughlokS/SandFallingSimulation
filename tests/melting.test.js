// Melting, freezing and boiling. All of it takes time, because a change needs more heat
// than just getting to the right temperature.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPE, OPEN } from '../src/elements.js';
import { box, hotBox, run, each, insulate, awakeCount, warmCount, secondsUntil, between, flames } from './helpers.js';

const { EMPTY, SAND, WATER, STONE, FIRE, STEAM, ACID, LAVA, ASH, GRAVEL, GLASS, WET_SAND, SLUDGE, ICE } = TYPE;

const floating = (w, type) => {
    let n = 0;
    for (let y = 1; y < w.height - 1; y++) for (let x = 1; x < w.width - 1; x++) {
        const i = y * w.width + x;
        if (w.cells[i] === type && [i - 1, i + 1, i - w.width, i + w.width].every(k => OPEN[w.cells[k]])) n++;
    }
    return n;
};

// --- Rock, sand, glass and lava ---

test('lava sets to solid rock, and not at once', () => each((world, at) => {
    const w = world();
    box(w, 0, 56, 100, 4, STONE);
    box(w, 29, 40, 1, 16, STONE); box(w, 70, 40, 1, 16, STONE);
    box(w, 30, 52, 40, 4, LAVA);
    between(secondsUntil(w, 60, w => w.count(LAVA) === 0), 10, 18, at);
}, 2));

test('lava never melts so much stone that there is more lava than before', () => each((world, at) => {
    const w = world(100, 60);
    box(w, 0, 0, 100, 60, STONE);
    box(w, 20, 20, 60, 20, LAVA);
    let most = 0;
    secondsUntil(w, 40, () => false, w => { most = Math.max(most, w.count(LAVA)); });
    assert.ok(most <= 1200, `${most}, ${at}`);
}, 1));

test('lava turns the sand under it into glass after some seconds', () => each((world, at) => {
    const w = world();
    box(w, 29, 30, 1, 30, STONE); box(w, 70, 30, 1, 30, STONE);
    box(w, 30, 50, 40, 10, SAND);
    box(w, 30, 45, 40, 5, LAVA);
    between(secondsUntil(w, 30, w => w.count(GLASS) > 0), 3, 9, at);
    run(w, 600);
    assert.ok(w.count(GLASS) > 25 && w.count(SAND) > 100, `${w.count(GLASS)} glass, ${w.count(SAND)} sand, ${at}`);
}, 2));

test('a glass jar holds lava', () => each((world, at) => {
    const w = world();
    box(w, 30, 30, 2, 30, GLASS); box(w, 68, 30, 2, 30, GLASS); box(w, 32, 58, 36, 2, GLASS);
    const jar = w.count(GLASS);
    box(w, 32, 45, 36, 13, LAVA);
    run(w, 1800);
    assert.equal(w.count(GLASS), jar, at);
}, 1));

test('falling sand does not turn to glass in the air, and falling lava sets as gravel', () => each((world, at) => {
    const w = world(40, 200);
    hotBox(w, 18, 5, 4, 4, SAND, 900);
    w.vy.fill(16, 200, 400); // falling already, as from the brush
    run(w, 15);
    assert.equal(w.count(GLASS), 0, at);
    const v = world(40, 200);
    hotBox(v, 10, 5, 20, 1, LAVA, 100);
    run(v, 15);
    assert.equal(v.count(STONE), 0, at);
    assert.ok(v.count(GRAVEL) > 15, `${v.count(GRAVEL)}, ${at}`);
}, 1));

test('a drop of lava in deep water sets in a second or so, and a lot of lava boils a lot of water', () => each((world, at) => {
    const w = world();
    box(w, 0, 20, 100, 40, WATER);
    box(w, 48, 25, 3, 3, LAVA);
    between(secondsUntil(w, 20, w => w.count(LAVA) === 0), 0.5, 5, at);
    const v = world();
    box(v, 0, 52, 100, 8, STONE);
    box(v, 0, 48, 100, 4, LAVA);
    box(v, 0, 40, 100, 8, WATER);
    run(v, 600);
    assert.ok(v.count(WATER) < 700, `${v.count(WATER)} of 800 water left, ${at}`);
}, 2));

test('ash that lava touches is swallowed little by little', () => each((world, at) => {
    const w = world();
    box(w, 29, 30, 1, 30, STONE); box(w, 70, 30, 1, 30, STONE);
    box(w, 30, 54, 40, 6, ASH);
    box(w, 30, 46, 40, 8, LAVA);
    run(w, 1800);
    between(w.count(ASH), 20, 160, at);
}, 1));

// --- Water, ice, steam and acid ---

test('a block of ice melts in about half a minute', () => each((world, at) => {
    const w = world();
    box(w, 45, 50, 10, 10, ICE);
    between(secondsUntil(w, 90, w => w.count(ICE) === 0), 25, 50, at);
    assert.ok(w.count(WATER) > 85, `${w.count(WATER)}, ${at}`);
}, 2));

test('ice at -80 freezes the water around it before it melts', () => each((world, at) => {
    const w = world();
    box(w, 0, 40, 100, 20, WATER);
    box(w, 45, 45, 10, 10, ICE);
    let most = 0;
    const gone = secondsUntil(w, 120, w => w.count(ICE) === 0, w => { most = Math.max(most, w.count(ICE)); });
    assert.ok(most > 104, `grew to ${most}, ${at}`);
    between(gone, 30, 60, at);
}, 2));

test('water that runs past ice never leaves ice hanging in the air', () => each((world, at) => {
    const w = world();
    box(w, 40, 30, 20, 4, ICE);
    for (let t = 0; t < 240; t++) {
        for (let x = 36; x < 64; x++) if (w.cells[200 + x] === EMPTY && w.rand() < 0.3) w.set(200 + x, x, 2, WATER);
        run(w, 1);
        assert.equal(floating(w, ICE), 0, at);
    }
}, 2));

test('ice melts under lava and over a flame, and equal parts of lava and ice end up cold', () => each((world, at) => {
    const w = world();
    box(w, 47, 40, 5, 5, ICE);
    between(secondsUntil(w, 20, w => w.count(ICE) === 0, w => flames(w, 45, 54, 45)), 0.5, 5, at);
    const v = world();
    for (let y = 40; y < 60; y++) for (let x = 0; x < 100; x++) v.set(y * 100 + x, x, y, (x >> 2) + (y >> 2) & 1 ? LAVA : ICE);
    const cold = secondsUntil(v, 240, v => v.temp.every(t => t < 200));
    assert.ok(cold < 240, at);
    assert.equal(v.count(LAVA) + v.count(ICE), 0, at);
}, 1));

test('a pan of water over flames starts to steam after a few seconds', () => each((world, at) => {
    const w = world();
    box(w, 30, 40, 40, 2, STONE); box(w, 30, 34, 2, 6, STONE); box(w, 68, 34, 2, 6, STONE);
    box(w, 32, 36, 36, 4, WATER);
    between(secondsUntil(w, 20, w => w.count(STEAM) > 0, w => flames(w, 30, 70, 42)), 3, 8, at);
}, 2));

test('a flame that touches water goes out and warms it a little', () => each((world, at) => {
    const w = world();
    box(w, 40, 40, 10, 3, FIRE);
    box(w, 40, 30, 10, 6, WATER);
    run(w, 90);
    assert.equal(w.count(FIRE), 0, at);
    assert.ok(w.temp.some((t, i) => w.cells[i] === WATER && t > 21), at);
    assert.equal(w.count(WATER), 60, at);
}, 2));

test('steam turns back to water on anything cool', () => each((world, at) => {
    const w = world(60, 60);
    box(w, 10, 5, 40, 3, STONE); box(w, 10, 8, 1, 40, STONE); box(w, 49, 8, 1, 40, STONE);
    box(w, 11, 8, 38, 20, STEAM);
    run(w, 600);
    assert.ok(w.count(WATER) > 40, `${w.count(WATER)}, ${at}`);
    assert.equal(w.count(STEAM), 0, at);
}, 2));

test('heat boils acid into fumes, and dries wet sand and sludge', () => each((world, at) => {
    const w = world();
    box(w, 30, 40, 1, 20, GLASS); box(w, 70, 40, 1, 20, GLASS);
    box(w, 31, 50, 39, 10, LAVA);
    box(w, 31, 40, 39, 10, ACID);
    run(w, 300);
    assert.ok(w.count(ACID) < 370, `${w.count(ACID)}, ${at}`);
    for (const [wet, dry] of [[WET_SAND, SAND], [SLUDGE, ASH]]) {
        const v = world();
        box(v, 30, 45, 1, 15, STONE); box(v, 70, 45, 1, 15, STONE);
        box(v, 31, 55, 39, 5, wet);
        between(secondsUntil(v, 12, v => v.count(dry) > 20, v => flames(v, 31, 70, 54)), 0.5, 12, `${wet}, ${at}`);
    }
}, 1));

test('hot glass shatters when water or ice touches it, and hot stone cracks', () => {
    let gravel = 0;
    each((world, at) => {
        for (const cold of [WATER, ICE]) {
            const w = world();
            hotBox(w, 30, 40, 40, 2, GLASS, 300);
            box(w, 30, 35, 40, 5, cold);
            run(w, 200);
            assert.ok(w.count(GLASS) < 60, `${w.count(GLASS)} of 80 left, ${at}`);
        }
        const v = world();
        hotBox(v, 30, 56, 40, 4, STONE, 800);
        box(v, 0, 20, 100, 20, WATER);
        const cool = secondsUntil(v, 60, v => v.cells.every((t, i) => t !== STONE || v.temp[i] < 100));
        between(cool, 2, 40, at);
        gravel += v.count(GRAVEL);
    }, 2);
    assert.ok(gravel > 5, `${gravel} cracked`);
});

// --- The sum of it all ---

// Joules in a particle, with what its last melting or boiling took. Water at 20 degrees is 0.
const HEAT_AT = {
    [STONE]: t => 2.2 * (t - 20), [GRAVEL]: t => 1.4 * (t - 20), [GLASS]: t => 2 * (t - 20) + 4,
    [LAVA]: t => 2.2 * 830 + 2400 + 3.5 * (t - 850), [WATER]: t => 4.2 * (t - 20), [ICE]: t => -84 - 80 + 1.9 * t
};
test('melting and freezing never make heat out of nothing', () => each((world, at) => {
    const w = world(60, 60);
    insulate(w);
    const kinds = [STONE, GRAVEL, GLASS, LAVA, WATER, ICE, LAVA, ICE];
    for (let y = 0; y < 60; y += 4) for (let x = 0; x < 60; x += 4) box(w, x, y, 4, 4, kinds[Math.floor(w.rand() * kinds.length)]);
    const total = () => w.cells.reduce((sum, t, i) => sum + (HEAT_AT[t]?.(w.temp[i]) ?? 0), 0);
    let last = total();
    const scale = w.cells.reduce((sum, t, i) => sum + Math.abs(HEAT_AT[t]?.(w.temp[i]) ?? 0), 0);
    for (let k = 0; k < 60; k++) {
        run(w, 10);
        const now = total();
        assert.ok(now <= last + scale * 0.002, `${last} to ${now} after ${k / 6} s, ${at}`);
        last = Math.min(last, now);
    }
}, 2));

test('any mix of hot and cold things comes to rest and costs nothing', () => each((world, at) => {
    const w = world(60, 40);
    const kinds = [STONE, GLASS, LAVA, WATER, ICE, GRAVEL];
    for (let y = 20; y < 40; y += 4) for (let x = 0; x < 60; x += 4) box(w, x, y, 4, 4, kinds[Math.floor(w.rand() * kinds.length)]);
    // Water that runs through gravel to the open air may go on drying there.
    const rest = secondsUntil(w, 400, w => warmCount(w) === 0 && w.nextAwake.every(a => a === 0));
    assert.ok(rest < 400, at);
    assert.equal(w.count(LAVA) + w.count(ICE), 0, at);
}, 1));
