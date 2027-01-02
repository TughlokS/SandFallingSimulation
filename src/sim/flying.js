// Particles that were shot or thrown. They fly free of the grid, at any speed and
// angle, and go back into it when they land. All of them live in one flat array.

import { START, TYPE } from '../elements.js';

// Where each value sits in a particle's slot.
export const X = 0, Y = 1, VX = 2, VY = 3; // cells, and cells per tick
export const PX = 4, PY = 5;   // position one tick ago, for drawing the streak
export const POWER = 6;        // share of its strength left after going through things
export const KIND = 7;         // element id, plus the marks below
export const SHADE = 8, LIFE = 9; // carried over to and from the grid
export const FUSE = 10;        // ticks left in flight
export const PATH = 11;        // cells flown so far
export const TEMP = 12;        // its temperature
export const SLOT = 13;

// Light uses two of them for itself: LIFE for the joules it carries at full strength, and
// SHADE for what it is doing (one of the four below) plus, as a fraction, the angle between
// two rays of its jet in radians, or 0 for loose light. Drawing needs that, see streaks.js.
export const SHINES = 0, LANDED = 1, LEFT = 2, LAMP = 3; // flies, hit something, left the picture, or stands where the brush is

export const DUST = 32;  // only for show: vanishes when it lands
export const BOLT = TYPE.ELECTRIC | DUST; // a piece of lightning, from PX, PY to X, Y
export const ARC = 0, BEAM = 1, BURSTS = 2; // the SHADE of a bolt: thin, straight and thick, or that with a flash at its end
export const GROWS = 6, FADES = 6; // ticks a bolt takes to get to its end, and to go out after that. LIFE is how far along it a piece is, 0 to 1
export const SPENT = 64; // already landed, drawn once more so its streak reaches the wall

// At most this many at once, and more for each jet that fires by itself. Without that, four
// strong ones would leave nothing for the others, for lightning and for explosions.
const USUAL = 6000, FOR_A_JET = 3000, MAX_FLYING = USUAL + 4 * FOR_A_JET;
export const FLYING_BYTES = MAX_FLYING * SLOT * 4;

export class Flying {
    // memory: see World. count holds how many there are, and room how many there can be.
    constructor(memory, count, room) {
        this.data = memory.take(Float32Array, MAX_FLYING * SLOT);
        this.count = count;
        this.room = room;
        this.lights = 0; // how many of them are light, counted in every tick
        this.version = 0; // goes up whenever anything changes
    }

    get n() { return this.count[0]; }
    set n(n) { this.count[0] = n; }

    get most() { return this.room[0]; }

    // After a jet was locked or stopped, and in every tick. What a stopped one left in the air takes
    // no room from the next.
    makeRoom(jets) {
        const usual = USUAL + jets * FOR_A_JET;
        this.room[0] = this.n > usual ? Math.min(MAX_FLYING, this.n + FOR_A_JET) : usual;
    }

    get full() { return this.n >= this.most; }

    // Returns the slot of the new particle, or -1 when there is no room.
    add(x, y, vx, vy, kind, shade, life, fuse, temp = START[kind & 31]) {
        const place = Atomics.add(this.count, 0, 1), p = place * SLOT, d = this.data; // two cores may add at once
        if (place >= this.most) { Atomics.sub(this.count, 0, 1); return -1; }
        d[p + X] = d[p + PX] = x;
        d[p + Y] = d[p + PY] = y;
        d[p + VX] = vx;
        d[p + VY] = vy;
        d[p + POWER] = 1;
        d[p + KIND] = kind;
        d[p + SHADE] = shade;
        d[p + LIFE] = life;
        d[p + FUSE] = fuse;
        d[p + PATH] = 0;
        d[p + TEMP] = temp;
        this.version++;
        return p;
    }

    // The last particle takes the free slot.
    remove(p) {
        const last = --this.n * SLOT;
        if (p !== last) this.data.copyWithin(p, last, last + SLOT);
    }

    clear() {
        if (this.n > 0) this.version++;
        this.n = this.lights = 0;
    }

    // null when nothing is flying.
    save() { return this.n === 0 ? null : this.data.slice(0, this.n * SLOT); }

    load(saved, drop = 0) {
        this.n = saved === null ? 0 : saved.length / SLOT;
        if (saved) this.data.set(saved);
        if (drop) for (let p = 0; p < this.n * SLOT; p += SLOT) { this.data[p + Y] += drop; this.data[p + PY] += drop; }
        this.version++;
    }
}
