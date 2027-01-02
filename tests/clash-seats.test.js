// Which jet a drop belongs to, and the clash as a part of the scene, see src/sim/clash.js. S1 to S6
// are the names of these checks in the plan for jets that meet. S1 also has single-jets-*.test.js.

import test from 'node:test';
import assert from 'node:assert/strict';
import { ELEMENTS, TYPE, BY_ID } from '../src/elements.js';
import { shoot } from '../src/sim/jet.js';
import { step } from '../src/sim/step.js';
import { packTemp } from '../src/sim/chunks.js';
import { judge } from '../src/sim/referee.js';
import { stamp } from '../src/input/tools.js';
import { X, KIND, MARK, SLOT, DUST } from '../src/sim/flying.js';
import { lockJet, changeJet, stopJet, stopJets, fireJets } from '../src/locked-jets.js';
import { UndoHistory } from '../src/history/undo.js';
import { Playback } from '../src/history/playback.js';
import { SETUPS, linesOf, numbers } from '../perf/clash-setups.js';
import { lookOf } from './single-jets.js';
import { make, box, run } from './helpers.js';

const { SAND, WATER, STONE, LAVA, OIL, GRAVEL, STEAM, GLASS, ELECTRIC, LIGHT } = TYPE;
const RAD = Math.PI / 180;
const jet = (more = {}) => ({ x: 40, up: 130, angle: 0, force: 0.7, type: WATER, spread: 0.5, ...more });
const tick = (w, ticks = 1, aimed = null) => { fireJets(w, ticks, aimed); step(w, ticks); };
const go = (w, n, ticks = 1) => { for (let t = 0; t < n; t += ticks) tick(w, ticks); };
const marks = w => Array.from({ length: w.flying.n }, (_, k) => w.flying.data[k * SLOT + MARK]);
const dropsOf = (w, { number }) => marks(w).filter(mark => (mark & 255) === number).length;
const live = w => w.clash.runs.filter(run => run.stopped === null), fading = w => w.clash.runs.filter(run => run.stopped !== null);

const aimedAt = (w, jet) => ({ jet, x: jet.x - w.left, y: w.height - jet.up, dx: Math.cos(jet.angle), dy: Math.sin(jet.angle) });
// The jet at the mouse, as the game fires it. Call the aim again to fire.
function aimFrom(w, first = {}) {
    let now = jet(first);
    const aim = (change = {}, ticks = 1) => {
        now = { ...now, ...change, seat: w.clash.seatFor(now.seat) };
        tick(w, ticks, aimedAt(w, now));
        return now;
    };
    return aim;
}

// A setup of jets that meet, all locked.
function clashing(name, seed = 7, order = jets => jets) {
    const { width, height, jets } = SETUPS[name], w = make(width, height, seed);
    for (const { y, ...rest } of order([...jets])) lockJet(w, { ...rest, up: height - y });
    return w;
}
// All that a scene is made of, with the clash. Copies keep temperatures in eighths of a degree.
const sceneOf = w => structuredClone({ cells: w.cells, temp: w.temp.map(packTemp), life: w.life, air: w.flying.save(), clash: w.clash.save(), jets: w.jets });

// What always has to be true: one jet on a seat, one run that fires on it and one that fades at
// most, and a mark on a drop only for a run that there is.
function checkSeats(w, where = '') {
    const { runs } = w.clash, seats = w.jets.map(({ seat }) => seat), numbers = runs.map(({ number }) => number);
    for (const seat of seats) assert.ok(Number.isInteger(seat) && seat >= 0 && seat < 7, `seat ${seat}, ${where}`);
    assert.equal(new Set(seats).size, seats.length, `two jets on one seat: ${seats}, ${where}`);
    for (const some of [live(w), fading(w)]) assert.equal(new Set(some.map(({ seat }) => seat)).size, some.length, `two runs on one seat, ${where}`);
    assert.equal(new Set(numbers).size, numbers.length, `two runs with one number: ${numbers}, ${where}`);
    for (const number of numbers) assert.ok(number >= 1 && number <= 255, `run ${number}, ${where}`);
    for (const mark of marks(w)) assert.ok(mark === 0 || numbers.includes(mark & 255), `mark ${mark}, but the runs are ${numbers}, ${where}`);
}

// --- S1: a jet that is alone ---

