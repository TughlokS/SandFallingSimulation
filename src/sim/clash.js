// Jets that meet, as a part of the scene: World.clash. It knows which jet every drop comes from,
// and where the jets meet. What happens there is worked out in referee.js and clash-power.js.
//
// Each jet has a seat as long as it is there, and its drops leave each other alone. While it
// fires, it has a run. With another material, or after a jump to another angle, a new run starts
// on the same seat. The old one fades: it ends when its last drops have flown as far as a stream
// gets. A seat has one that fires and one that fades at most.
//
// Every drop in the air carries a mark (MARK in flying.js): the number of its run, plus 256 times
// a bit for each seat whose jet it has met. 0 is for all that belongs to no jet. When a run ends,
// its drops lose their mark, so there is never a mark without a run.

import { MARK, SLOT } from './flying.js';
import { cardOf } from './clash-power.js';
import { traceLine, judge, glide, lastsFor } from './referee.js';
import { placeOf } from '../locked-jets.js';

const SEATS = 7;         // four locked jets, the one at the mouse, and two that have just stopped
const NUMBERS = 255;     // of runs
const JUMPS = 10 * Math.PI / 180; // a jet that turns more than this in one tick starts a new run

export class Clash {
    constructor(world) {
        this.world = world;
        // { number, seat, jet, card, age, stopped, firedIn, owed }: age and stopped are ticks since it
        // started and since it stopped, or null while it fires. jet is a locked one, or like one.
        // firedIn is the step in which it last did, and owed the part of a drop it still gets, see drops.
        this.runs = [];
        this.places = [];    // where jets meet now, see judge. Nothing ever writes to one
        this.lastNumber = 0;
        this.share = 1;      // see fairShare
        this.version = 0;    // goes up whenever anything changes
    }

    // --- Seats ---

    // For a jet that isn't locked yet. When all are taken, the drops of the jet that stopped first
    // lose their mark and fly on without a clash.
    takeSeat() {
        const held = new Set(this.world.jets.map(({ seat }) => seat));
        let best = 0, longest = -1;
        for (let seat = 0; seat < SEATS; seat++) {
            if (held.has(seat)) continue;
            const stopped = Math.min(Infinity, ...this.runs.filter(run => run.seat === seat).map(run => run.stopped ?? 0));
            if (stopped > longest) { best = seat; longest = stopped; }
        }
        for (const run of this.runs.filter(({ seat }) => seat === best)) this.end(run);
        this.remark(mark => mark & ~(256 << best)); // nobody has met the new one
        return best;
    }
    // The same one again, unless a locked jet has it.
    seatFor(seat) { return seat === undefined || this.world.jets.some(jet => jet.seat === seat) ? this.takeSeat() : seat; }

    // --- Runs ---

    firing(seat) { return this.runs.find(run => run.seat === seat && run.stopped === null); }

    // A jet fires in this step, which covers some ticks. Returns its run. Those that are
    // not called here have stopped.
    fire(seat, jet, ticks) {
        let run = this.firing(seat);
        if (!run || run.jet.type !== jet.type || turnBetween(run.jet.angle, jet.angle) > JUMPS * ticks) run = this.startRun(seat, jet);
        else if (run.jet !== jet) { run.jet = jet; run.card = cardOf(jet.type, jet.force, jet.spread); }
        run.firedIn = this.world.steps;
        return run;
    }

    startRun(seat, jet) {
        this.stopRun(seat);
        do this.lastNumber = this.lastNumber % NUMBERS + 1; while (this.runs.some(({ number }) => number === this.lastNumber));
        const run = { number: this.lastNumber, seat, jet, card: cardOf(jet.type, jet.force, jet.spread), age: 0, stopped: null, firedIn: -1, owed: 0 };
        this.runs.push(run);
        return run;
    }

    stopRun(seat) {
        const run = this.firing(seat);
        if (!run) return;
        const older = this.runs.find(other => other.seat === seat && other !== run);
        if (older) this.end(older);
        run.stopped = 0;
    }

    end(run) {
        this.runs = this.runs.filter(other => other !== run);
        this.remark(mark => (mark & 255) === run.number ? 0 : mark);
    }
    remark(change) {
        const { flying } = this.world, { data: d, n } = flying;
        for (let at = MARK; at < n * SLOT; at += SLOT) if (d[at] !== 0) d[at] = change(d[at]);
        flying.version++;
        this.version++;
    }

    // --- Every tick, before anything flies ---

    tick() {
        if (this.runs.length === 0) return;
        const w = this.world;
        this.version++;
        for (const run of this.runs) {
            run.age++;
            if (run.stopped === null && run.firedIn !== w.steps) this.stopRun(run.seat);
            if (run.stopped !== null && ++run.stopped > lastsFor(run.jet.type)) this.end(run);
        }
        // Lightning and light push nothing, so they don't count yet.
        const meet = this.runs.filter(({ stopped, card }) => stopped === null && card.push > 0);
        this.places = meet.length < 2 ? [] : glide(this.places, judge(meet.map(({ seat, jet, card, age }) => {
            const { x, y } = placeOf(jet, w);
            return { seat, card, age, ...traceLine(w, x, y, Math.cos(jet.angle), Math.sin(jet.angle), card, age) };
        }), w));
    }

    // --- When the sky is full ---

    // The share of its drops that each jet may fire now, when all of them together want this many.
    // It is the same for all, so none gains from going first. One that is alone just fills it up.
    fairShare(wanted) {
        const { flying: { most, n }, steps } = this.world, many = this.runs.reduce((sum, { firedIn }) => firedIn === steps ? sum + 1 : sum, 0);
        // One place less for each jet, because their drops are rounded on their own.
        return this.share = many < 2 ? 1 : Math.min(1, Math.max(0, most - n - many) / wanted);
    }

    // How many drops a jet with this mark fires now.
    drops(mark, flow) {
        if (this.share === 1) return Math.floor(flow + this.world.rand());
        const run = this.runs.find(({ number }) => number === mark), all = run.owed + flow * this.share, drops = Math.floor(all);
        run.owed = all - drops;
        return drops;
    }

    // --- As a part of the scene ---

    // null when there is none. Nothing ever writes to what this returns.
    save() { return this.runs.length === 0 && this.places.length === 0 ? null : { runs: this.runs.map(run => ({ ...run })), places: this.places }; }

    load(saved) {
        this.runs = saved === null ? [] : saved.runs.map(run => ({ ...run }));
        this.places = saved === null ? [] : saved.places;
        this.version++;
    }

    clear() { this.load(null); }

    // Before the window goes to another part of the scene: ends the places that won't be in it.
    // Everything will move by dx and drop.
    leave(dx, drop, width, height) {
        this.places = this.places.filter(({ x, y }) => x + dx >= 0 && x + dx < width && y + drop >= 0 && y + drop < height);
    }
    // After that. Jets count from the edges of the scene, so only places have to move.
    move(dx, drop) {
        this.places = this.places.map(place => ({ ...place, x: place.x + dx, y: place.y + drop }));
        this.version++;
    }
}

// Between two angles, from 0 to half a circle.
function turnBetween(a, b) {
    const turn = Math.abs(a - b) % (2 * Math.PI);
    return Math.min(turn, 2 * Math.PI - turn);
}
