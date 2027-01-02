// Frame-by-frame history for the step back and step forward buttons.
//
// Each frame stores only the chunks that changed, as the XOR of their old and
// new contents. Applying the same data again flips between the two, so one copy
// works in both directions. Everything lives in one buffer that is reused.
//
// Particles in the air are few, so each frame keeps a plain copy of them. Locked jets are never
// written to, so a frame only has to remember which ones there were.
//
// Comparing a full screen that moves is a lot of work 60 times a second, so WebAssembly does
// it (save.c), several cells at a time. It only reaches its own memory, so the history lives
// in there, and the world is copied in one row of chunks after the other. Browsers without
// it use saveSlowly, which does the same.

import { CHUNK, CHUNK_BITS, packTemp, unpackTemp } from '../sim/world.js';
import SAVE_WASM from './save-wasm.js';

const CHUNK_CELLS = CHUNK * CHUNK;
// Chunk number, then its cells, then its temperatures. Two of those fit in one number.
export const RECORD = 1 + CHUNK_CELLS + CHUNK_CELLS / 2;
const MAX_FRAMES = 600;         // 10 seconds
const MAX_BYTES = 72 * 1024 * 1024;
const MAX_FLYING_BYTES = 48 * 1024 * 1024;
const tempsOf = at => (at + 1 + CHUNK_CELLS) * 2; // where a record's temperatures start, in halves
const flyingBytes = f => f.after ? f.after.byteLength : 0;

const PAGE = 65536;             // WebAssembly memory grows by this
const FEW = 4;                  // copying a whole row of chunks doesn't pay off for fewer than this
const FIELDS = [['temp', Float32Array], ['life', Int16Array], ['cells', Uint8Array], ['shade', Uint8Array], ['vy', Int8Array]];

let compiled; // undefined until the first use, and null when this browser can't run it
function compile() {
    try { return new WebAssembly.Module(Uint8Array.from(atob(SAVE_WASM), c => c.charCodeAt(0))); }
    catch { return null; }
}

export class Playback {
    // slowly: never use WebAssembly
    constructor(world, slowly = false) {
        this.world = world;
        if (compiled === undefined) compiled = compile();
        this.wasm = compiled && !slowly ? new WebAssembly.Instance(compiled).exports : null;
        this.reset();
    }

    // Call after a resize, because old frames no longer fit the grid.
    reset() {
        const w = this.world;
        const frame = w.chunkCount * RECORD;
        this.allocate(Math.max(frame * 2, Math.min(MAX_BYTES / 4, frame * MAX_FRAMES)));
        this.shown.fill(0);
        this.shownTemps.fill(0);
        this.frames = [];  // { start, count, before, after, was, is }: chunks, what was flying, and { jets, sparks, clash }
        this.kept = { jets: w.jets, sparks: w.sparks, clash: w.clash.save() }; // those at the current frame
        this.clashVersion = w.clash.version;
        this.flying = w.flying.save(); // what is flying at the current frame
        this.flyingVersion = w.flying.version;
        this.flyingBytes = 0;
        this.cursor = 0;   // frames before this one are in the past
        this.writeAt = 0;
        w.changed.fill(1);
        this.scan(0); // the start isn't a frame, so its record is written over later
    }

    // Room for a history of this many numbers, for the scene at the current frame, and for a
    // row of chunks on its way in.
    allocate(length) {
        const w = this.world, held = w.chunkCount * CHUNK_CELLS, row = CHUNK * w.width;
        const memory = this.memoryOf(PAGE + row * 9 + 16 + held * 6 + length * 4); // the first page is for save.c
        let at = PAGE;
        const take = (Type, count) => {
            const view = new Type(memory, at, count);
            at += view.byteLength;
            return view;
        };
        this.incoming = this.wasm && FIELDS.map(([name, Type]) => ({ name, view: take(Type, row) }));
        at = (at + 15) & ~15;
        this.shown = take(Int32Array, held); // the scene at the current frame
        this.shownTemps = take(Int16Array, held);
        this.buffer = take(Int32Array, length);
        this.halves = new Int16Array(memory, this.buffer.byteOffset, length * 2); // the same memory, for temperatures
    }