test('S1: the jet at the mouse flies like one that nobody knows, drop by drop', () => {
    for (const { id, key } of ELEMENTS.filter(e => e.shot)) for (const ticks of [1, 2]) {
        const [a, b] = [0, 1].map(() => { const w = make(300, 160, id + 3); box(w, 0, 140, 300, 20, STONE); box(w, 200, 100, 20, 40, SAND); return w; });
        const aim = aimFrom(a, { type: id, up: 90, angle: 0.3 });
        for (let t = 0; t < 120; t += ticks) {
            aim({}, ticks);
            for (let k = 0; k < ticks; k++) shoot(b, 40, 70, Math.cos(0.3), Math.sin(0.3), 0.7, id, 0.5, k > 0);
            step(b, ticks);
        }
        assert.equal(lookOf(a, SLOT), lookOf(b, SLOT), `${key}, ${ticks}`);
        assert.ok(marks(b).every(mark => mark === 0), key);
    }
});

test('S1: only drops of a jet have a mark, and none of what they throw up, bounce off or break', () => {
    const w = make(300, 200);
    box(w, 0, 180, 300, 20, STONE); box(w, 150, 120, 10, 60, GLASS);
    stamp(w, 250, 60, 10, WATER);
    lockJet(w, jet({ type: GRAVEL, force: 1, up: 80, spread: 0 }));
    let marked = 0, loose = 0;
    for (let t = 0; t < 120; t++) {
        tick(w);
        const d = w.flying.data;
        for (let p = 0; p < w.flying.n * SLOT; p += SLOT) {
            if (d[p + MARK] === 0) { loose++; continue; }
            marked++;
            assert.equal(d[p + KIND] & DUST, 0);
            assert.ok([GRAVEL, SAND].includes(d[p + KIND] & 31), 'gravel, or what it was ground down to');
            assert.ok(d[p + X] > 39, `a drop that came back has a mark at ${d[p + X]}`);
        }
    }
    assert.ok(marked > 100 && loose > 100, `${marked} and ${loose}`);
});

// --- S2: seats and runs ---

test('S2: a jet takes a seat and starts a run, and all its drops have that mark', () => {
    const w = make(600, 260), aim = aimFrom(w);
    const { seat } = aim();
    assert.equal(w.clash.runs.length, 1);
    const [one] = w.clash.runs;
    assert.deepEqual([one.seat, one.age, one.stopped], [seat, 1, null]);
    assert.ok(w.flying.n > 0);
    for (let t = 0; t < 5; t++) aim();
    assert.equal(one.age, 6);
    assert.ok(marks(w).every(mark => mark === one.number));
    aim({}, 2);
    assert.equal(one.age, 8, 'two ticks in one step');
    checkSeats(w);
});

test('S2: locking the jet at the mouse keeps its seat and its run', () => {
    const w = make(600, 260), aim = aimFrom(w);
    for (let t = 0; t < 9; t++) aim();
    const [one] = w.clash.runs, locked = lockJet(w, aim());
    for (let t = 0; t < 5; t++) tick(w);
    assert.equal(w.clash.runs.length, 1);
    assert.equal(w.clash.runs[0], one);
    assert.equal(locked.seat, one.seat);
    assert.equal(one.stopped, null);
    assert.equal(one.age, 15);
});

test('S2: a jet that is locked a moment after it was let go goes on on its seat, and what it fired before fades', () => {
    const w = make(900, 260), aim = aimFrom(w);
    aim();
    const last = aim(), [one] = w.clash.runs;
    go(w, 10);
    assert.equal(one.stopped, 10);
    assert.equal(lockJet(w, last).seat, last.seat);
    tick(w);
    assert.deepEqual(w.clash.runs.map(({ seat, stopped }) => [seat, stopped]), [[last.seat, 11], [last.seat, null]]);
    checkSeats(w);
});

test('S2: a stopped jet fades, its drops keep their mark as long as they can clash, and then its seat is free', () => {
    const w = make(3000, 260), { id, seat } = lockJet(w, jet({ type: STEAM, force: 1 }));
    go(w, 60);
    const [one] = w.clash.runs;
    stopJet(w, id);
    tick(w);
    assert.equal(one.stopped, 1);
    assert.ok(dropsOf(w, one) > 50);
    let ticks = 1;
    for (; w.clash.runs.length > 0; ticks++) { assert.ok(ticks < 200); assert.equal(one.seat, seat); tick(w); checkSeats(w); }
    const [least, most] = BY_ID[STEAM].shot.fuse;
    assert.ok(Math.abs(ticks - (least + most) / 2) <= 2, `${ticks} ticks`);
    assert.equal(w.clash.save(), null);
});

