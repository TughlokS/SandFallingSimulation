// Several cores for one world. The page's own thread, the lead, runs every step as always. For
// the big loops it calls in the others, works along with them, and goes on when all is done. So
// between two steps nobody else touches the world, and the rest of the game knows nothing of this.
//
// Moving goes from the bottom up, and what a grain does depends on what those just below it did
// before, and on what those just above it have not done yet. So the world can't be cut into upright
// stripes: sand along the edges would find fewer gaps, and packed sand falls a twentieth less far
// then. Here everyone takes a row of the world instead, and follows the one who does the row below,
// far enough behind that nothing in the two rows can reach each other:
//
//      row 3   ===>
//      row 2   =========>
//      row 1   ===============>
//
// So everything happens in the same order as with one core, and it also ends the same, whoever
// does what and however many they are. Only what flies off, soaks in or lights up with charge goes
// on lists and counters that all share, and there it is a matter of luck who comes first.
//
// All follow in the same direction, but every row still moves from left to right or from right to
// left by chance. One that goes against the others is done in pieces, cut where nobody competes
// for a gap, see canCut in step.js.
//
// This needs memory that threads share, which browsers only allow with two headers, see
// serve.py and _headers. Without them, and in narrow worlds, the game runs on one core.

import { CHUNK, World } from './world.js';
import { prepare, sweep, canCut, sinkOn } from './step.js';
import { heatRow } from './thermal.js';
import { seepRow } from './soak.js';
import { wakePoolEdges } from './liquid.js';

const BEHIND = 144;         // cells from one row to the next. Twice as far as anything gets to the side in a step: 64 cells, see PRESSURE_REACH in liquid.js, and a few before that
const PIECE = 32;           // cells to do before telling the row above, at least
const NARROWEST = 16;       // chunks in a row, for three rows at once
const MOST = 5;             // cores, unless someone asks for more in the address
const LEAST = 24;           // chunks with something to do. With fewer, calling the others takes longer than it saves
const STAYS_UP = 0.2;       // milliseconds a helper looks for more work before it goes to sleep
const MAKES_ROOM = 5;       // milliseconds a helper waits for a row before it sleeps for one. The page itself may not sleep
const GIVES_UP = 3000;      // milliseconds to wait for a helper that should be done

// What there is to do.
const PREPARE = 0, SWEEP = 1, SINK = 2, HEAT = 3, SEEP = 4, POOLS = 5;

// Places in the numbers that the lead and its helpers share. ROUND holds which round of work
// this is (16 bits), its number of jobs (8) and the next job to take (8). It is one number, so
// taking a job fails when the round is over, and nobody ever works by the orders of another one.
const LINE = 16;            // numbers in a cache line. What changes often has one of its own
const ROUND = 0, DONE = LINE, NEXT_ROW = 2 * LINE, HERE = 3 * LINE, FLOWED = HERE + 1, FAILED = HERE + 2;
const ORDERS = 4 * LINE, WORK = ORDERS, PART = ORDERS + 1, SEED = ORDERS + 2, TICKS = ORDERS + 3, REACTS = ORDERS + 4, SWAPPED = ORDERS + 5;
const ROWS = ORDERS + 6, ALONG = ORDERS + 7; // how many rows there are to do, and 1 when all go from left to right
const TORCH = ORDERS + 8, TORCH_X = ORDERS + 9, TORCH_Y = ORDERS + 10, TORCH_SIZE = ORDERS + 11;
const AT = 5 * LINE;        // from here on, a cache line for every row: how far it is, which row it is, and how much sinks in it
const WHICH = 1, SUNK = 2;
const placesFor = w => AT + w.height * LINE;
const OVER = -1;            // in ROUND: go home

// While waiting, let the other thread on the same core get on. Newer browsers have it.
const pause = Atomics.pause === undefined ? () => {} : () => Atomics.pause();

const jobsIn = round => round >>> 8 & 255, nextIn = round => round & 255;
const rowsOf = (w, first) => (w.chunksY - first + 1) >> 1; // every second row of chunks from this one on

