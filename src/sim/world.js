// The grid and everything needed to keep track of what changed in it.
//
// The grid is split into 32x32 chunks. Any change wakes the chunk it is in, and
// the neighbor chunk when it is on the edge. A step only visits awake chunks, so
// a pile that has come to rest costs nothing.
//
// World.kinds says which materials are in a chunk, so nothing has to look for what isn't
// there. It has a bit for each: 1 << type. It never leaves anything out, but may still
// hold what is gone. Every write to cells has to add to it, see addKind.

import { TYPE, LIFE_MIN, LIFE_RANGE, SHADES, AMBIENT, START, CAP, LOW, HIGH, POROUS, isDamp, heatRatesFor } from '../elements.js';
import { CHUNK, CHUNK_BITS, packTemp, unpackTemp } from './chunks.js';
import { NOTHING, putOut, bringIn, moveAir } from './outside.js';
import { Flying, FLYING_BYTES } from './flying.js';
import { Clash } from './clash.js';

export { CHUNK, CHUNK_BITS, packTemp, unpackTemp };
const EDGE = CHUNK - 1;

const CRACK_CELLS = 1024; // room for the longest crack that anything but a hit makes, see shatter in glass.js

export const MOST_LIT = 60000; // cells with a charge at once

// Numbers that all cores share, by their place in World.counts.
export const LIT_COUNT = 0, TURN = 1, FRONT = 2, FLYING = 4, MARK = 5, LATE = 6, ROOM = 7;
const TAKEN = 8, GIVEN = 10, STEAMED = 12, COUNTS = 16;

// Where the arrays of a world come from. Several cores can only work on shared memory, so
// there all of them are cut from one piece, each from a cache line of its own.
class Memory {
    constructor(bytes, shared, buffer) {
        this.buffer = buffer ?? (shared ? new SharedArrayBuffer(bytes) : null);
        this.at = 0;
    }

    take(Type, count) {
        if (this.buffer === null) return new Type(count);
        const view = new Type(this.buffer, this.at, count);
        this.at += (view.byteLength + 63) & ~63;
        return view;
    }
}
const ARRAYS = 32; // more than there are in either piece
const BYTES_PER_CELL = 21, BYTES_PER_CHUNK = 16;

// The cells that a charge runs on from.
class Front {
    constructor(memory, counts, counter) {
        this.cells = memory.take(Int32Array, MOST_LIT);
        this.strength = memory.take(Float32Array, MOST_LIT);
        this.counts = counts;
        this.counter = counter; // place of its length in World.counts
    }
    get count() { return this.counts[this.counter]; }
    set count(n) { this.counts[this.counter] = n; }
}

// Room for copying one chunk, see World.copyChunk.
const copy = new Int32Array(1 + CHUNK * CHUNK * 3 / 2 + CHUNK), copyRows = new Int32Array(CHUNK);
const copyPairs = new Int32Array(CHUNK * CHUNK / 2), copyTemps = new Int16Array(copyPairs.buffer);
const rowsAt = n => n + 1 + ((n + 1) >> 1); // where the bits start in a copy of n particles