test('S2: drops that are still up after all that time have no mark any more', () => {
    const w = make(600, 6000), { id } = lockJet(w, jet({ x: 300, up: 5900, angle: Math.PI / 2, type: SAND, force: 0.1 }));
    go(w, 250);
    assert.ok(marks(w).every(mark => mark !== 0));
    stopJet(w, id);
    go(w, 190);
    assert.equal(w.clash.runs.length, 0);
    assert.ok(w.flying.n > 20);
    assert.ok(marks(w).every(mark => mark === 0));
});

test('S2: another material starts a new run on the same seat, and only the last one before it still fades', () => {
    const w = make(900, 260), aim = aimFrom(w), { seat } = aim();
    for (let t = 0; t < 30; t++) aim();
    const [water] = w.clash.runs;
    for (let t = 0; t < 5; t++) aim({ type: SAND });
    assert.deepEqual(w.clash.runs.map(r => [r.jet.type, r.seat, r.stopped === null]).sort(), [[SAND, seat, true], [WATER, seat, false]].sort());
    assert.ok(dropsOf(w, water) > 0);
    const [sand] = live(w);
    for (let t = 0; t < 5; t++) { aim({ type: LAVA }); checkSeats(w); }
    assert.ok(w.clash.runs.includes(sand) && !w.clash.runs.includes(water), 'the older one is gone');
    assert.equal(dropsOf(w, water), 0);
    assert.ok(dropsOf(w, sand) > 0);
    let left = 0;
    for (let p = 0; p < w.flying.n * SLOT; p += SLOT) if (w.flying.data[p + KIND] === WATER) { left++; assert.equal(w.flying.data[p + MARK], 0); }
    assert.ok(left > 0, 'its drops fly on');
});

test('S2: a jet that turns by 15 degrees at once starts a new run, and one that turns bit by bit doesn’t', () => {
    for (const ticks of [1, 2]) {
        const w = make(900, 260), { id, seat } = lockJet(w, jet());
        go(w, 20, ticks);
        const [one] = w.clash.runs;
        for (let n = 1; n <= 20; n++) { changeJet(w, id, { angle: (n > 10 ? 20 - n : n) * 8 * ticks * RAD, force: 0.7 + n / 100 }); tick(w, ticks); }
        assert.deepEqual(w.clash.runs, [one]);
        assert.equal(one.card.speed > 0 && one.jet.force, 0.7 + 20 / 100);
        changeJet(w, id, { angle: 15 * ticks * RAD });
        tick(w, ticks);
        assert.equal(w.clash.runs.length, 2);
        assert.deepEqual([live(w)[0].seat, fading(w)[0]], [seat, one]);
        assert.notEqual(live(w)[0].number, one.number);
    }
    // 179 and -179 degrees are close.
    const w = make(900, 260), { id } = lockJet(w, jet({ x: 800, angle: 179 * RAD }));
    tick(w); changeJet(w, id, { angle: -179 * RAD }); tick(w);
    assert.equal(w.clash.runs.length, 1);
});

test('S2: ten quick starts beside four locked jets: each gets a seat of its own, and the oldest drops lose their mark', () => {
    const w = make(1700, 260);
    for (let k = 0; k < 4; k++) lockJet(w, jet({ up: 40 + 50 * k }));
    go(w, 20);
    const before = [];
    for (let n = 0; n < 10; n++) {
        const aim = aimFrom(w, { x: 900, up: 20 + 20 * n, type: [SAND, OIL, LAVA][n % 3] });
        for (let t = 0; t < 4; t++) { const { seat } = aim(); checkSeats(w, `start ${n}`); assert.ok(!w.jets.some(one => one.seat === seat)); }
        before.push(w.clash.runs.find(run => run.stopped === null && run.jet.x === 900));
        assert.equal(live(w).length, 5);
        assert.ok(w.clash.runs.length <= 7);
    }
    // The last one and the two before it.
    assert.deepEqual(before.map(run => w.clash.runs.includes(run)), before.map((_, n) => n >= 7));
    before.forEach((run, n) => assert.equal(dropsOf(w, run) > 0, n >= 7, `start ${n}`));
});

