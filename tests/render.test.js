// What ends up on the screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPE, SHADES, HIGH } from '../src/elements.js';
import { step } from '../src/sim/step.js';
import { shoot } from '../src/sim/jet.js';
import { stamp } from '../src/input/tools.js';
import { Renderer } from '../src/render/renderer.js';
import { TABLES as C, HEAT_STOPS, heatScaleAt } from '../src/render/colors.js';
import { make, box, hotBox } from './helpers.js';

const { STEEL, GLASS, STONE, GRAVEL, LAVA, ELECTRIC, MOLTEN_METAL } = TYPE;

// A canvas that only holds the pixels.
const canvas = () => ({ getContext: () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} }) });
const channels = pixel => [pixel & 255, (pixel >> 8) & 255, (pixel >> 16) & 255];

// Relative luminance, 0 to 1, as the web guidelines define it.
const linear = v => v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4;
const luminance = pixel => { const [r, g, b] = channels(pixel); return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b); };

// How often this gets brighter and darker again by a tenth or more.
function flashes(series) {
    let turns = 0, rising = true, end = series[0];
    for (const v of series) {
        if (rising ? v > end : v < end) end = v;
        else if (Math.abs(v - end) >= 0.1) { turns++; rising = !rising; end = v; }
    }
    return turns / 2;
}

test('lightning held on a sheet of steel flashes less than three times a second', () => {
    const jet = force => w => shoot(w, w.width / 2, 5, 0, 1, force, ELECTRIC), brush = w => stamp(w, w.width >> 1, 10, 5, ELECTRIC);
    for (const [name, draw] of [['jet', jet(0.65)], ['full jet', jet(1)], ['brush', brush]]) {
        const w = make(200, 120), renderer = new Renderer(canvas(), w), seconds = 4;
        box(w, 0, 20, 200, 100, STEEL);
        // One part of the screen as a whole, and single cells near and far from the bolt.
        const spots = [[100, 22], [100, 60], [30, 70], [190, 115]], whole = [], single = spots.map(() => []);
        for (let t = 0; t < seconds * 120; t++) {
            draw(w);
            step(w);
            if (t % 2 === 0) continue;
            renderer.draw();
            let sum = 0;
            for (let y = 22; y < 86; y++) for (let x = 58; x < 143; x++) sum += luminance(renderer.pixels[y * 200 + x]);
            whole.push(sum / 64 / 85);
            spots.forEach(([x, y], k) => single[k].push(luminance(renderer.pixels[y * 200 + x])));
        }
        for (const series of [whole, ...single]) assert.ok(flashes(series) < 3 * seconds, `${name}: ${flashes(series)} in ${seconds} s`);
        // The full beam soon has cut through and hits nothing any more.
        if (name !== 'full jet') assert.ok(flashes(whole) >= 1, `${name}: it can be seen`);
    }
});

test('steel that has cooled down looks cold again', () => {
    for (let seed = 1; seed <= 12; seed++) {
        const w = make(128, 96, seed), renderer = new Renderer(canvas(), w);
        box(w, 60, 0, 68, 96, STEEL);
        for (let t = 0; t < 120 * 12; t++) {
            if (t < 12) shoot(w, 10, 48, 1, 0, 1, MOLTEN_METAL);
            step(w);
            if (t % 2) renderer.draw();
        }
        const shown = renderer.pixels.slice();
        w.redraw.fill(1);
        renderer.draw();
        w.cells.forEach((type, i) => {
            if (type !== STEEL || w.temp[i] > 440) return;
            const was = channels(shown[i]), is = channels(renderer.pixels[i]);
            assert.ok(was.every((v, k) => Math.abs(v - is[k]) < 3), `${was} instead of ${is} at ${w.temp[i].toFixed()} degrees, seed ${seed}`);
        });
    }
});

test('a bolt grows out from the jet, and is brightest once it is there', () => {
    const w = make(400, 120, 3), renderer = new Renderer(canvas(), w);
    renderer.draw();
    while (w.flying.n < 40) { w.flying.clear(); shoot(w, 10, 60, 1, 0, 0.5, ELECTRIC); }
    const dark = luminance(renderer.pixels[0]), reach = [], light = [];
    for (let t = 0; t < 12; t++) {
        renderer.draw();
        let far = 0, sum = 0;
        for (let i = 0; i < w.size; i++) { const l = luminance(renderer.pixels[i]) - dark; sum += l; if (l > 0.01) far = Math.max(far, i % 400); }
        reach.push(far);
        light.push(sum);
        step(w);
    }
    assert.ok(reach[1] < reach[3] && reach[3] < Math.max(...reach), reach.join());
    const top = light.indexOf(Math.max(...light));
    assert.ok(top >= 3 && light[top] > 1.5 * light[2], light.join());
});