export class World {
    // shared: other cores can work on it too, see crew.js. joins: the memory of a world on
    // another core, to work on that one instead of making a new one.
    constructor(width, height, seed = 123456789, shared = false, joins = null) {
        this.shared = shared;
        this.joins = joins;
        this.crew = null;     // the other cores that help, see crew.js
        this.rng = seed | 0 || 1;
        this.steps = 0;
        this.struck = [];      // the last strikes and blasts of lightning, see strikeDown and mayBlast
        this.ticks = 1;       // ticks covered by the current step
        this.sinkAt = 0;      // the next free place in World.sinking
        this.reacting = true; // whether this step runs reactions
        this.heatTick = 0;    // see heatPass in thermal.js
        this.soakTick = 0;    // see seep in soak.js
        // Units that don't make up a particle yet: water and oil that soaked in, water and
        // oil that came out again, and steam.
        const memory = this.common = new Memory(ARRAYS * 64 + COUNTS * 4 + FLYING_BYTES + MOST_LIT * 20, shared, joins?.common);
        this.counts = memory.take(Int32Array, COUNTS);
        this.taken = this.counts.subarray(TAKEN, TAKEN + 2);
        this.given = this.counts.subarray(GIVEN, GIVEN + 2);
        this.steamed = this.counts.subarray(STEAMED, STEAMED + 1);
        this.torch = null;    // the fire brush while it is held: { x, y, size }
        this.liquidFlowed = false; // since the last check of pool edges
        this.flying = new Flying(memory, this.counts.subarray(FLYING, FLYING + 1), this.counts.subarray(ROOM, ROOM + 1)); // everything in the air, see flying.js
        this.locked = [];     // see jets
        this.left = 0;        // how far the window is from the left edge of the scene, see show
        this.wide = width;    // how wide the scene is, with what is beside the window
        this.outside = NOTHING; // that, see outside.js
        this.sparks = [];     // lightning that waits for time to go on, see sparks.js
        this.clash = new Clash(this); // jets that meet, see clash.js. Only the page's thread uses it
        if (joins === null) this.flying.makeRoom(0);
        // Charge, see electric.js. It never lasts, so no copy of the scene holds any.
        this.lit = memory.take(Int32Array, MOST_LIT); // cells that have some
        this.fronts = [new Front(memory, this.counts, FRONT), new Front(memory, this.counts, FRONT + 1)];
        this.hasCharge = false; // litCount > 0. Every bot asks, so it has to be quick
        this.putsOff = false; // see putOff
        this.allocate(width, height);
    }

    allocate(width, height) {
        this.width = width;
        this.height = height;
        this.size = width * height;
        const chunks = Math.ceil(width / CHUNK) * Math.ceil(height / CHUNK);
        const memory = this.memory = new Memory(this.size * BYTES_PER_CELL + chunks * BYTES_PER_CHUNK + ARRAYS * 64, this.shared, this.joins?.grid);
        this.cells = memory.take(Uint8Array, this.size);
        this.life = memory.take(Int16Array, this.size);
        this.shade = memory.take(Uint8Array, this.size);
        this.moved = memory.take(Uint8Array, this.size);
        this.vy = memory.take(Int8Array, this.size); // falling speed, see motion.js
        this.vx = memory.take(Int8Array, this.size); // sideways speed of liquids
        this.fed = memory.take(Uint8Array, this.size); // how well water feeds a damp cell, see soak.js
        this.temp = memory.take(Float32Array, this.size); // see the heat notes in elements.js
        this.charge = memory.take(Uint8Array, this.size); // ticks until a cell takes the next one
        // cell << 5 | type, for what is in a liquid, see sinksOn in motion.js. While the cores
        // share out the heat, it holds what putOff leaves for later.
        this.sinking = memory.take(Int32Array, this.size);

        this.chunksX = Math.ceil(width / CHUNK);
        this.chunksY = Math.ceil(height / CHUNK);
        this.chunkCount = chunks;
        this.awake = memory.take(Uint8Array, chunks);     // visited in this step
        this.nextAwake = memory.take(Uint8Array, chunks); // visited in the next step
        this.firstAwake = this.awake;                     // the two swap places in every step, this tells which is which
        this.kinds = memory.take(Int32Array, chunks);     // what is in it, see above
        this.warm = memory.take(Uint8Array, chunks);      // holds something that is not at room temperature
        this.asked = memory.take(Uint8Array, chunks);     // a warm neighbor needs it to stay warm
        this.seeping = memory.take(Uint8Array, chunks);   // something in it soaks, drips, dries or burns
        this.heatRates = heatRatesFor(this.size);
        this.redraw = memory.take(Uint8Array, chunks);    // cleared by the renderer
        this.glows = memory.take(Uint8Array, chunks);     // was drawn with something red hot in it
        this.changed = memory.take(Uint8Array, chunks);   // cleared by playback
        this.copied = memory.take(Uint8Array, chunks);    // same as in the last snapshot, or marked in one of changed, warm and nextAwake
        this.lastChunks = null;                           // what that one holds

        // Shared by the searches through connected cells, so they allocate nothing.
        this.visited = memory.take(Uint32Array, this.size);
        if (this.joins !== null) {
            this.queue = new Int32Array(CRACK_CELLS); // the only search on other cores is for glass
            return;
        }
        this.queue = new Int32Array(this.size);
        this.temp.fill(AMBIENT);
        this.kinds.fill(1 << TYPE.EMPTY);
        this.redraw.fill(1);
        this.changed.fill(1);
        this.crew?.enter();
    }