test('S2: a jet on the seat of an older one can meet drops that met that one', () => {
    const w = make(3000, 260), a = lockJet(w, jet()), b = lockJet(w, jet({ up: 200 }));
    go(w, 3);
    stopJet(w, a.id);
    while (w.clash.runs.length > 1) tick(w);
    const d = w.flying.data, [{ number }] = w.clash.runs;
    for (let p = 0; p < w.flying.n * SLOT; p += SLOT) if (d[p + MARK] === number) d[p + MARK] += 256 * (1 << a.seat | 1 << b.seat);
    const c = lockJet(w, jet({ up: 60 })), met = marks(w).filter(mark => mark > 255);
    assert.equal(c.seat, a.seat);
    assert.ok(met.length > 50);
    for (const mark of met) assert.equal(mark, number + 256 * (1 << b.seat));
});

test('S2: whatever is started, locked, turned, stopped, cleared or taken back, no two jets share a seat', () => {
    for (let seed = 1; seed <= 6; seed++) {
        const rand = numbers(seed), w = make(500, 260, seed), undo = new UndoHistory(w), any = list => list[Math.floor(rand() * list.length)];
        let aim = null, aimed = null, starts = 0;
        const types = [WATER, SAND, LAVA, STEAM, ELECTRIC, LIGHT];
        for (let n = 0; n < 1500; n++) {
            const does = Math.floor(rand() * 30), one = any(w.jets);
            if (does === 0) { undo.record(); aim = aimFrom(w, { x: rand() * 500, up: rand() * 260, angle: rand() * 6, type: any(types) }); aimed = null; starts++; }
            else if (does === 1) { if (aimed) lockJet(w, aimed); aim = aimed = null; }
            else if (does === 2) aim = null; // and then aimed can still be locked for a moment
            else if (does === 3 && one) { undo.record(); stopJet(w, one.id); }
            else if (does === 4 && one) changeJet(w, one.id, { type: any(types) });
            else if (does === 5 && one) changeJet(w, one.id, { angle: one.angle + rand() });
            else if (does === 6) { aim = null; undo.undo(); }
            else if (does === 7) { aim = null; undo.redo(); }
            else if (does === 8 && rand() < 0.1) { undo.record(); w.clear(); aim = aimed = null; }
            else if (does === 9) w.show(Math.floor(rand() * 100), 400 + Math.floor(rand() * 100), 260);
            const ticks = 1 + Math.floor(rand() * 2);
            if (aim) aimed = aim({}, ticks); else tick(w, ticks);
            checkSeats(w, `seed ${seed}, ${n}`);
        }
        assert.ok(starts > 30 && w.clash.version > 1000);
    }
});

// --- S3: the clash is a part of the scene ---

const NAMES = ['lava against water', 'lava with two waters', 'four jets in one point'];

test('S3: undo and redo bring back the clash as it was', () => {
    for (const name of NAMES) {
        const w = clashing(name), undo = new UndoHistory(w);
        go(w, 90);
        assert.equal(w.clash.places.length, 1, name);
        const first = sceneOf(w);
        undo.record();
        box(w, 240, 100, 20, 60, STONE); // right through it
        go(w, 30);
        const second = sceneOf(w);
        assert.notDeepEqual(second.clash, first.clash);
        for (let round = 0; round < 2; round++) {
            undo.undo(); assert.deepEqual(sceneOf(w), first);
            undo.redo(); assert.deepEqual(sceneOf(w), second);
        }
        undo.undo();
        go(w, 30);
        assert.equal(w.clash.places.length, 1, 'and goes on');
        checkSeats(w, name);
    }
});

test('S3: a copy of the scene stays as it was while the clash goes on', () => {
    const w = clashing('lava against water');
    go(w, 60);
    const copy = w.snapshot(), before = structuredClone(copy.clash);
    assert.ok(before.runs.length === 2 && before.places.length === 1);
    changeJet(w, w.jets[0].id, { force: 0.4 });
    go(w, 60);
    assert.deepEqual(copy.clash, before);
    w.restore(copy);
    go(w, 20);
    assert.deepEqual(copy.clash, before, 'also after it came back');
});