// Random numbers for one job. They only depend on the world and the job, not on who does it.
function seedFor(seed, job) {
    let t = seed + Math.imul(job + 1, 0x9e3779b9) | 0;
    t = Math.imul(t ^ t >>> 16, 0x85ebca6b);
    t = Math.imul(t ^ t >>> 13, 0xc2b2ae35);
    return t ^ t >>> 16 || 1;
}

function work(w, orders, job) {
    const part = orders[PART];
    w.rng = seedFor(orders[SEED], job);
    w.liquidFlowed = false;
    switch (orders[WORK]) {
        case PREPARE: prepare(w, job * w.chunksX, (job + 1) * w.chunksX); break;
        case SWEEP: takeRows(w, orders, sweepAlong); break;
        case SINK: takeRows(w, orders, sinkAlong); break;
        case HEAT: heatRow(w, part, (part >> 1 & 1) + 2 * job); break;
        case SEEP: seepRow(w, part, (part >> 2) + 2 * job); break;
        case POOLS: wakePoolEdges(w, job * CHUNK, (job + 1) * CHUNK); break;
    }
    if (w.liquidFlowed) orders[FLOWED] = 1;
}

// --- Rows, each one behind the one below ---

// Whoever takes the next row begins as soon as the one below it, which someone has, is far enough.
function takeRows(w, orders, go) {
    for (;;) {
        const k = Atomics.add(orders, NEXT_ROW, 1);
        if (k >= orders[ROWS]) return;
        const line = AT + k * LINE, y = orders[line + WHICH];
        w.rng = seedFor(orders[SEED], y);
        try { go(w, orders, y, line, k === 0 ? 0 : line - LINE); }
        finally { Atomics.store(orders, line, w.width + BEHIND); } // even if it went wrong, or the others wait for ever
    }
}

// Wait until the row below is far enough for this one to go up to `to`, and return how far it is.
function follow(w, orders, below, to) {
    const enough = to + BEHIND;
    if (below === 0) return w.width + BEHIND;
    for (let looks = 1, since = 0; ; looks++) {
        const far = Atomics.load(orders, below);
        if (far >= enough) return far;
        pause();
        if (looks % 1024 !== 0) continue;
        const now = performance.now();
        if (since === 0) since = now;
        else if (now - since > GIVES_UP) throw new Error('A row never got done');
        // Whoever has that row was probably put aside for another program. Make room for them.
        else if (now - since > MAKES_ROOM && w.joins !== null) Atomics.wait(orders, below, far, 1);
    }
}

// from, to and far are counted from the side where all rows begin.
function sweepAlong(w, orders, y, line, below) {
    const { width } = w, along = orders[ALONG] === 1, forward = w.rand() < 0.5;
    const first = w.sinkAt = y * width;
    let far = 0;
    for (let from = 0, to; from < width; from = to) {
        to = Math.min(width, from + PIECE);
        if (far < to + BEHIND) far = follow(w, orders, below, to);
        if (forward !== along) while (to < width && !canCut(w, along ? to : width - to, y)) {
            to++;
            if (far < to + BEHIND) far = follow(w, orders, below, to);
        }
        sweep(w, y, y, along ? from : width - to, along ? to : width - from, forward ? 1 : -1);
        Atomics.store(orders, line, to);
    }
    orders[line + SUNK] = w.sinkAt - first;
    w.sinkAt = 0;
}

// The second tick of what sinks, in the same order. Pieces that went against the others are in
// there backwards, so it takes a look at how far on the rest of the list still begins.
let rest = new Int32Array(0);
function sinkAlong(w, orders, y, line, below) {
    const { width, sinking } = w, along = orders[ALONG] === 1, first = y * width, sunk = orders[line + SUNK];
    const placeOf = n => { const x = (sinking[first + n] >> 5) % width; return along ? x : width - 1 - x; };
    if (rest.length <= width) rest = new Int32Array(width + 1);
    rest[sunk] = width;
    for (let n = sunk - 1; n >= 0; n--) rest[n] = Math.min(rest[n + 1], placeOf(n));
    let far = 0;
    for (let n = 0; n < sunk;) {
        const from = n, end = Math.min(sunk, n + PIECE);
        let most = 0;
        for (; n < end; n++) most = Math.max(most, placeOf(n) + 1);
        if (far < most + BEHIND) far = follow(w, orders, below, most);
        sinkOn(w, first + from, first + n);
        Atomics.store(orders, line, rest[n]);
    }
}