    get litCount() { return this.counts[LIT_COUNT]; }
    set litCount(n) { this.counts[LIT_COUNT] = n; }

    // The jets that fire by themselves, see locked-jets.js. Only the page's thread has them.
    get jets() { return this.locked; }
    set jets(jets) { this.locked = jets; this.flying.makeRoom(jets.length); }

    // Where charge runs on from, and how strong it is there. The two take turns.
    get front() { return this.fronts[this.counts[TURN]]; }
    get nextFront() { return this.fronts[1 - this.counts[TURN]]; }

    // A new number for World.visited.
    nextMark() { return Atomics.add(this.counts, MARK, 1) + 1; }

    // Cores share out the heat by rows of chunks. What could reach into the rows of another
    // core waits until all are done. See catchUp in thermal.js.
    putOff(what) { this.sinking[Atomics.add(this.counts, LATE, 1)] = what; }

    // Fast xorshift random number, 0 <= n < 1.
    rand() {
        let t = this.rng;
        t ^= t << 13;
        t ^= t >>> 17;
        t ^= t << 5;
        this.rng = t;
        return (t >>> 0) / 4294967296;
    }

    // Things in chunk c go on in the next step. Writing what is already there would make other cores wait.
    stayAwake(c) { if (this.nextAwake[c] === 0) this.nextAwake[c] = 1; }

    wake(x, y) {
        const next = this.nextAwake, cx = this.chunksX;
        const c = (y >> CHUNK_BITS) * cx + (x >> CHUNK_BITS);
        if (next[c] === 0) next[c] = 1;
        const ex = x & EDGE, ey = y & EDGE;
        if (ex !== 0 && ex !== EDGE && ey !== 0 && ey !== EDGE) return;
        const dx = ex === 0 ? (x > 0 ? -1 : 0) : ex === EDGE && x < this.width - 1 ? 1 : 0;
        const dy = ey === 0 ? (y > 0 ? -cx : 0) : ey === EDGE && y < this.height - 1 ? cx : 0;
        if (next[c + dx] === 0) next[c + dx] = 1;
        if (next[c + dy] === 0) next[c + dy] = 1;
        if (next[c + dx + dy] === 0) next[c + dx + dy] = 1;
    }

    // The kinds in this cell's chunk c. At its edge also those in the chunks beside it, so
    // everything that touches the cell is in there.
    kindsAround(x, y, c) {
        const { kinds, chunksX: cx } = this, ex = x & EDGE, ey = y & EDGE;
        if (ex !== 0 && ex !== EDGE && ey !== 0 && ey !== EDGE) return kinds[c];
        const dx = ex === 0 ? (x > 0 ? -1 : 0) : ex === EDGE && x < this.width - 1 ? 1 : 0;
        const dy = ey === 0 ? (y > 0 ? -cx : 0) : ey === EDGE && y < this.height - 1 ? cx : 0;
        return kinds[c] | kinds[c + dx] | kinds[c + dy] | kinds[c + dx + dy];
    }

    addKind(x, y, type) {
        const c = (y >> CHUNK_BITS) * this.chunksX + (x >> CHUNK_BITS), kind = 1 << type;
        if ((this.kinds[c] & kind) !== 0) return;
        if (this.shared) Atomics.or(this.kinds, c, kind); // two cores may add to one chunk at once
        else this.kinds[c] |= kind;
    }