test('S3: stopping all jets and then undo lets the clash go on', () => {
    const w = clashing('four jets in one point'), undo = new UndoHistory(w);
    go(w, 90);
    const before = sceneOf(w);
    undo.record();
    stopJets(w);
    go(w, 300);
    assert.equal(w.clash.save(), null);
    undo.undo();
    assert.deepEqual(sceneOf(w), before);
    const runs = w.clash.runs.map(({ number, seat }) => [number, seat]);
    tick(w);
    assert.deepEqual(w.clash.runs.map(({ number, seat }) => [number, seat]), runs, 'on the same seats, with the same runs');
    assert.equal(w.clash.places.length, 1);
});

test('S3: rewinding 60 frames and going forward again shows the clash of each frame', () => {
    for (const ticks of [1, 2]) {
        const w = clashing('water across lava, against it'), play = new Playback(w), seen = [];
        for (let f = 0; f < 90; f++) {
            if (f === 50) changeJet(w, w.jets[0].id, { type: SAND });
            if (f === 70) stopJet(w, w.jets[1].id);
            for (let t = 0; t < 2; t += ticks) tick(w, ticks);
            play.save();
            seen.push(structuredClone([w.clash.save(), w.flying.save(), w.jets]));
        }
        const look = () => [w.clash.save(), w.flying.save(), w.jets];
        for (let f = 88; f >= 29; f--) { assert.ok(play.stepBack()); assert.deepEqual(look(), seen[f], `frame ${f}`); checkSeats(w); }
        for (let f = 30; f < 90; f++) { assert.ok(play.stepForward()); assert.deepEqual(look(), seen[f], `frame ${f}`); }
        assert.equal(play.stepForward(), false);
    }
});

test('S3: nothing new to rewind while a clash stands still', () => {
    const w = clashing('lava against water'), play = new Playback(w);
    go(w, 30);
    play.save();
    const { length } = play.frames;
    for (let n = 0; n < 5; n++) play.save();
    assert.equal(play.frames.length, length);
});

test('S3: when the window moves or changes its size, the clash moves with the scene and goes on', () => {
    for (const name of NAMES) for (const [left, width, height] of [[40, 420, 260], [0, 500, 300], [0, 500, 230], [20, 450, 280]]) {
        const w = clashing(name), still = clashing(name), where = `${name}, ${left} ${width} ${height}`;
        go(w, 90); go(still, 90);
        const before = structuredClone(w.clash.save()), dy = height - 260;
        w.show(left, width, height);
        const moved = before.places.map(place => ({ ...place, x: place.x - left, y: place.y + dy }));
        assert.equal(moved.length, 1);
        assert.deepEqual(w.clash.save(), { ...before, places: moved }, where);
        go(w, 20); go(still, 20);
        const [a] = w.clash.places, [b] = still.clash.places;
        // A line that is cut off at another wall has its last point elsewhere, so its curve differs a little.
        assert.ok(Math.hypot(a.x + left - b.x, a.y - dy - b.y) < 0.1, `${a.x + left}, ${a.y - dy} and ${b.x}, ${b.y}, ${where}`);
        assert.ok(w.clash.runs.length === w.jets.length && live(w).length === w.jets.length, where);
        checkSeats(w, where);
    }
});

test('S3: clearing empties the clash, and the next jets start anew', () => {
    const w = clashing('four jets in one point');
    go(w, 60);
    w.clear();
    assert.equal(w.clash.save(), null);
    assert.deepEqual([w.clash.runs, w.clash.places], [[], []]);
    go(w, 10);
    assert.equal(w.clash.save(), null);
    for (let k = 0; k < 4; k++) lockJet(w, jet({ up: 40 + 50 * k }));
    tick(w);
    checkSeats(w);
    assert.ok(live(w).every(({ age }) => age === 1));
});

test('S3: what a clash drops where the screen sleeps is gone after undo', () => {
    const w = make(500, 260), undo = new UndoHistory(w);
    box(w, 0, 250, 500, 10, STONE);
    run(w, 60);
    undo.record();
    const before = w.cells.slice();
    for (const { y, ...rest } of SETUPS['water across sand'].jets) lockJet(w, { ...rest, up: 260 - y });
    go(w, 300);
    assert.ok(w.count(SAND) + w.count(WATER) > 100);
    undo.undo();
    assert.deepEqual(w.cells, before);
    assert.equal(w.clash.save(), null);
});

// --- The view ---

