// What every jet does when it fires alone, as one number for each run: the cells, their
// temperatures, all that flies and the random numbers after 300 ticks.
//
//   node tests/single-jets.js ../baseline > tests/single-jets.json
//
// wrote the numbers that single-jets-*.test.js compare with, from the game at commit ffe7bba, before
// jets that meet changed each other. A jet that is alone has to stay exactly like that. Only
// write them anew for a change to single jets that Tughlok asked for.

import assert from 'node:assert/strict';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const VALUES = 13; // of each thing that flies, back then. What came after that is left out
const TICKS = 300, FORCES = [0.3, 0.7, 1], SEEDS = [1, 2, 3, 4];

export function lookOf(w, slot) {
    const hash = createHash('sha1'), { data, n } = w.flying, flying = new Float32Array(n * VALUES);
    for (let k = 0; k < n; k++) flying.set(data.subarray(k * slot, k * slot + VALUES), k * VALUES);
    for (const values of [w.cells, w.life, w.shade, w.temp, flying]) hash.update(new Uint8Array(values.buffer, values.byteOffset, values.byteLength));
    return hash.update(String(w.rng)).digest('hex').slice(0, 12);
}

// Something of all that a jet does things to.
function scene({ World }, { TYPE }, seed) {
    const w = new World(320, 140, seed * 7919);
    const box = (x0, y0, width, height, type) => { for (let y = y0; y < y0 + height; y++) for (let x = x0; x < x0 + width; x++) w.paint(y * w.width + x, x, y, type); };
    box(0, 125, 320, 15, TYPE.STONE);
    box(150, 110, 40, 15, TYPE.SAND);
    box(190, 105, 4, 20, TYPE.STEEL);
    box(194, 110, 50, 15, TYPE.WATER);
    box(244, 60, 8, 65, TYPE.WOOD);
    box(252, 90, 30, 35, TYPE.ICE);
    box(290, 40, 3, 85, TYPE.GLASS);
    return w;
}

// root: the folder of the game. Gives { 'sand 30% coarse': [a number for each seed], ... } for one or
// two ticks in a step.
export async function record(root, ticks) {
    const load = file => import(pathToFileURL(path.join(root, 'src', file)));
    const world = await load('sim/world.js'), elements = await load('elements.js'), { step } = await load('sim/step.js');
    const { SLOT } = await load('sim/flying.js'), { lockJet, fireJets } = await load('locked-jets.js'), all = {};
    for (const { id, key, shot } of elements.ELEMENTS) if (shot) for (const force of FORCES) {
        all[`${key} ${force * 100}%${ticks === 2 ? ' coarse' : ''}`] = SEEDS.map(seed => {
            const w = scene(world, elements, seed);
            lockJet(w, { x: 20, up: 80, angle: 0.1 * seed - 0.15, force, type: id, spread: 0.5 });
            for (let t = 0; t < TICKS; t += ticks) { fireJets(w, ticks); step(w, ticks); }
            return lookOf(w, SLOT);
        });
    }
    return all;
}

// This takes a while, so the two halves are in files of their own and run at the same time.
export async function sameAsBefore(ticks) {
    const before = JSON.parse(readFileSync(new URL('single-jets.json', import.meta.url))), now = await record(path.join(import.meta.dirname, '..'), ticks);
    assert.equal(Object.keys(now).length, 17 * FORCES.length);
    for (const [name, looks] of Object.entries(now)) assert.deepEqual(looks, before[name], name);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const root = path.resolve(process.argv[2]), lines = Object.entries({ ...await record(root, 1), ...await record(root, 2) }).map(([name, looks]) => `  ${JSON.stringify(name)}: ${JSON.stringify(looks)}`);
    console.log(`{\n${lines.join(',\n')}\n}`);
}