    // Look again what is in a chunk, to forget what is gone.
    takeStock(c) {
        const { cells, width } = this, x0 = (c % this.chunksX) * CHUNK, y0 = ((c / this.chunksX) | 0) * CHUNK;
        const across = Math.min(CHUNK, width - x0), y1 = Math.min(this.height, y0 + CHUNK);
        let found = 0;
        for (let y = y0; y < y1; y++) for (let i = y * width + x0, end = i + across; i < end; i++) found |= 1 << cells[i];
        this.kinds[c] = found;
    }

    wakeAll() {
        this.nextAwake.fill(1);
        this.markEdits();
    }

    markWarm(x, y) {
        const c = (y >> CHUNK_BITS) * this.chunksX + (x >> CHUNK_BITS);
        if (this.warm[c] === 0) this.warm[c] = 1;
    }

    // Edits made between steps have to reach the screen and the playback history.
    markEdits() {
        for (let c = 0; c < this.chunkCount; c++) {
            if (this.nextAwake[c]) this.redraw[c] = this.changed[c] = 1;
        }
    }

    // Swap two cells. Nothing is ever overwritten by a move.
    move(i, x, y, j, nx, ny) {
        const { cells, life, shade, moved, vx, vy, temp } = this;
        const type = cells[i], heat = life[i], tone = shade[i];
        cells[i] = cells[j]; life[i] = life[j]; shade[i] = shade[j];
        cells[j] = type; life[j] = heat; shade[j] = tone;
        const sx = vx[i], sy = vy[i];
        vx[i] = vx[j]; vy[i] = vy[j];
        vx[j] = sx; vy[j] = sy;
        const degrees = temp[i];
        if (degrees !== temp[j]) {
            temp[i] = temp[j]; temp[j] = degrees;
            this.markWarm(x, y);
            this.markWarm(nx, ny);
        }
        moved[i] = 1; moved[j] = 1;
        // Most moves stay inside one chunk and away from its edge, so only that one wakes.
        const crosses = ((x ^ nx) | (y ^ ny)) >> CHUNK_BITS !== 0;
        if (!crosses && ((x + 1) & EDGE) > 1 && ((y + 1) & EDGE) > 1 && ((nx + 1) & EDGE) > 1 && ((ny + 1) & EDGE) > 1) {
            const c = (y >> CHUNK_BITS) * this.chunksX + (x >> CHUNK_BITS);
            this.stayAwake(c);
            return;
        }
        if (crosses) {
            this.addKind(x, y, cells[i]);
            this.addKind(nx, ny, type);
        }
        this.wake(x, y);
        this.wake(nx, ny);
    }

    // Temperature of a cell, without the progress of melting or boiling. Nothing damp is
    // hotter than boiling water.
    seen(i) {
        const type = this.cells[i], damp = POROUS[type] === 1 && isDamp(this.life[i]);
        return Math.max(LOW[type], Math.min(damp ? 100 : HIGH[type], this.temp[i]));
    }

    // How hot a cell will be as another element. It keeps its temperature, or its heat
    // when the new element needs more to get as hot, so a change never adds any.
    tempAs(i, type) {
        const held = CAP[this.cells[i]], holds = CAP[type];
        if (held === 0) return START[type];
        const degrees = this.seen(i);
        return holds > held ? AMBIENT + (degrees - AMBIENT) * held / holds : degrees;
    }

    // Turn a cell into another element, with that element's starting life.
    set(i, x, y, type, degrees = this.tempAs(i, type)) {
        if (this.cells[i] === TYPE.EMPTY) this.shade[i] = this.rand() * SHADES;
        this.cells[i] = type;
        this.addKind(x, y, type);
        this.life[i] = LIFE_MIN[type] + this.rand() * LIFE_RANGE[type];
        this.vx[i] = this.vy[i] = 0;
        if (CAP[type] === 0) degrees = START[type]; // air, gas and flames never differ
        this.temp[i] = degrees;
        if (degrees !== AMBIENT) this.markWarm(x, y);
        this.moved[i] = 1;
        this.wake(x, y);
    }

