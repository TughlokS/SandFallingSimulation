// Frame-by-frame history for the step back and step forward buttons.
//
// Each frame stores only the chunks that changed, as the XOR of their old and
// new contents. Applying the same data again flips between the two, so one copy
// works in both directions. Everything lives in one buffer that is reused.

import { CHUNK } from '../sim/world.js';

const CHUNK_CELLS = CHUNK * CHUNK;
const RECORD = CHUNK_CELLS + 1; // chunk number, then its cells
const MAX_FRAMES = 600;         // 10 seconds
const MAX_BYTES = 48 * 1024 * 1024;

export class Playback {
    constructor(world) {
        this.world = world;
        this.reset();
    }

    // Call after a resize, because old frames no longer fit the grid.
    reset() {
        const w = this.world;
        const frame = w.chunkCount * RECORD;
        const length = Math.max(frame * 2, Math.min(MAX_BYTES / 4, frame * MAX_FRAMES));
        if (!this.buffer || this.buffer.length !== length) this.buffer = new Int32Array(length);
        this.shown = new Int32Array(w.chunkCount * CHUNK_CELLS); // the scene at the current frame
        this.frames = [];  // { start, count }
        this.cursor = 0;   // frames before this one are in the past
        this.writeAt = 0;
        w.changed.fill(1);
        this.scan(null);
    }

    get canStepBack() { return this.cursor > 0; }
    get canStepForward() { return this.cursor < this.frames.length; }

    // Save what changed since the last call. Drops any frames that were rewound.
    save() {
        const { world: w, buffer } = this;
        let pending = 0;
        for (let c = 0; c < w.chunkCount; c++) pending += w.changed[c];
        if (pending === 0) return;

        if (this.cursor < this.frames.length) {
            this.frames.length = this.cursor;
            const last = this.frames[this.cursor - 1];
            this.writeAt = last ? last.start + last.count * RECORD : 0;
        }
        const need = pending * RECORD;
        if (this.writeAt + need > buffer.length) {
            // Back to the start: everything after this point is the oldest data.
            while (this.frames.length && this.frames[0].start >= this.writeAt) this.frames.shift();
            this.writeAt = 0;
        }
        const start = this.writeAt, end = start + need;
        while (this.frames.length && this.frames[0].start < end &&
            this.frames[0].start + this.frames[0].count * RECORD > start) this.frames.shift();

        const count = this.scan(start);
        if (count > 0) {
            this.frames.push({ start, count });
            this.writeAt = start + count * RECORD;
        }
        if (this.frames.length > MAX_FRAMES) this.frames.shift();
        this.cursor = this.frames.length;
    }

    // Compare changed chunks with the shown scene. Returns how many differ.
    scan(start) {
        const { world: w, shown, buffer } = this;
        let at = start ?? 0, count = 0;
        for (let c = 0; c < w.chunkCount; c++) {
            if (!w.changed[c]) continue;
            w.changed[c] = 0;
            const x0 = (c % w.chunksX) * CHUNK, y0 = ((c / w.chunksX) | 0) * CHUNK;
            const x1 = Math.min(w.width, x0 + CHUNK), y1 = Math.min(w.height, y0 + CHUNK);
            let differs = 0;
            for (let y = y0; y < y1; y++) {
                let k = c * CHUNK_CELLS + (y - y0) * CHUNK;
                let out = at + 1 + (y - y0) * CHUNK;
                for (let i = y * w.width + x0, end = y * w.width + x1; i < end; i++, k++, out++) {
                    const now = w.packCell(i);
                    const delta = shown[k] ^ now;
                    differs |= delta;
                    shown[k] = now;
                    if (start !== null) buffer[out] = delta;
                }
            }
            if (differs === 0 || start === null) continue;
            buffer[at] = c;
            at += RECORD;
            count++;
        }
        return count;
    }

    stepBack() {
        this.save(); // keep edits made while paused
        if (!this.canStepBack) return false;
        this.apply(this.frames[--this.cursor]);
        return true;
    }

    stepForward() {
        this.save();
        if (!this.canStepForward) return false;
        this.apply(this.frames[this.cursor++]);
        return true;
    }

    apply(frame) {
        const { world: w, shown, buffer } = this;
        for (let r = 0; r < frame.count; r++) {
            const at = frame.start + r * RECORD, c = buffer[at];
            const x0 = (c % w.chunksX) * CHUNK, y0 = ((c / w.chunksX) | 0) * CHUNK;
            const x1 = Math.min(w.width, x0 + CHUNK), y1 = Math.min(w.height, y0 + CHUNK);
            for (let y = y0; y < y1; y++) {
                let k = c * CHUNK_CELLS + (y - y0) * CHUNK;
                let from = at + 1 + (y - y0) * CHUNK;
                for (let i = y * w.width + x0, end = y * w.width + x1; i < end; i++, k++, from++) {
                    if (buffer[from] === 0) continue;
                    shown[k] ^= buffer[from];
                    w.unpackCell(i, shown[k]);
                }
            }
            w.redraw[c] = 1;
        }
        w.nextAwake.fill(1); // everything may move again from here
    }
}