test('a jet out of view counts as stopped, and starts a new run when it is back', () => {
    const w = clashing('lava against water'), [lava, water] = w.jets; // at 150 and 350
    go(w, 60);
    const [first] = w.clash.runs.filter(({ seat }) => seat === lava.seat);
    w.show(200, 300, 260);
    tick(w);
    assert.equal(first.stopped, 1);
    assert.equal(w.clash.places.length, 0, 'the other one goes on alone');
    assert.deepEqual(live(w).map(({ seat }) => seat), [water.seat]);
    go(w, 300);
    assert.equal(w.clash.runs.length, 1);
    w.show(0, 500, 260);
    tick(w);
    const back = live(w).find(({ seat }) => seat === lava.seat);
    assert.ok(back.number !== first.number && back.age === 1);
    go(w, 60);
    assert.equal(w.clash.places.length, 1);
    checkSeats(w);
});

test('a place that leaves the view ends, and the others stay', () => {
    const w = clashing('lava against water');
    go(w, 60);
    const [{ x }] = w.clash.places;
    w.show(Math.floor(x) - 5, 300, 260);
    assert.equal(w.clash.places.length, 1);
    w.show(Math.ceil(x) + 5, 200, 260);
    assert.deepEqual(w.clash.places, []);
    w.show(0, 500, 260);
    assert.deepEqual(w.clash.places, [], 'it doesn’t come back by itself');
    const low = clashing('lava against water');
    go(low, 60);
    low.show(0, 500, 100); // the floor stays, so the upper part is gone
    assert.deepEqual(low.clash.places, []);
});

test('drops that wait outside of the view have no mark, also when they are back', () => {
    const w = make(600, 200), { id } = lockJet(w, jet({ x: 300, type: SAND, up: 150 }));
    go(w, 20);
    w.show(0, 360, 200);
    const { air } = w.outside;
    assert.ok(air.length > 10 * SLOT);
    for (let p = 0; p < air.length; p += SLOT) assert.equal(air[p + MARK], 0);
    assert.ok(marks(w).some(mark => mark !== 0));
    stopJet(w, id);
    const inside = w.flying.n;
    w.show(0, 600, 200);
    assert.ok(w.flying.n > inside);
    assert.equal(marks(w).filter(mark => mark === 0).length, w.flying.n - inside);
});

// --- S4: a full sky ---

test('S4: two equal jets get the same share of a full sky, whoever is first', () => {
    for (const ticks of [1, 2]) for (const aimed of [false, true]) for (const order of [[0, 1], [1, 0]]) {
        const w = make(900, 4000), ups = [3000, 3100], fired = [0, 0], where = `${ticks}, ${aimed}, ${order}`;
        const jets = order.map(k => ({ ...jet(), up: ups[k], force: 1, type: WATER, x: 100 }));
        lockJet(w, jets[0]);
        if (!aimed) lockJet(w, jets[1]);
        // Some of it ends in every tick, so there is always a bit of room.
        for (let n = w.flying.most - 10; w.flying.n < n;) w.flying.add(500 + w.rand() * 300, 100 + w.rand() * 400, 0, -3, SAND | DUST, 0, 0, w.rand() < 0.08 ? 1 + 120 * w.rand() : 1000);
        const seen = new Set();
        if (aimed) jets[1].seat = w.clash.takeSeat();
        for (let t = 0; t < 120; t += ticks) {
            const before = new Map(w.clash.runs.map(run => [run, dropsOf(w, run)]));
            fireJets(w, ticks, aimed ? aimedAt(w, jets[1]) : null);
            for (const run of w.clash.runs) { fired[ups.indexOf(run.jet.up)] += dropsOf(w, run) - (before.get(run) ?? 0); seen.add(run); }
            assert.ok(Math.abs(fired[0] - fired[1]) <= 1, `${fired} after ${t} ticks, ${where}`);
            assert.ok(w.flying.n <= w.flying.most);
            step(w, ticks);
        }
        assert.equal(seen.size, 2);
        assert.ok(fired[0] > 100 && fired[0] < 120 * 9 * 0.9, `${fired}, ${where}`);
    }
});

test('S4: the share is the same for strong and weak jets, and all of it while there is room', () => {
    const w = make(900, 400);
    for (const [k, force] of [1, 0.2].entries()) lockJet(w, jet({ up: 100 + 100 * k, force }));
    fireJets(w, 1);
    assert.equal(w.clash.fairShare(18), 1);
    while (w.flying.n < w.flying.most - 11) w.flying.add(5, 5, 0, 0, SAND | DUST, 0, 0, 900);
    assert.equal(w.clash.fairShare(18), 0.5); // two places are kept free, because each jet rounds on its own
    while (!w.flying.full) w.flying.add(5, 5, 0, 0, SAND | DUST, 0, 0, 900);
    assert.equal(w.clash.fairShare(18), 0);
});