    // Used by the drawing tools: a fresh particle, whatever was there before.
    paint(i, x, y, type) {
        this.set(i, x, y, type, START[type]);
        this.shade[i] = this.rand() * SHADES;
    }

    uncharge() {
        this.charge.fill(0);
        this.litCount = this.front.count = 0;
    }

    clear() {
        this.cells.fill(TYPE.EMPTY);
        this.kinds.fill(1 << TYPE.EMPTY);
        this.life.fill(0);
        this.vx.fill(0);
        this.vy.fill(0);
        this.temp.fill(AMBIENT);
        this.flying.clear();
        this.clash.clear();
        this.outside = NOTHING;
        this.left = 0;
        this.wide = this.width;
        this.jets = [];
        this.sparks = [];
        this.uncharge();
        this.wakeAll();
    }

    count(type) {
        let n = 0;
        for (let i = 0; i < this.size; i++) if (this.cells[i] === type) n++;
        return n;
    }

    // --- Snapshots ---

    // A particle as one 32-bit number: type (5 bits), shade (5), falling speed (7)
    // and life (15). Empty is always 0.
    packCell(i) {
        const type = this.cells[i];
        return type === TYPE.EMPTY ? 0 : type | (this.shade[i] << 5) | (this.vy[i] << 10) | (this.life[i] << 17);
    }

    unpackCell(i, value) {
        this.cells[i] = value & 31;
        this.shade[i] = (value >>> 5) & 31;
        this.vy[i] = (value >>> 10) & 127;
        this.vx[i] = 0;
        this.life[i] = value >> 17;
    }

    // The whole scene, chunk by chunk. A chunk that is still the same as in the last snapshot
    // is not copied again: both hold the same array, so nothing may ever write to one.
    snapshot() {
        const { chunkCount, lastChunks, changed, copied, warm, nextAwake } = this, chunks = new Array(chunkCount);
        for (let c = 0; c < chunkCount; c++) {
            const before = lastChunks?.[c];
            chunks[c] = lastChunks && copied[c] && !changed[c] && !warm[c] && !nextAwake[c] ? before : this.copyChunk(c, before);
        }
        copied.fill(1);
        this.lastChunks = chunks;
        return { width: this.width, height: this.height, chunks, flying: this.flying.save(), clash: this.clash.save(), jets: this.jets, sparks: this.sparks, left: this.left, wide: this.wide, outside: this.outside };
    }

    // null when the chunk is empty. Otherwise the number of particles, the packed particles row
    // by row, their temperatures two to a number, and, unless the chunk is full, 32 numbers with
    // a bit for each cell that has a particle.
    copyChunk(c, before) {
        const { cells, shade, vy, life, temp, width } = this;
        const x0 = (c % this.chunksX) * CHUNK, y0 = ((c / this.chunksX) | 0) * CHUNK;
        const across = Math.min(CHUNK, width - x0), down = Math.min(CHUNK, this.height - y0);
        let n = 0;
        for (let y = 0; y < CHUNK; y++) {
            let filled = 0;
            for (let x = 0, i = (y0 + y) * width + x0; y < down && x < across; x++, i++) {
                const type = cells[i];
                if (type === TYPE.EMPTY) continue;
                filled |= 1 << x;
                copyTemps[n] = packTemp(temp[i]);
                copy[++n] = type | (shade[i] << 5) | (vy[i] << 10) | (life[i] << 17);
            }
            copyRows[y] = filled;
        }
        if (n === 0) return null;
        copy[0] = n;
        if (n & 1) copyTemps[n] = 0;
        copy.set(copyPairs.subarray(0, (n + 1) >> 1), n + 1);
        let length = rowsAt(n);
        if (n < across * down) { copy.set(copyRows, length); length += CHUNK; }
        if (before?.length === length) {
            let k = 0;
            while (k < length && copy[k] === before[k]) k++;
            if (k === length) return before;
        }
        return copy.slice(0, length);
    }