    memoryOf(bytes) {
        if (this.wasm) {
            const { memory } = this.wasm, more = Math.ceil((bytes - memory.buffer.byteLength) / PAGE);
            try {
                if (more > 0) memory.grow(more);
                return memory.buffer;
            } catch { this.wasm = null; } // no room for it, so go on without
        }
        return this.memory?.byteLength >= bytes ? this.memory : this.memory = new ArrayBuffer(bytes);
    }

    get canStepBack() { return this.cursor > 0; }
    get canStepForward() { return this.cursor < this.frames.length; }

    // Save what changed since the last call. Drops any frames that were rewound.
    save() {
        const { world: w, buffer } = this;
        let pending = 0;
        for (let c = 0; c < w.chunkCount; c++) pending += w.changed[c];
        const flew = w.flying.version !== this.flyingVersion;
        const same = w.jets === this.kept.jets && w.sparks === this.kept.sparks && w.clash.version === this.clashVersion;
        if (pending === 0 && !flew && same) return;

        if (this.cursor < this.frames.length) {
            while (this.frames.length > this.cursor) this.flyingBytes -= flyingBytes(this.frames.pop());
            const last = this.frames[this.cursor - 1];
            this.writeAt = last ? last.start + last.count * RECORD : 0;
        }
        const need = pending * RECORD;
        if (this.writeAt + need > buffer.length) {
            // Back to the start: everything after this point is the oldest data.
            while (this.frames.length && this.frames[0].start >= this.writeAt) this.dropOldest();
            this.writeAt = 0;
        }
        const start = this.writeAt, end = start + need;
        while (this.frames.length && this.frames[0].start < end &&
            this.frames[0].start + this.frames[0].count * RECORD > start) this.dropOldest();

        const count = this.scan(start);
        const before = this.flying;
        if (flew) {
            this.flying = w.flying.save();
            this.flyingVersion = w.flying.version;
        }
        if (count > 0 || before !== this.flying || !same) {
            const frame = { start, count, before, after: this.flying, was: this.kept, is: { jets: w.jets, sparks: w.sparks, clash: w.clash.save() } };
            this.kept = frame.is;
            this.clashVersion = w.clash.version;
            this.frames.push(frame);
            this.flyingBytes += flyingBytes(frame);
            this.writeAt = start + count * RECORD;
        }
        while (this.frames.length > MAX_FRAMES || (this.flyingBytes > MAX_FLYING_BYTES && this.frames.length > 1)) this.dropOldest();
        this.cursor = this.frames.length;
    }

    dropOldest() { this.flyingBytes -= flyingBytes(this.frames.shift()); }

    // Compare changed chunks with the shown scene. Returns how many differ.
    scan(start) {
        const { world: w, buffer } = this, { changed, copied, chunksX } = w;
        let at = start, count = 0;
        for (let first = 0; first < w.chunkCount; first += chunksX) {
            let pending = 0;
            for (let c = first; c < first + chunksX; c++) pending += changed[c];
            if (pending === 0) continue;
            const fast = this.wasm !== null && pending >= FEW;
            if (fast) this.bringIn(first / chunksX);
            for (let c = first; c < first + chunksX; c++) {
                if (!changed[c]) continue;
                changed[c] = copied[c] = 0;
                const whole = (c + 1 - first) * CHUNK <= w.width; // the last column can be cut off
                if ((fast && whole ? this.saveFast(c, at) : this.saveSlowly(c, at)) === 0) continue;
                buffer[at] = c;
                at += RECORD;
                count++;
            }
        }
        return count;
    }

    // Copy a row of chunks to where save.c can reach it.
    bringIn(cy) {
        const w = this.world, from = cy * CHUNK * w.width, to = Math.min(w.size, from + CHUNK * w.width);
        for (const { name, view } of this.incoming) view.set(w[name].subarray(from, to));
    }