// What a helper does all day: message is what Crew.enter sent. Returns when the lead sends it home.
export function help({ data: { width, height, common, grid, orders } }) {
    const w = new World(width, height, 1, true, { common, grid }), { firstAwake } = w, second = w.nextAwake;
    const torch = { x: 0, y: 0, size: 0 };
    let since = performance.now(), looks = 0;
    Atomics.add(orders, HERE, 1);
    for (;;) {
        const round = Atomics.load(orders, ROUND);
        if (round === OVER) return;
        if (nextIn(round) >= jobsIn(round)) {
            pause();
            if ((++looks & 31) === 0 && performance.now() - since > STAYS_UP) {
                Atomics.wait(orders, ROUND, round);
                since = performance.now();
            }
            continue;
        }
        w.ticks = orders[TICKS];
        w.reacting = orders[REACTS] === 1;
        w.hasCharge = w.litCount > 0;
        w.awake = orders[SWAPPED] === 1 ? second : firstAwake;
        w.nextAwake = orders[SWAPPED] === 1 ? firstAwake : second;
        w.putsOff = orders[WORK] === HEAT;
        torch.x = orders[TORCH_X];
        torch.y = orders[TORCH_Y];
        torch.size = orders[TORCH_SIZE];
        w.torch = orders[TORCH] === 1 ? torch : null;
        if (Atomics.compareExchange(orders, ROUND, round, round + 1) !== round) continue; // the orders may be old, too
        try { work(w, orders, nextIn(round)); } catch (error) {
            orders[FAILED] = 1;
            setTimeout(() => { throw error; }); // shows in the console
        }
        Atomics.add(orders, DONE, 1);
        since = performance.now();
    }
}

// How many cores to use. asked: from the address, or null. 1 where threads can't share memory.
export function coresFor(asked) {
    if (!globalThis.crossOriginIsolated) return 1;
    const has = navigator.hardwareConcurrency || 1;
    return asked > 0 ? Math.min(asked | 0, has) : Math.min(MOST, has >> 1); // the browser and other programs need some, too
}

export const browserHelper = () => new Worker(new URL('./crew-worker.js', import.meta.url), { type: 'module' });

export class Crew {
    // hire makes a worker that calls help with every message it gets. least: use the others from
    // this many busy chunks on.
    constructor(world, helpers, hire, least = LEAST) {
        this.world = world;
        this.helpers = helpers;
        this.hire = hire;
        this.least = least;
        this.workers = [];
        this.orders = null;
        this.round = 0;
        world.crew = this;
        this.enter();
    }

    // Start on a world that is new or has another size. Until the helpers are there, the lead works alone.
    enter() {
        this.leave();
        const w = this.world;
        if (w.chunksX < NARROWEST) return;
        this.orders = new Int32Array(new SharedArrayBuffer(placesFor(w) * 4));
        while (this.workers.length < this.helpers) this.workers.push(this.hire());
        const { width, height } = w, message = { width, height, common: w.common.buffer, grid: w.memory.buffer, orders: this.orders };
        for (const worker of this.workers) worker.postMessage(message);
    }

    leave() {
        if (this.orders === null) return;
        Atomics.store(this.orders, ROUND, OVER);
        Atomics.notify(this.orders, ROUND);
        this.orders = null;
    }

    // Everyone goes home for good, and the world goes on with one core.
    dismiss() {
        this.leave();
        for (const worker of this.workers) worker.terminate();
        this.workers.length = 0;
        this.world.crew = null;
    }

    get here() { return this.orders === null ? 0 : Atomics.load(this.orders, HERE); }

    pays(busyChunks) { return busyChunks >= this.least && busyChunks > 0 && this.here > 0; }

    // --- The big loops ---