test('a fan of lightning in the air never flashes as a whole', () => {
    for (const force of [0.2, 0.5, 1]) {
        const w = make(400, 240), renderer = new Renderer(canvas(), w), seconds = 3, blocks = Array.from({ length: 24 }, () => []);
        for (let t = 0; t < seconds * 120; t++) {
            shoot(w, 20, 120, 1, 0, force, ELECTRIC, 1);
            step(w);
            if (t % 2 === 0) continue;
            renderer.draw();
            const sums = new Float64Array(24);
            for (let i = 0; i < w.size; i++) sums[Math.floor(i / 400 / 60) * 6 + Math.min(5, Math.floor(i % 400 / 66))] += luminance(renderer.pixels[i]);
            blocks.forEach((series, k) => series.push(sums[k] / 60 / 66));
        }
        for (const series of blocks) assert.ok(flashes(series) < 3 * seconds, `force ${force}: ${flashes(series)}`);
    }
});

test('the glow of hot things sets in, grows and turns into that of the melt without a jump', () => {
    const near = (a, b, most, where) => channels(a).forEach((v, k) => assert.ok(Math.abs(v - channels(b)[k]) <= most, `${where}: ${channels(a)} beside ${channels(b)}`));
    for (const type of [STEEL, GLASS, STONE, GRAVEL]) for (let s = 0; s < SHADES; s++) {
        const row = Array.from({ length: C.GLOW_LEVELS }, (_, level) => C.GLOWING[type][level * SHADES + s]);
        near(row[0], C.PALETTE[type * SHADES + s], 1, `material ${type} where it starts`);
        row.forEach((color, level) => { if (level > 0) near(color, row[level - 1], 12, `material ${type}, step ${level}`); });
        if (type === STEEL) near(row.at(-1), C.MOLTEN[s], 2, 'steel that melts');
        if (type === STONE) near(row.at(-1), C.LAVA[s], 2, 'stone that melts');
    }
});

test('what melts gets no brighter than it is hot', () => {
    for (const type of [STEEL, STONE]) {
        const w = make(64, 64), renderer = new Renderer(canvas(), w), shown = [HIGH[type], HIGH[type] + 400].map(degrees => {
            hotBox(w, 20, 20, 24, 24, type, degrees);
            w.redraw.fill(1);
            renderer.draw();
            return luminance(renderer.pixels[32 * 64 + 18]); // in the air beside it
        });
        assert.ok(Math.abs(shown[0] - shown[1]) < 0.001, `material ${type}: ${shown}`);
    }
});

test('a hot bar lights up what is around it, across chunks, and no longer once it has cooled', () => {
    const w = make(160, 96, 3), renderer = new Renderer(canvas(), w);
    renderer.draw();
    const dark = renderer.pixels[0], glow = () => [[62, 48], [50, 48], [66, 30], [20, 48], [66, 5]].map(([x, y]) => luminance(renderer.pixels[y * 160 + x]) - luminance(dark));
    hotBox(w, 64, 40, 32, 16, STEEL, 1440);
    w.redraw.fill(1);
    renderer.draw();
    const [beside, further, above, far, farAbove] = glow();
    assert.ok(beside > 0.02 && further > 0 && further < beside && above > 0 && above < beside, [beside, further, above].join());
    assert.equal(far + farAbove, 0);
    let last = beside;
    for (let t = 1; t <= 120 * 30; t++) {
        step(w);
        if (t % 2) continue;
        renderer.draw();
        const [now] = glow();
        assert.ok(now <= last + 0.002 && now > last - 0.01, `${last} to ${now} after ${t} ticks`);
        last = now;
    }
    assert.ok(w.temp.every(degrees => degrees < 450));
    for (let i = 0; i < w.size; i++) if (w.cells[i] === 0) assert.equal(renderer.pixels[i], dark);
});

test('the scale of the heat view has all its colors equally far apart, and ends where they end', () => {
    HEAT_STOPS.forEach(([celsius, color], k) => {
        const at = heatScaleAt(celsius);
        assert.ok(Math.abs(at.along - k / (HEAT_STOPS.length - 1)) < 1e-9);
        assert.deepEqual(at.color.map(Math.round), color);
    });
    assert.ok(Math.abs(heatScaleAt(40).along - 3.5 / 9) < 1e-9); // halfway from 20 to 60
    assert.deepEqual([heatScaleAt(-273).along, heatScaleAt(5000).along], [0, 1]);
});
