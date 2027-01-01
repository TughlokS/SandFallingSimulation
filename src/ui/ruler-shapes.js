// What the rulers show, worked out without touching the page.

import { TYPE, BY_ID } from '../elements.js';
import { strikesOf } from '../sim/electric.js';
import { inDab } from '../input/tools.js';
import { spreadFor } from '../sim/jet.js';

const clamp = (v, low, high) => Math.max(low, Math.min(high, v));

// How far along the ruler a value is, 0 to 1. A curve above 1 gives small values more room.
export const positionOf = ({ min, max, curve = 1 }, value) => ((value - min) / (max - min)) ** (1 / curve);
export function valueAt({ min, max, step, curve = 1 }, position) {
    const value = min + (max - min) * clamp(position, 0, 1) ** curve;
    return clamp(Math.round(value / step) * step, min, max);
}

// Pictures for the bubble beside a ruler, of the material in hand. cell is the size of a cell
// in pixels. covers says which cells have some of it, and type what that is.
const RIM = 12;     // pixels around the hole of the eraser, and at least RIM_CELLS
const RIM_CELLS = 3;
const SPRAY = 72;   // pixels
const NOZZLE = 2;   // cells to each side
const WIDEST = 0.8; // radians
const HALF_FORCE = 0.5;

// Always the same number for the same cell, from 0 to 1, so nothing flickers while a picture grows.
export function noise(x, y) {
    let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0;
    n = Math.imul(n ^ n >>> 13, 1274126177);
    return ((n ^ n >>> 16) >>> 0) / 2 ** 32;
}

// x and y count from the middle, the way the brush does it.
function round(size, covers) {
    const low = -((size - 1) >> 1);
    return { width: size, height: size, covers: (x, y) => covers(x + low, y + low) };
}

// As many bolts as come down from a brush of this size. They zigzag, each in its own part.
const LEAST = 12;  // cells to each side
const KINK = 3;    // cells from one turn to the next
function strikes(size) {
    const many = strikesOf(size), wide = Math.max(size, LEAST), part = wide / many, swings = Math.max(0, part / 2 - 1.5);
    const at = (k, turn) => (k + 0.5) * part + (noise(turn, k + 1) * 2 - 1) * Math.min(swings, 4);
    const place = (k, y) => { const turn = Math.floor(y / KINK); return Math.floor(at(k, turn) + (at(k, turn + 1) - at(k, turn)) * (y % KINK) / KINK); };
    return {
        width: wide, height: wide,
        covers(x, y) {
            const k = Math.floor(x / part);
            if (x < 0 || k >= many) return false;
            const here = place(k, y), before = y > 0 ? place(k, y - 1) : here;
            return x >= Math.min(here, before) && x <= Math.max(here, before);
        }
    };
}

const PICTURES = {
    // One press of the brush, before anything falls.
    brush: (size, cell, { id }) => id === TYPE.ELECTRIC ? strikes(size) : round(size, (x, y) => inDab(size, x, y)),
    // The hole it leaves.
    eraser(size, cell) {
        // An even rim keeps the hole in the middle.
        const all = size + 2 * Math.max(RIM_CELLS, Math.round(RIM / cell));
        return round(all, (x, y) => inDab(all, x, y) && !inDab(size, x, y));
    },
    // The spray at half force. The spread is the one the jet really has.
    jet(setting, cell, { shot }) {
        const reach = Math.max(4, Math.round(SPRAY / cell)), side = Math.ceil(reach * Math.sin(WIDEST));
        const spread = spreadFor(shot, HALF_FORCE, setting / 100);
        return {
            width: reach, height: 2 * side + 1,
            covers(x, y) {
                const off = Math.abs(y - side), far = Math.hypot(x, off), reaches = NOZZLE + far * spread;
                if (far > reach) return false;
                // Most particles stay near the middle, and the further out, the thinner it gets.
                return off < NOZZLE + x * Math.tan(spread) && noise(x, y) < (1.3 - off / reaches) * Math.min(1, 2 * NOZZLE / reaches) * (1 - 0.7 * (far / reach) ** 2);
            }
        };
    },
    // One grain.
    grid: () => ({ width: 1, height: 1, covers: () => true })
};
// The jet can't shoot what is solid, so there it shows sand.
export function pictureOf(tool, value, cell, material) {
    const shows = tool === 'jet' && !material.shot ? BY_ID[TYPE.SAND] : material;
    return { type: shows.id, ...PICTURES[tool](value, cell, shows) };
}