    sweep() {
        const w = this.world, { orders } = this, { awake, chunksX, chunksY, height } = w;
        this.share(PREPARE, chunksY);
        if (this.orders === null) return; // a helper broke down, so the rest of this step is lost
        orders[ALONG] = w.rand() < 0.5 ? 1 : 0;
        let rows = 0;
        for (let cy = chunksY - 1; cy >= 0; cy--) {
            let busy = 0;
            for (let c = cy * chunksX, end = c + chunksX; c < end; c++) busy |= awake[c];
            if (busy !== 0) for (let y = Math.min(height, (cy + 1) * CHUNK) - 1; y >= cy * CHUNK; y--) this.line(rows++, y, 0);
        }
        this.inRows(SWEEP, rows);
        if (w.ticks === 1 || this.orders === null) return;
        let sinks = 0;
        for (let k = 0; k < rows; k++) {
            const line = AT + k * LINE, sunk = orders[line + SUNK];
            if (sunk > 0) this.line(sinks++, orders[line + WHICH], sunk);
        }
        this.inRows(SINK, sinks);
    }

    line(k, y, sunk) {
        const { orders } = this, line = AT + k * LINE;
        orders[line] = 0;
        orders[line + WHICH] = y;
        orders[line + SUNK] = sunk;
    }

    // A job is to take rows until there are none left. Who comes late finds nothing to do.
    inRows(what, rows) {
        this.orders[ROWS] = rows;
        this.orders[NEXT_ROW] = 0;
        if (rows > 0) this.share(what, this.workers.length + 1);
    }

    heat(tick) { this.share(HEAT, rowsOf(this.world, tick >> 1 & 1), tick); }
    seep(group) { this.share(SEEP, rowsOf(this.world, group >> 2), group); }
    wakePoolEdges() { this.share(POOLS, this.world.chunksY); }

    // One round: hand out the jobs, take some as well, and wait until all are done.
    share(what, jobs, part = 0) {
        const { world: w, orders } = this;
        if (jobs === 0 || orders === null) return;
        const { flying, torch } = w, flew = flying.n;
        orders[WORK] = what;
        orders[PART] = part;
        orders[SEED] = w.rand() * 4294967296;
        orders[TICKS] = w.ticks;
        orders[REACTS] = w.reacting ? 1 : 0;
        orders[SWAPPED] = w.awake === w.firstAwake ? 0 : 1;
        orders[TORCH] = torch === null ? 0 : 1;
        if (torch !== null) { orders[TORCH_X] = torch.x; orders[TORCH_Y] = torch.y; orders[TORCH_SIZE] = torch.size; }
        orders[FLOWED] = 0;
        Atomics.store(orders, DONE, 0);
        this.round = this.round + 1 & 0x7fff; // never negative, so never OVER
        Atomics.store(orders, ROUND, this.round << 16 | jobs << 8);
        Atomics.notify(orders, ROUND);

        const { rng, liquidFlowed } = w;
        let failed = null;
        w.putsOff = what === HEAT;
        for (;;) {
            const round = Atomics.load(orders, ROUND);
            if (nextIn(round) >= jobs) break;
            if (Atomics.compareExchange(orders, ROUND, round, round + 1) !== round) continue;
            try { work(w, orders, nextIn(round)); } catch (error) { failed = error; }
            Atomics.add(orders, DONE, 1);
        }
        const all = this.wait(jobs);
        w.putsOff = false;
        w.rng = rng;
        w.liquidFlowed = liquidFlowed || orders[FLOWED] === 1;
        if (flying.n !== flew) flying.version++;
        if (!all || orders[FAILED] === 1) this.dismiss(); // better slow than stuck
        if (failed !== null) throw failed;
    }

    // Returns false when a helper is stuck. A computer that slept for a while in here is not.
    wait(jobs) {
        const { orders } = this;
        let last = 0, waited = 0;
        for (let looks = 1; Atomics.load(orders, DONE) < jobs; looks++) {
            pause();
            if (looks % 4096 !== 0) continue;
            const now = performance.now();
            if (last !== 0) waited += Math.min(10, now - last);
            last = now;
            if (waited > GIVES_UP) return false;
        }
        return true;
    }
}
