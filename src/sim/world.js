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
import { Flying } from './flying.js';

export const CHUNK_BITS = 5;
export const CHUNK = 1 << CHUNK_BITS;
const EDGE = CHUNK - 1;

export const MOST_LIT = 60000; // cells with a charge at once
const newFront = () => ({ cells: new Int32Array(MOST_LIT), strength: new Float32Array(MOST_LIT), count: 0 });

// History keeps temperatures as whole eighths of a degree.
export const packTemp = degrees => Math.round(degrees * 8);
export const unpackTemp = eighths => eighths / 8;

// Room for copying one chunk, see World.copyChunk.
const copy = new Int32Array(1 + CHUNK * CHUNK * 3 / 2 + CHUNK), copyRows = new Int32Array(CHUNK);
const copyPairs = new Int32Array(CHUNK * CHUNK / 2), copyTemps = new Int16Array(copyPairs.buffer);
const rowsAt = n => n + 1 + ((n + 1) >> 1); // where the bits start in a copy of n particles

export class World {
    constructor(width, height, seed = 123456789) {
        this.rng = seed | 0 || 1;
        this.steps = 0;
        this.ticks = 1;       // ticks covered by the current step
        this.sinking = [];    // cell << 5 | type, for what is in a liquid, see sinksOn in motion.js
        this.reacting = true; // whether this step runs reactions
        this.heatTick = 0;    // see heatPass in thermal.js
        this.soakTick = 0;    // see seep in soak.js
        // Units that don't make up a particle yet: water and oil that soaked in, water and
        // oil that came out again, and steam.
        this.taken = new Int32Array(2);
        this.given = new Int32Array(2);
        this.steamed = 0;
        this.torch = null;    // the fire brush while it is held: { x, y, size }
        this.liquidFlowed = false; // since the last check of pool edges
        this.flying = new Flying(); // everything in the air, see flying.js
        // Charge, see electric.js. It never lasts, so no copy of the scene holds any.
        this.lit = new Int32Array(MOST_LIT); // cells that have some
        this.litCount = 0;
        this.front = newFront();             // those it runs on from, and how strong it is there
        this.nextFront = newFront();
        this.allocate(width, height);
    }

    allocate(width, height) {
        this.width = width;
        this.height = height;
        this.size = width * height;
        this.cells = new Uint8Array(this.size);
        this.life = new Int16Array(this.size);
        this.shade = new Uint8Array(this.size);
        this.moved = new Uint8Array(this.size);
        this.vy = new Int8Array(this.size); // falling speed, see motion.js
        this.vx = new Int8Array(this.size); // sideways speed of liquids
        this.fed = new Uint8Array(this.size); // how well water feeds a damp cell, see soak.js
        this.temp = new Float32Array(this.size).fill(AMBIENT); // see the heat notes in elements.js
        this.charge = new Uint8Array(this.size); // ticks until a cell takes the next one

        this.chunksX = Math.ceil(width / CHUNK);
        this.chunksY = Math.ceil(height / CHUNK);
        this.chunkCount = this.chunksX * this.chunksY;
        this.awake = new Uint8Array(this.chunkCount);     // visited in this step
        this.nextAwake = new Uint8Array(this.chunkCount); // visited in the next step
        this.kinds = new Int32Array(this.chunkCount).fill(1 << TYPE.EMPTY); // what is in it, see above
        this.warm = new Uint8Array(this.chunkCount);      // holds something that is not at room temperature
        this.asked = new Uint8Array(this.chunkCount);     // a warm neighbor needs it to stay warm
        this.seeping = new Uint8Array(this.chunkCount);   // something in it soaks, drips, dries or burns
        this.heatRates = heatRatesFor(this.size);
        this.redraw = new Uint8Array(this.chunkCount).fill(1);  // cleared by the renderer
        this.glows = new Uint8Array(this.chunkCount);     // was drawn with something red hot in it
        this.changed = new Uint8Array(this.chunkCount).fill(1); // cleared by playback
        this.copied = new Uint8Array(this.chunkCount);    // same as in the last snapshot, or marked in one of changed, warm and nextAwake
        this.lastChunks = null;                           // what that one holds

        // Shared by the searches through connected cells, so they allocate nothing.
        this.visited = new Uint32Array(this.size);
        this.visitMark = 0;
        this.queue = new Int32Array(this.size);
    }