    // The window goes back to where it was then, and to its size.
    restore(snap) {
        if (snap.width !== this.width || snap.height !== this.height) this.allocate(snap.width, snap.height);
        this.cells.fill(TYPE.EMPTY);
        this.life.fill(0);
        this.temp.fill(AMBIENT);
        const { width, temp, chunksX } = this, { chunks } = snap;
        this.left = snap.left;
        this.outside = snap.outside;
        this.wide = Math.max(this.wide, snap.wide);
        this.flying.load(snap.flying);
        this.clash.load(snap.clash);
        this.jets = snap.jets;
        this.sparks = snap.sparks;
        this.uncharge();
        for (let c = 0; c < chunks.length; c++) {
            const chunk = chunks[c];
            if (chunk === null) continue;
            const x0 = (c % chunksX) * CHUNK, y0 = ((c / chunksX) | 0) * CHUNK;
            const across = Math.min(CHUNK, width - x0), down = Math.min(CHUNK, this.height - y0);
            const n = chunk[0], temps = new Int16Array(chunk.buffer, (n + 1) * 4, n), rows = rowsAt(n);
            for (let y = 0, k = 0; y < down; y++) {
                const filled = rows < chunk.length ? chunk[rows + y] : -1;
                for (let x = 0, i = (y0 + y) * width + x0; x < across; x++, i++) {
                    if ((filled >>> x & 1) === 0) continue;
                    k++;
                    this.unpackCell(i, chunk[k]);
                    temp[i] = unpackTemp(temps[k - 1]);
                }
            }
        }
        this.lookAgain();
    }

    // After all cells changed.
    lookAgain() {
        for (let c = 0; c < this.chunkCount; c++) this.takeStock(c);
        this.warm.fill(1); // which chunks are warm is not saved, so look at all of them
        this.wakeAll();
    }

    // --- The window. Its edges are the walls, and what is beside or above it waits in World.outside ---

    // Move it, or change its size. The floor always stays at the bottom. Returns false when nothing changed.
    show(left, width, height) {
        const { left: from, height: high } = this, dx = from - left, drop = height - high;
        if (dx === 0 && drop === 0 && width === this.width) return false;
        this.clash.leave(dx, drop, width, height);
        if (drop === 0 && width === this.width && Math.abs(dx) < width) this.slide(dx);
        else {
            putOut(this, 0, this.width);
            this.allocate(width, height);
            this.left = left;
            bringIn(this, 0, width);
        }
        this.wide = Math.max(this.wide, left + width);
        moveAir(this, from, high);
        this.clash.move(dx, drop);
        // No new strikes may come too close to these, see World.struck
        this.struck = this.struck.map(([since, x, y, startX, startY, ...more]) => [since, x + dx, y + drop, startX + dx, startY + drop, ...more]);
        this.uncharge();
        this.lookAgain();
        return true;
    }

    // Everything goes this many cells to the right. What stays in the window keeps even its speed.
    slide(dx) {
        const { width, height, size } = this, x0 = dx > 0 ? 0 : width + dx, x1 = dx > 0 ? dx : width;
        if (dx > 0) putOut(this, width - dx, width); else putOut(this, 0, -dx);
        for (const values of [this.cells, this.life, this.shade, this.vy, this.vx, this.fed, this.temp]) {
            if (dx > 0) values.copyWithin(dx, 0, size - dx); else values.copyWithin(0, -dx, size);
            const empty = values === this.temp ? AMBIENT : 0;
            for (let y = 0; y < height; y++) values.fill(empty, y * width + x0, y * width + x1);
        }
        this.left -= dx;
        this.lastChunks = null;
        this.glows.fill(1);
        bringIn(this, x0, x1);
    }

    resize(width, height) { this.show(this.left, width, height); }
}