    // Both write what changed in a chunk to a record, and return 0 when nothing did.
    saveFast(c, at) {
        const { world: w, shown, shownTemps, buffer, halves } = this, [temp, life, cells, shade, vy] = this.incoming;
        const x0 = (c % w.chunksX) * CHUNK, y0 = ((c / w.chunksX) | 0) * CHUNK, k = c * CHUNK_CELLS;
        return this.wasm.save(Math.min(CHUNK, w.height - y0), w.width,
            cells.view.byteOffset + x0, shade.view.byteOffset + x0, vy.view.byteOffset + x0, life.view.byteOffset + x0 * 2, temp.view.byteOffset + x0 * 4,
            shown.byteOffset + k * 4, shownTemps.byteOffset + k * 2, buffer.byteOffset + (at + 1) * 4, halves.byteOffset + tempsOf(at) * 2);
    }

    saveSlowly(c, at) {
        const { world: w, shown, shownTemps, buffer, halves } = this;
        const x0 = (c % w.chunksX) * CHUNK, y0 = ((c / w.chunksX) | 0) * CHUNK;
        const x1 = Math.min(w.width, x0 + CHUNK), y1 = Math.min(w.height, y0 + CHUNK);
        let differs = 0;
        for (let y = y0; y < y1; y++) {
            let k = c * CHUNK_CELLS + (y - y0) * CHUNK;
            let out = at + 1 + (y - y0) * CHUNK, outTemp = tempsOf(at) + (y - y0) * CHUNK;
            for (let i = y * w.width + x0, end = y * w.width + x1; i < end; i++, k++, out++, outTemp++) {
                const now = w.packCell(i), degrees = packTemp(w.temp[i]);
                const delta = shown[k] ^ now, warmer = shownTemps[k] ^ degrees;
                differs |= delta | warmer;
                shown[k] = now;
                shownTemps[k] = degrees;
                buffer[out] = delta;
                halves[outTemp] = warmer;
            }
        }
        return differs;
    }

    stepBack() {
        this.save(); // keep edits made while paused
        if (!this.canStepBack) return false;
        if (!this.canStepForward) this.settleTemps();
        const frame = this.frames[--this.cursor];
        this.apply(frame, frame.before, frame.was);
        return true;
    }

    stepForward() {
        this.save();
        if (!this.canStepForward) return false;
        const frame = this.frames[this.cursor++];
        this.apply(frame, frame.after, frame.is);
        return true;
    }

    // Heat moves on without a new frame every time, so go back to what was saved last.
    settleTemps() {
        const { world: w, shownTemps } = this;
        for (let i = 0; i < w.size; i++) {
            const x = i % w.width, y = (i / w.width) | 0;
            const c = (y >> CHUNK_BITS) * w.chunksX + (x >> CHUNK_BITS);
            if (w.warm[c]) w.temp[i] = unpackTemp(shownTemps[c * CHUNK_CELLS + (y % CHUNK) * CHUNK + x % CHUNK]);
        }
    }

    apply(frame, flying, kept) {
        const { world: w, shown, shownTemps, buffer, halves } = this, { temp } = w;
        w.flying.load(flying);
        this.kept = kept;
        w.jets = kept.jets; // after that, because they make room for it
        w.sparks = kept.sparks;
        w.clash.load(kept.clash);
        this.clashVersion = w.clash.version;
        w.uncharge();
        this.flying = flying;
        this.flyingVersion = w.flying.version;
        for (let r = 0; r < frame.count; r++) {
            const at = frame.start + r * RECORD, c = buffer[at];
            const x0 = (c % w.chunksX) * CHUNK, y0 = ((c / w.chunksX) | 0) * CHUNK;
            const x1 = Math.min(w.width, x0 + CHUNK), y1 = Math.min(w.height, y0 + CHUNK);
            for (let y = y0; y < y1; y++) {
                let k = c * CHUNK_CELLS + (y - y0) * CHUNK;
                let from = at + 1 + (y - y0) * CHUNK, fromTemp = tempsOf(at) + (y - y0) * CHUNK;
                for (let i = y * w.width + x0, end = y * w.width + x1; i < end; i++, k++, from++, fromTemp++) {
                    const delta = buffer[from], warmer = halves[fromTemp];
                    if (delta !== 0) w.unpackCell(i, shown[k] ^= delta);
                    if (warmer !== 0) temp[i] = unpackTemp(shownTemps[k] ^= warmer);
                }
            }
            w.takeStock(c);
            w.redraw[c] = 1;
        }
        w.nextAwake.fill(1); // everything may move again from here
        w.warm.fill(1);
    }
}