test('S4: a jet that is alone takes all the room there is, as always', () => {
    const w = make(900, 4000);
    lockJet(w, jet({ up: 3000, force: 1 }));
    while (w.flying.n < w.flying.most - 5) w.flying.add(5, 5, 0, 0, SAND | DUST, 0, 0, 900);
    fireJets(w, 1);
    assert.equal(w.flying.full, true);
});

// --- S5: places follow ---

test('S5: while the aim swings through a locked jet, their place follows and never jumps', () => {
    for (const ticks of [1, 2]) for (const type of [WATER, SAND, LAVA]) for (const way of [1, -1]) {
        const w = make(600, 400), where = `${BY_ID[type].key}, ${ticks}, ${way}`;
        lockJet(w, { type: WATER, x: 420, up: 380, angle: Math.PI / 2, force: 1, spread: 0.5 }); // straight down
        const aim = aimFrom(w, { type, x: 320, up: 200, force: 0.9, angle: -45 * way * RAD });
        for (let t = 0; t < 60; t += ticks) aim({}, ticks);
        const run = live(w).find(({ jet }) => jet.x === 320);
        let before = w.clash.places, moved = 0, gaps = 0, had = before.length > 0;
        for (let t = 0; t < 30 + 60; t += ticks) {
            aim({ angle: way * RAD * (-45 + 90 * Math.min(1, (t + ticks) / 30)) }, ticks);
            const now = w.clash.places;
            assert.ok(now.length <= 1, where);
            if (before.length && now.length) {
                const far = Math.hypot(now[0].x - before[0].x, now[0].y - before[0].y);
                assert.ok(far <= 8 * ticks + 1e-9, `${far} cells at ${t}, ${where}`);
                moved += far;
            }
            if (had && !now.length) gaps++;
            had ||= now.length > 0;
            before = now;
        }
        assert.ok(live(w).includes(run), 'it is still the same run');
        assert.ok(moved > 30 && had, `moved ${moved}, ${where}`);
        assert.equal(gaps, 0, where);
        const [place] = before, jets = [...w.jets, run.jet].map(one => ({ ...one, y: 400 - one.up }));
        const [wanted] = judge(linesOf(w, jets), w);
        assert.ok(Math.hypot(place.x - wanted.x, place.y - wanted.y) < 1e-6, `it ends where it belongs, ${where}`);
    }
});

test('S5: places don’t depend on which jet was locked first', () => {
    for (const name of Object.keys(SETUPS)) {
        const places = [jets => jets, jets => jets.reverse()].map(order => {
            const w = clashing(name, 7, jets => order(jets).slice(0, 4));
            go(w, 80);
            return w.clash.places.map(({ x, y, share, dx, dy }) => [x, y, share, dx, dy]).sort(([a, b], [c, d]) => a - c || b - d);
        });
        if (SETUPS[name].jets.length > 4) continue;
        assert.ok(places[0].length > 0, name);
        assert.deepEqual(places[0], places[1], name);
    }
});

test('jets of lightning and light have a seat, but no place yet', () => {
    for (const type of [ELECTRIC, LIGHT]) {
        const w = make(500, 260);
        lockJet(w, jet({ x: 150, type, force: 1 }));
        lockJet(w, jet({ x: 350, angle: Math.PI }));
        go(w, 30);
        assert.equal(w.clash.runs.length, 2);
        assert.deepEqual(w.clash.places, []);
    }
});

// --- S6 ---

test('S6: the same jets with the same seed always end in the same world', () => {
    for (const [name, ticks] of [['lava against water', 1], ['four jets in one point', 2], ['three in a ring', 1]]) {
        const [a, b] = [0, 1].map(() => { const w = clashing(name, 11); go(w, 600, ticks); return w; });
        assert.equal(lookOf(a, SLOT), lookOf(b, SLOT), name);
        const plain = w => structuredClone(w.clash.save().runs.map(({ jet: { id, ...rest }, ...run }) => ({ ...run, rest })));
        assert.deepEqual(plain(a), plain(b));
        assert.deepEqual(a.clash.places, b.clash.places);
    }
});