    // Fast xorshift random number, 0 <= n < 1.
    rand() {
        let t = this.rng;
        t ^= t << 13;
        t ^= t >>> 17;
        t ^= t << 5;
        this.rng = t;
        return (t >>> 0) / 4294967296;
    }

    wake(x, y) {
        const next = this.nextAwake, cx = this.chunksX;
        const c = (y >> CHUNK_BITS) * cx + (x >> CHUNK_BITS);
        next[c] = 1;
        const ex = x & EDGE, ey = y & EDGE;
        if (ex !== 0 && ex !== EDGE && ey !== 0 && ey !== EDGE) return;
        const dx = ex === 0 ? (x > 0 ? -1 : 0) : ex === EDGE && x < this.width - 1 ? 1 : 0;
        const dy = ey === 0 ? (y > 0 ? -cx : 0) : ey === EDGE && y < this.height - 1 ? cx : 0;
        next[c + dx] = 1;
        next[c + dy] = 1;
        next[c + dx + dy] = 1;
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

    addKind(x, y, type) { this.kinds[(y >> CHUNK_BITS) * this.chunksX + (x >> CHUNK_BITS)] |= 1 << type; }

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

    markWarm(x, y) { this.warm[(y >> CHUNK_BITS) * this.chunksX + (x >> CHUNK_BITS)] = 1; }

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
            this.nextAwake[(y >> CHUNK_BITS) * this.chunksX + (x >> CHUNK_BITS)] = 1;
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
        return { width: this.width, height: this.height, chunks, flying: this.flying.save() };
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

    // A snapshot of another size is lined up with the floor and the left edge.
    restore(snap) {
        this.cells.fill(TYPE.EMPTY);
        this.life.fill(0);
        this.temp.fill(AMBIENT);
        const { width, temp } = this, { chunks } = snap, chunksX = Math.ceil(snap.width / CHUNK);
        const drop = this.height - snap.height;
        this.flying.load(snap.flying, drop);
        this.uncharge();
        for (let c = 0; c < chunks.length; c++) {
            const chunk = chunks[c];
            if (chunk === null) continue;
            const x0 = (c % chunksX) * CHUNK, y0 = ((c / chunksX) | 0) * CHUNK;
            const across = Math.min(CHUNK, snap.width - x0), down = Math.min(CHUNK, snap.height - y0);
            const n = chunk[0], temps = new Int16Array(chunk.buffer, (n + 1) * 4, n), rows = rowsAt(n);
            for (let y = 0, k = 0; y < down; y++) {
                const filled = rows < chunk.length ? chunk[rows + y] : -1, end = y0 + y + drop < 0 ? 0 : width - x0;
                for (let x = 0, i = (y0 + y + drop) * width + x0; x < across; x++, i++) {
                    if ((filled >>> x & 1) === 0) continue;
                    k++;
                    if (x >= end) continue;
                    this.unpackCell(i, chunk[k]);
                    temp[i] = unpackTemp(temps[k - 1]);
                }
            }
        }
        for (let c = 0; c < this.chunkCount; c++) this.takeStock(c);
        this.warm.fill(1); // which chunks are warm is not saved, so look at all of them
        this.wakeAll();
    }

    // Would shrinking to this size cut off any particles?
    losesParticles(width, height) {
        const top = this.height - height;
        for (let y = 0; y < this.height; y++) {
            for (let x = y < top ? 0 : width; x < this.width; x++) {
                if (this.cells[y * this.width + x] !== TYPE.EMPTY) return true;
            }
        }
        return false;
    }

    resize(width, height) {
        const snap = this.snapshot();
        this.allocate(width, height);
        this.restore(snap);
    }
}
