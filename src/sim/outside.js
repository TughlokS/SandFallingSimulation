// What the window doesn't show. World only holds the part on the screen, so the edges of the
// screen are its walls. The rest waits in World.outside, where no time passes, until the view
// gets there again.
//
// { chunks, air }: chunks are found by where they are in the whole scene, counted from its left edge
// and up from the floor, because those two stay where they are. Each has its packed cells, and behind
// them their temperatures two to a number. air has what was flying, or is null. Its places count
// from the same two edges. What is in the window is never in here too, so an empty scene has nothing.
// Nothing ever writes to any of it: a change makes new ones, so copies of the scene can share them.

import { TYPE } from '../elements.js';
import { CHUNK, CHUNK_BITS, packTemp, unpackTemp } from './chunks.js';
import { X, Y, PX, PY, KIND, MARK, SLOT, DUST } from './flying.js';

const CELLS = CHUNK * CHUNK, LENGTH = CELLS * 3 / 2, EDGE = CHUNK - 1;
const ROW = 1 << 16; // more chunks than there are from side to side
export const OUTSIDE_BYTES = LENGTH * 4; // of a chunk

export const NOTHING = Object.freeze({ chunks: new Map(), air: null });
export const isNothing = ({ chunks, air }) => chunks.size === 0 && air === null;

const tempsOf = chunk => new Int16Array(chunk.buffer, CELLS * 4);

// Copies the columns of the window from x0 up to x1 to the outside.
export function putOut(w, x0, x1) {
    const { cells, temp, width, height, left } = w, chunks = new Map(w.outside.chunks);
    const first = (left + x0) >> CHUNK_BITS, last = (left + x1 - 1) >> CHUNK_BITS;
    for (let cu = 0; cu * CHUNK < height; cu++) for (let cx = first; cx <= last; cx++) {
        const from = Math.max(x0, cx * CHUNK - left), to = Math.min(x1, cx * CHUNK + CHUNK - left);
        let chunk = null, temps;
        for (let up = cu * CHUNK, end = Math.min(height, up + CHUNK); up < end; up++) {
            for (let x = from, i = (height - 1 - up) * width + from, k = (up & EDGE) * CHUNK + ((left + from) & EDGE); x < to; x++, i++, k++) {
                if (cells[i] === TYPE.EMPTY) continue;
                if (chunk === null) {
                    chunk = chunks.get(cu * ROW + cx)?.slice() ?? new Int32Array(LENGTH);
                    temps = tempsOf(chunk);
                }
                chunk[k] = w.packCell(i);
                temps[k] = packTemp(temp[i]);
            }
        }
        if (chunk !== null) chunks.set(cu * ROW + cx, chunk);
    }
    w.outside = { chunks, air: w.outside.air };
}

// Moves what belongs there into these columns, which have to be empty.
export function bringIn(w, x0, x1) {
    const { temp, width, height, left } = w, chunks = new Map(w.outside.chunks);
    for (const [key, chunk] of w.outside.chunks) {
        const cx = key % ROW, cu = (key - cx) / ROW;
        const from = Math.max(x0, cx * CHUNK - left), to = Math.min(x1, cx * CHUNK + CHUNK - left), end = Math.min(height, cu * CHUNK + CHUNK);
        if (from >= to || cu * CHUNK >= end) continue;
        const rest = chunk.slice(), temps = tempsOf(chunk);
        for (let up = cu * CHUNK; up < end; up++) {
            for (let x = from, i = (height - 1 - up) * width + from, k = (up & EDGE) * CHUNK + ((left + from) & EDGE); x < to; x++, i++, k++) {
                if (chunk[k] === 0) continue;
                w.unpackCell(i, chunk[k]);
                temp[i] = unpackTemp(temps[k]);
                rest[k] = 0;
            }
        }
        if (rest.subarray(0, CELLS).some(cell => cell !== 0)) chunks.set(key, rest);
        else chunks.delete(key);
    }
    w.outside = { chunks, air: w.outside.air };
}

// The same for what flies, after the window went from the left edge `left` and this height to where
// it is now. What flew over the top goes on, as always. Light and dust don't wait, they just end.
// What waits belongs to no jet any more, see clash.js.
export function moveAir(w, left, height) {
    const { flying } = w, { data: d } = flying, dx = left - w.left, drop = w.height - height, waits = [];
    for (let p = (flying.n - 1) * SLOT; p >= 0; p -= SLOT) {
        const wasIn = d[p + Y] >= 0;
        d[p + X] += dx; d[p + PX] += dx;
        d[p + Y] += drop; d[p + PY] += drop;
        if (d[p + X] >= 0 && d[p + X] < w.width && (d[p + Y] >= 0 || !wasIn)) continue;
        if (d[p + KIND] < DUST && d[p + KIND] !== TYPE.LIGHT) waits.push(slotAt(d, p, w.left, w.height));
        flying.remove(p);
    }
    const { air } = w.outside;
    for (let p = 0; p < (air?.length ?? 0); p += SLOT) {
        const x = air[p + X] - w.left, y = air[p + Y] + w.height;
        if (x < 0 || x >= w.width || y < 0 || flying.full) waits.push(air.subarray(p, p + SLOT));
        else d.set(slotAt(air, p, -w.left, -w.height), flying.n++ * SLOT);
    }
    flying.version++;
    const all = waits.length === 0 ? null : new Float32Array(waits.length * SLOT);
    waits.forEach((slot, k) => all.set(slot, k * SLOT));
    w.outside = { chunks: w.outside.chunks, air: all };
}

// A copy of one that flies. Outside, y counts from the floor, and is negative above it.
function slotAt(d, p, dx, height) {
    const slot = d.slice(p, p + SLOT);
    slot[X] += dx; slot[PX] += dx;
    slot[Y] -= height; slot[PY] -= height;
    slot[MARK] = 0;
    return slot;
}
