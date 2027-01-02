// Where jets meet, see src/sim/referee.js. R1 to R8 are the names of these checks in the plan.

import test from 'node:test';
import assert from 'node:assert/strict';
import { BY_ID, ELEMENTS, TYPE } from '../src/elements.js';
import { cardOf, reactAll, meetAt, goOn } from '../src/sim/clash-power.js';
import { traceLine, judge, referee, glide } from '../src/sim/referee.js';
import { shoot } from '../src/sim/jet.js';
import { fly } from '../src/sim/flight.js';
import { X as AT_X, Y as AT_Y, VX, VY, KIND, PATH, SLOT } from '../src/sim/flying.js';
import { SETUPS, toward, linesOf, numbers, randomJets } from '../perf/clash-setups.js';
import { make, box } from './helpers.js';

const { SAND, WATER, STONE, LAVA, FIRE, SMOKE, STEAM, NITROGEN, NANOBOT, ACID, OIL } = TYPE;
const ORDINARY = ELEMENTS.filter(e => e.shot && e.shot.mass > 0).map(e => e.id);
const PAIRS = ORDINARY.flatMap((a, i) => ORDINARY.slice(i).map(b => [a, b]));
const RAD = Math.PI / 180, USUAL = 0.5;
const nameOf = ids => ids.map(id => BY_ID[id].key).join(' and ');
const close = (value, wanted, most, what) => assert.ok(Math.abs(value - wanted) <= most, `${what}: ${value} instead of ${wanted}`);

// A line without gravity, drag or walls.
const line = (seat, type, x, y, degrees, { force = 1, spread = USUAL, length = 1000 } = {}) => ({
    seat, card: cardOf(type, force, spread), length,
    points: [{ x, y, at: 0, ticks: 0 }, { x: x + Math.cos(degrees * RAD) * length, y: y + Math.sin(degrees * RAD) * length, at: length, ticks: 0 }]
});
const facing = (a, b, cells, options) => [line(0, a, 100, 500, 0, options), line(1, b, 100 + cells, 500, 180, options)];
const only = (places, what) => { assert.equal(places.length, 1, `${what}: ${places.length} places`); return places[0]; };
const seatsOf = place => [...place.seats].sort().join();

// Two to five jets, far from the edges. In every third setup all of them go through one point.
function someJets(rand, n) {
    const jets = randomJets(rand, 2 + Math.floor(rand() * 4), 450, 450);
    return n % 3 ? jets : jets.map(jet => ({ ...jet, angle: Math.atan2(450 - jet.y, 450 - jet.x) }));
}
const straightLines = jets => jets.map((jet, seat) => line(seat, jet.type, jet.x, jet.y, jet.angle / RAD, jet));
function shuffled(rand, list) {
    const mixed = [...list];
    for (let i = mixed.length - 1; i > 0; i--) { const k = Math.floor(rand() * (i + 1)); [mixed[i], mixed[k]] = [mixed[k], mixed[i]]; }
    return mixed;
}

// --- Lines ---

test('R7: a line grows as fast as the drops of its jet', () => {
    for (const type of [WATER, SAND, LAVA, STEAM]) for (const force of [0.3, 1]) {
        const w = make(2000, 400), card = cardOf(type, force, 0), d = w.flying.data;
        shoot(w, 20, 200, 1, 0, force, type, 0);
        for (let age = 0; age <= 24; age++) {
            let path = 0, n = 0;
            for (let p = 0; p < w.flying.n * SLOT; p += SLOT) if (d[p + KIND] < 32) { path += d[p + PATH]; n++; }
            if (!n) break;
            const { length } = traceLine(w, 20, 200, 1, 0, card, age);
            // A drop has a part of its first tick behind it already, and is up to 7% faster or slower.
            close(length, path / n, card.speed * (1 + 0.07 * age), `${nameOf([type])} at ${force} after ${age} ticks`);
            fly(w);
        }
    }
});

test('a line has a point for every 8 ticks, and no more than 24', () => {
    const w = make(500, 4000);
    const { points, length } = traceLine(w, 250, 3000, 0, -1, cardOf(WATER, 0.5, USUAL));
    assert.equal(points.length, 24);
    points.forEach(({ ticks }, i) => assert.equal(ticks, i * 8));
    assert.equal(points[0].at, 0);
    assert.equal(points.at(-1).at, length);
    for (let i = 1; i < points.length; i++) assert.ok(points[i].at > points[i - 1].at);
    assert.ok(points[14].y < points[0].y && points.at(-1).y > points[14].y, 'goes up and falls down again');
});

test('R6: a line ends where an average drop has burned out', () => {
    for (const [type, least, most] of [[FIRE, 35, 65], [SMOKE, 15, 35]]) {
        const { length } = traceLine(make(500, 260), 100, 130, 1, 0, cardOf(type, 0.25, USUAL));
        assert.ok(length >= least && length <= most, `${nameOf([type])} gets ${length} cells far`);
    }
    for (const type of [FIRE, SMOKE, STEAM, NITROGEN, NANOBOT]) for (const force of [0.25, 0.5, 1]) {
        const w = make(3000, 1000), d = w.flying.data, { length } = traceLine(w, 100, 500, 1, 0, cardOf(type, force, 0));
        const paths = [];
        for (let t = 0; t < 400; t++) {
            if (t < 100) shoot(w, 100, 500, 1, 0, force, type, 0);
            for (let p = 0; p < w.flying.n * SLOT; p += SLOT) if (d[p + KIND] >= 64) paths.push(d[p + PATH]);
            w.cells.fill(0); // what has landed isn't in the way of the next
            fly(w);
        }
        close(length, paths.sort((a, b) => a - b)[paths.length >> 1], 0.1 * length, `${nameOf([type])} at ${force}`);
    }
});

test('R4, R5: a line stops in front of a wall, a pool and every edge, and has no length in a wall', () => {
    const w = make(300, 200), card = cardOf(WATER, 1, USUAL);
    box(w, 200, 0, 1, 200, STONE);
    const wall = traceLine(w, 50, 100, 1, 0, card).points.at(-1);
    assert.ok(wall.x >= 198.5 && wall.x < 200, `ends at ${wall.x}`);
    box(w, 0, 180, 200, 20, WATER);
    const pool = traceLine(w, 50, 100, 0, 1, card).points.at(-1);
    assert.ok(pool.y >= 178.5 && pool.y < 180, `ends at ${pool.y}`);
    assert.equal(traceLine(w, 200.5, 100, 1, 0, card).length, 0);
    const empty = make(300, 200);
    for (const [x, y] of [[0, 100], [300, 100], [150, 0], [150, 200], [0, 0], [300, 200]]) for (let degrees = 0; degrees < 360; degrees += 45) {
        const { points, length } = traceLine(empty, x, y, Math.cos(degrees * RAD), Math.sin(degrees * RAD), card);
        assert.ok(Number.isFinite(length));
        for (const p of points) assert.ok(p.x >= 0 && p.x < 300 && p.y < 200, `${x}, ${y} at ${degrees}: ${p.x}, ${p.y}`);
    }
});

// --- Two jets ---

test('R1: jets that fire at each other meet where the formula says', () => {
    for (const [a, b] of PAIRS) for (const force of [1, 0.75]) for (const cells of [60, 200]) {
        const what = `${nameOf([a, b])} at ${force}, ${cells} cells`, options = { force };
        const wanted = meetAt(...reactAll([cardOf(a, force, USUAL), cardOf(b, force, USUAL)]), cells);
        const place = only(judge(facing(a, b, cells, options)), what);
        close(place.x, 100 + wanted, 0.5, what);
        close(place.y, 500, 0.5, what);
        assert.equal(seatsOf(place), '0,1');
        assert.equal(place.part, 1);
        // Where both push the same nothing goes on. At a nozzle that is overrun the winner does.
        if (wanted > 0 && wanted < cells) assert.equal(place.share, 0, what);
        else if (place.share) close(place.dx, wanted === 0 ? -1 : 1, 1e-9, what);
    }
});

test('R1: with gravity and drag they meet there too', t => {
    let worst = 0, met = 0;
    // At 75% over 200 cells sand falls so far that it passes under the other nozzle.
    for (const [a, b] of PAIRS) for (const [force, cells] of [[1, 60], [1, 200], [0.75, 60]]) {
        const w = make(500, 260), what = `${nameOf([a, b])} at ${force}, ${cells} cells`;
        const jets = [toward(250, 130, cells / 2, 0, BY_ID[a].key, force), toward(250, 130, cells / 2, 180, BY_ID[b].key, force)];
        const lines = linesOf(w, jets), places = judge(lines, w);
        if (lines[0].length + lines[1].length < cells - 8) { assert.equal(places.length, 0, `${what}: they don't reach each other`); continue; }
        const [left, right] = reactAll([cardOf(a, force, USUAL), cardOf(b, force, USUAL)]);
        // No further than the jet itself gets.
        const wanted = Math.max(cells - lines[1].length, Math.min(lines[0].length, meetAt(left, right, cells)));
        worst = Math.max(worst, Math.abs(only(places, what).x - (250 - cells / 2) - wanted));
        met++;
        close(places[0].x - (250 - cells / 2), wanted, 3, what);
    }
    assert.ok(met > 300);
    t.diagnostic(`R1: with gravity at most ${worst.toFixed(2)} cells from the formula, ${met} pairs`);
});

test('R1: jets that cross meet where their lines cross', () => {
    for (const [a, b] of PAIRS) for (const degrees of [45, 90]) {
        const what = `${nameOf([a, b])} at ${degrees}`, place = only(judge([line(0, a, 400, 500, 0), line(1, b, 500 - Math.cos(degrees * RAD) * 100, 500 - Math.sin(degrees * RAD) * 100, degrees)]), what);
        close(place.x, 500, 0.5, what);
        close(place.y, 500, 0.5, what);
        // and go on as the formula says
        const [one, two] = reactAll([cardOf(a, 1, USUAL), cardOf(b, 1, USUAL)]), push = card => card.left / (1 + 100 / card.grip);
        const on = goOn([{ push: push(one), dx: 1, dy: 0, speed: one.speed }, { push: push(two), dx: Math.cos(degrees * RAD), dy: Math.sin(degrees * RAD), speed: two.speed }]);
        for (const key of ['share', 'dx', 'dy']) close(place[key], on[key], 1e-6, `${what}, ${key}`);
        close(place.speed, on.speed, 1e-6, what);
    }
});

test('R1: jets that cross against each other move toward the weaker one, as far as both are within reach', () => {
    const turned = 135, cross = (a, b) => judge([line(0, a, 400, 500, 0), line(1, b, 500 - Math.cos(turned * RAD) * 100, 500 - Math.sin(turned * RAD) * 100, turned)]);
    for (const [a, b] of PAIRS) {
        const what = nameOf([a, b]), one = cardOf(a, 1, USUAL), two = cardOf(b, 1, USUAL), [left, right] = reactAll([one, two]);
        const reach = (one.width + two.width) / 2 + 4, place = only(cross(a, b), what);
        // So many cells past the crossing on the one line, and as many before it on the other.
        const most = reach / Math.hypot(1 + Math.cos(turned * RAD), Math.sin(turned * RAD));
        const along = Math.max(-most, Math.min(most, meetAt(left, right, 200) - 100));
        const [px, py, qx, qy] = [500 + along, 500, 500 - Math.cos(turned * RAD) * along, 500 - Math.sin(turned * RAD) * along];
        close(Math.hypot(place.x - px, place.y - py) + Math.hypot(place.x - qx, place.y - qy), Math.hypot(px - qx, py - qy), 0.5, what);
    }
});

test('R1: a jet from behind meets the other at the front nozzle, also in a curve', () => {
    for (const [a, b] of PAIRS) for (const [back, front] of [[a, b], [b, a]]) {
        const place = only(judge([line(0, back, 300, 500, 0), line(1, front, 400, 500, 0)]), nameOf([back, front]));
        close(place.x, 400, 0.5, nameOf([back, front]));
        close(place.share, 1, 1e-9, nameOf([back, front]));
        close(place.dx, 1, 1e-9, nameOf([back, front]));
    }
    const { width, height, jets } = SETUPS['water from behind sand'], w = make(width, height);
    close(only(judge(linesOf(w, jets), w), 'water behind sand').x, jets[1].x, 1, 'the front nozzle');
});

test('jets side by side, and back to back, leave each other alone', () => {
    const w = make(500, 260);
    for (const type of ORDINARY) for (const force of [0.3, 1]) for (const beside of [6, 12]) for (const degrees of [0, 30, 90]) {
        const jets = [toward(150, 100, 0, degrees, BY_ID[type].key, force), toward(150 - Math.sin(degrees * RAD) * beside, 100 + Math.cos(degrees * RAD) * beside, 0, degrees, BY_ID[type].key, force)];
        assert.deepEqual(judge(linesOf(w, jets), w), [], `${BY_ID[type].key} at ${force}, ${beside} cells, ${degrees}`);
    }
    for (const apart of [1, 3, 20]) assert.deepEqual(judge([line(0, WATER, 500, 500, 180), line(1, LAVA, 500 + apart, 500, 0)]), []);
});

test('a place is as wide as the widest stream there, and 4 cells more', () => {
    const fan = cardOf(WATER, 1, 1), place = only(judge(facing(WATER, WATER, 200, { spread: 1 })), 'two fans');
    close(place.half, fan.width / 2 + fan.turn * 100 + 2, 1e-6, 'half of it');
});

// --- More jets ---

test('R2: lava and two waters do what the worked example says', () => {
    const three = (one, two) => judge([line(0, LAVA, 350, 500, 0), ...[one, two].map((degrees, i) => line(i + 1, WATER, 500 - Math.cos(degrees * RAD) * 150, 500 - Math.sin(degrees * RAD) * 150, degrees))]);
    const along = only(three(60, 300), 'along');
    close(along.x, 500, 0.5, 'x');
    close(along.y, 500, 0.5, 'y');
    close(along.share, 0.69, 0.01, 'share');
    close(along.speed, 37.3, 0.5, 'speed');
    close(along.dx, 1, 1e-9, 'direction');
    const lava = along.answers[along.seats.indexOf(0)], water = along.answers[along.seats.indexOf(1)];
    close(lava.cold, 0.342, 0.001, 'lava that hardens');
    close(water.hot, 1, 1e-9, 'water that boils');
    assert.equal(only(three(120, 240), 'against').share, 0, 'less than 20% is a draw');
});

test('R2: what goes on from two jets meets the third', () => {
    const places = judge([line(0, WATER, 400, 500, 45), line(1, WATER, 400, 700, 315), line(2, SAND, 700, 300, 90)]);
    assert.deepEqual(places.map(seatsOf).sort(), ['0,1', '0,1,2']);
    const second = places.find(place => place.seats.length === 3);
    close(second.x, 700, 0.5, 'where the lines cross');
    close(second.y, 600, 0.5, 'where the lines cross');
});

test('a faint stream across a strong one changes nothing for what comes after', () => {
    const jets = [line(0, WATER, 100, 500, 0), line(1, WATER, 600, 500, 180)];
    const alone = only(judge(jets), 'alone'), places = judge([...jets, line(2, SMOKE, 150, 480, 90, { force: 0.1 })]);
    const met = places.find(place => place.seats.includes(0) && place.seats.includes(1));
    close(met.x, alone.x, 1, 'the place');
});

test('a jet that was already boiled is not boiled again, and one that gave its heat away gives no more', () => {
    // Lava boils the first water. All of what goes on is steam then, and takes no more heat.
    const places = judge([line(0, WATER, 400, 500, 0), line(1, LAVA, 420, 480, 45), line(2, LAVA, 620, 200, 90, { length: 800 })]);
    const [first, second] = places.sort((a, b) => a.seats.length - b.seats.length);
    assert.equal(first.answers[first.seats.indexOf(0)].hot, 1);
    assert.equal(seatsOf(second), '0,1,2');
    close(second.answers[second.seats.indexOf(0)].hot, 0, 1e-9, 'water that boils again');
    close(second.answers[second.seats.indexOf(2)].cold, 0, 1e-9, 'lava that hardens');
});

test('R2: the order and the side of the jets change nothing', t => {
    const rand = numbers(2), w = make(900, 900);
    let places = 0, furthest = 0;
    for (let n = 0; n < 2000; n++) {
        const jets = someJets(rand, n);
        for (const lines of [straightLines(jets), linesOf(w, jets)]) {
            const found = judge(lines, w);
            places += found.length;
            for (let k = 0; k < 6; k++) assert.deepEqual(judge(shuffled(rand, lines), w), found, `setup ${n}`);
        }
        const found = judge(straightLines(jets)), mirrored = judge(straightLines(jets.map(jet => ({ ...jet, x: 900 - jet.x, angle: Math.PI - jet.angle }))));
        assert.equal(mirrored.length, found.length, `setup ${n}`);
        for (const place of found) {
            const far = Math.min(...mirrored.filter(other => seatsOf(other) === seatsOf(place) && Math.abs(other.share - place.share) < 1e-6).map(other => Math.hypot(900 - other.x - place.x, other.y - place.y)));
            furthest = Math.max(furthest, far);
            assert.ok(far <= 0.01, `setup ${n}: ${far} cells`);
        }
    }
    assert.ok(places > 4000, `only ${places} places`);
    t.diagnostic(`R2: mirrored at most ${furthest.toExponential(1)} cells off`);
});

test('R3: jets in a ring share their drops evenly', () => {
    for (const [name, many] of [['three in a ring', 3], ['four in a ring', 4]]) {
        const { width, height, jets } = SETUPS[name], w = make(width, height), places = judge(straightLines(jets)).filter(place => place.seats.length === 2);
        assert.equal(places.length, many, name);
        for (const place of places) {
            assert.equal(place.part, 0.5, name);
            for (const answer of place.answers) assert.equal(answer.part, 0.5, name);
        }
        for (let seat = 0; seat < many; seat++) assert.equal(places.filter(place => place.seats.includes(seat)).length, 2, name);
        assert.ok(judge(linesOf(w, jets), w).length >= many, `${name}, with gravity`);
    }
});

test('R3: every setup is solved within 12 rounds, with one answer for each jet', t => {
    const rand = numbers(3), w = make(900, 900);
    let most = 0, found = 0, cut = 0;
    for (let n = 0; n < 2000; n++) {
        const jets = someJets(rand, n);
        for (const lines of [straightLines(jets), linesOf(w, jets)]) {
            const { places, rounds } = referee(lines, w);
            most = Math.max(most, rounds);
            found += places.length;
            cut += rounds === 12;
            for (const place of places) {
                assert.equal(new Set(place.seats).size, place.seats.length, `setup ${n}`);
                assert.equal(place.answers.length, place.seats.length);
                for (const key of ['x', 'y', 'half', 'share', 'dx', 'dy', 'speed', 'part']) assert.ok(Number.isFinite(place[key]), `setup ${n}: ${key}`);
                assert.ok(place.part > 0 && place.part <= 1 && place.share >= 0 && place.share <= 1 + 1e-12);
            }
        }
    }
    assert.ok(found > 4000);
    assert.ok(most <= 12 && cut <= 8, `${cut} of 4,000 took all rounds`);
    t.diagnostic(`R3: at most ${most} rounds, which ${cut} of 4,000 took`);
});

test('jets through one point meet in one place, whatever their force', () => {
    const through = (jets, force) => jets.map(([type, cells, degrees, usual, spread], seat) => line(seat, type,
        450 - Math.cos(degrees * RAD) * cells, 450 - Math.sin(degrees * RAD) * cells, degrees, { force: seat ? usual : force, spread }));
    // With a bit more force, these were now one place, then two or a ring of three, and the winner changed.
    const changed = [
        [0.6, [[FIRE, 324, 109, 0.6, 0.2], [WATER, 235, 112, 0.54, 0.92], [21, 98, -59, 0.25, 0.7]]],
        [0.46, [[9, 192, 123, 0.46, 0.28], [17, 335, -68, 0.42, 0.76], [11, 58, -46, 0.12, 0.32]]],
        [0.86, [[13, 130, -178, 0.86, 0.64], [11, 214, 163, 0.37, 0.31], [16, 328, -34, 0.52, 0.29]]],
        [0.3, [[21, 131, 143, 0.3, 0.34], [13, 85, 152, 0.34, 0.46], [7, 97, -25, 0.56, 0.56]]]
    ];
    for (const [usual, jets] of changed) {
        const angle = jets[0][2] * RAD;
        let before = null;
        for (let force = usual - 0.12; force < usual + 0.1; force += 0.005) {
            const what = `${nameOf(jets.map(([type]) => type))} at ${force.toFixed(3)}`, place = only(judge(through(jets, force)), what);
            assert.equal(seatsOf(place), '0,1,2', what);
            const ahead = place.share * (place.dx * Math.cos(angle) + place.dy * Math.sin(angle));
            // From a draw to a fifth of the drops is the largest step there may be.
            if (before !== null) assert.ok(ahead > before - 0.02 && ahead < before + 0.25, `${what}: from ${before} to ${ahead}`);
            before = ahead;
        }
    }
    const rand = numbers(12);
    for (let n = 0; n < 1500; n++) {
        const turn = rand() * 360, next = 45 + rand() * 80, jets = [0, next, 180 + next / 2 + (rand() - 0.5) * 20].map(degrees =>
            [ORDINARY[Math.floor(rand() * ORDINARY.length)], 60 + rand() * 240, turn + degrees, 0.25 + 0.75 * rand(), rand()]);
        assert.equal(seatsOf(only(judge(through(jets, jets[0][3])), `setup ${n}`)), '0,1,2', `setup ${n}`);
    }
});

test('two jets straight against each other and one across them meet in one place, that all three get to', () => {
    const rand = numbers(7), any = () => [ORDINARY[Math.floor(rand() * ORDINARY.length)], 60 + rand() * 240, 0.25 + 0.5 * rand()];
    let winners = 0;
    for (let n = 0; n < 1200; n++) {
        // Exactly against each other, or nearly so.
        const jets = [any(), any(), any()], turns = [0, 180 + n % 4, 60 + rand() * 60], cards = jets.map(([type, , force]) => cardOf(type, force, USUAL));
        const pushes = jets.map(([, cells], i) => cards[i].push / (1 + cells / cards[i].grip));
        if (pushes[2] < 0.1 * Math.max(...pushes)) continue; // a faint one changes nothing for the others
        let before = null;
        for (let more = 1; more < 1.3; more += 0.03) {
            const what = `setup ${n} with ${more.toFixed(2)} of the force`, lines = jets.map(([type, cells, force], i) => line(i, type, 450 - Math.cos(turns[i] * RAD) * cells, 450 - Math.sin(turns[i] * RAD) * cells, turns[i], { force: i ? force : force * more }));
            const place = only(judge(lines), what), ahead = place.share * place.dx;
            assert.equal(seatsOf(place), '0,1,2', what);
            for (const turn of turns) assert.ok(Math.abs((place.x - 450) * Math.sin(turn * RAD) - (place.y - 450) * Math.cos(turn * RAD)) <= place.half, `${what}: a jet misses the place`);
            assert.ok(!(before > 0.03 && ahead < -0.03), `${what}: from ${before} to ${ahead}`);
            before = ahead;
            winners += place.share > 0;
        }
    }
    assert.ok(winners > 2000, `only ${winners}`);
});

test('R3: a jet that loses a place on the way still has all its drops in the others', () => {
    // Each of these lines shared its drops among two places, and then one of the two was gone.
    for (const [seat, jets] of [
        [3, [[8, 327, 272, 56, 0.75], [9, 413, 622, 276, 0.35], [13, 100, 506, 351, 0.2], [13, 628, 350, 151, 0.65]]],
        [1, [[21, 379, 304, 68, 0.7], [14, 464, 700, 264, 0.8], [7, 675, 556, 206, 0.25], [17, 174, 283, 29, 0.15]]],
        [2, [[13, 550, 529, 212, 1], [14, 324, 416, 9, 0.95], [21, 606, 260, 133, 0.55], [11, 379, 642, 286, 0.35]]],
        [0, [[17, 601, 473, 185, 0.2], [9, 353, 430, 5, 0.75], [12, 528, 532, 230, 0.6], [9, 671, 293, 144, 0.8]]]
    ]) {
        const { places, lines } = referee(jets.map(([type, x, y, degrees, force], i) => line(i, type, x, y, degrees, { force })));
        const own = lines.find(({ seats }) => seats.length === 1 && seats[0] === seat), its = own.places.map(({ place }) => place);
        assert.ok(its.length > 0 && its.every(place => places.includes(place)));
        close(its.reduce((sum, { seats, answers }) => sum + answers[seats.indexOf(seat)].part, 0), 1, 1e-9, `jet ${seat} of ${nameOf(jets.map(([type]) => type))}`);
    }
    // Wherever a line goes to, the parts of it add up.
    const rand = numbers(4);
    for (let n = 0; n < 3000; n++) for (const one of referee(straightLines(randomJets(rand, 4 + n % 2, 450, 450))).lines)
        assert.ok(!one.places.length || one.places.length === one.shares, `setup ${n}: ${one.places.length} places for ${one.shares} parts`);
});

test('R3: a jet that is cut before the place it had is solved again', () => {
    // Water and sand join and go on to the right. Before they were solved, lava and oil met.
    const lines = [line(0, WATER, 300, 400, 45), line(1, SAND, 300, 600, 315), line(2, LAVA, 600, 200, 90), line(3, OIL, 600, 900, 270)];
    const places = judge(lines);
    assert.equal(seatsOf(places.find(place => place.seats.length === 2)), '0,1');
    const last = places.filter(place => place.seats.includes(2));
    assert.ok(last.length > 0 && last.every(place => place.seats.length > 2), 'the oil only meets what is left of the lava');
});

// --- In the world ---

const headOn = [toward(250, 130, 100, 0, 'water'), toward(250, 130, 100, 180, 'sand')];
test('R4: nothing meets behind a wall, a pool or a brush stroke', () => {
    const places = (build, jets = headOn) => { const w = make(500, 260); build(w); return judge(linesOf(w, jets), w); };
    assert.equal(places(() => {}).length, 1);
    for (const thick of [1, 2, 4, 20]) for (let x = 160; x < 330; x += 7) {
        assert.deepEqual(places(w => box(w, x, 0, thick, 260, STONE)), [], `${thick} cells of stone at ${x}`);
        assert.deepEqual(places(w => box(w, x, 120, thick, 20, SAND)), [], `a pile of ${thick} cells at ${x}`);
    }
    for (let x = 160; x < 300; x += 7) assert.deepEqual(places(w => { for (let k = 0; k < 60; k++) box(w, x + k, 100 + k, 1, 1, STONE); }), [], `a slanted line at ${x}`);
    // From both sides down into a pool.
    assert.deepEqual(places(w => box(w, 0, 180, 500, 80, WATER), [toward(250, 220, 130, 45, 'lava'), toward(250, 220, 130, 135, 'sand')]), []);
    // Side by side and against each other, with a thin wall between them.
    const passing = [toward(150, 128, 0, 0, 'water'), toward(350, 132, 0, 180, 'sand')];
    assert.equal(places(() => {}, passing).length, 1);
    assert.deepEqual(places(w => box(w, 0, 130, 500, 1, STONE), passing), []);
});

test('R4: what goes on stops at a wall as well', () => {
    const jets = [toward(150, 130, 60, 45, 'water'), toward(150, 130, 60, 315, 'water'), toward(300, 130, 100, 90, 'sand')];
    const count = build => { const w = make(500, 260); build(w); return judge(linesOf(w, jets), w).length; };
    assert.equal(count(() => {}), 2);
    assert.equal(count(w => box(w, 200, 0, 3, 260, STONE)), 1);
});

test('R4: falling sand changes nothing', () => {
    const empty = make(500, 260), w = make(500, 260);
    for (let y = 100; y < 160; y += 3) for (let x = 160; x < 340; x += 5) { w.set(y * 500 + x, x, y, SAND); w.vy[y * 500 + x] = 40; }
    const places = judge(linesOf(w, headOn), w);
    assert.equal(places.length, 1);
    assert.deepEqual(places, judge(linesOf(empty, headOn), empty));
});

test('R5: nozzles close together, in a wall, at the edges and with no force', () => {
    const w = make(500, 260), inside = (jets, what) => {
        const places = judge(linesOf(w, jets), w);
        for (const { x, y, half, share, speed, dx, dy } of places) {
            for (const number of [half, share, speed, dx, dy]) assert.ok(Number.isFinite(number), what);
            assert.ok(x >= 0 && x < 500 && y >= 0 && y < 260, `${what}: ${x}, ${y}`);
        }
        return places;
    };
    for (const [a, b] of PAIRS) for (const force of [0, 1]) for (const spread of [0, 1]) {
        const at = (x, y, degrees, id) => toward(x, y, 0, degrees, BY_ID[id].key, force, spread), what = `${nameOf([a, b])} at ${force}`;
        for (const apart of [0, 1, 4]) {
            const place = only(inside([at(250, 130, 0, a), at(250 + apart, 130, 180, b)], what), `${what}, ${apart} cells apart`);
            assert.ok(place.x >= 250 - 0.01 && place.x <= 250 + apart + 0.01, what);
        }
        only(inside([at(250, 130, 0, a), at(250, 130, 90, b)], what), `${what}, in one place`);
        for (const [x, y, degrees] of [[0, 130, 0], [500, 130, 180], [250, 0, 90], [250, 260, 270], [0, 0, 45], [500, 260, 225]]) {
            inside([at(x, y, degrees, a), at(250, 130, degrees + 180, b)], what);
            inside([at(x, y, degrees, a), at(x, y, degrees + 90, b)], what);
        }
    }
    box(w, 140, 120, 20, 20, STONE);
    assert.deepEqual(inside(headOn, 'in a wall'), []);
});

test('nothing meets above the screen', () => {
    const w = make(500, 260), jets = [toward(200, -60, 120, 300, 'water'), toward(200, -60, 120, 240, 'water')];
    assert.deepEqual(judge(linesOf(w, jets), w).filter(place => place.y < 0), []);
});

// Where the middle of a stream is after each tick, from drops that really fly.
function middleOf({ type, x, y, angle, force, spread }) {
    const w = make(500, 1300), d = w.flying.data, way = [{ x, y }];
    for (let k = 0; k < 40; k++) shoot(w, x, y, Math.cos(angle), Math.sin(angle), force, type, spread);
    const many = w.flying.n;
    for (let t = 0; t < 184; t++) {
        let sx = 0, sy = 0, n = 0;
        for (let p = 0; p < w.flying.n * SLOT; p += SLOT) if (d[p + KIND] < 32) { sx += d[p + AT_X]; sy += d[p + AT_Y]; n++; }
        if (n < many / 2) break; // most have burned out or landed
        way.push({ x: sx / n, y: sy / n });
        w.cells.fill(0); // what has landed isn't in the way of the rest
        fly(w);
    }
    return way;
}
const besides = (way, { x, y }) => Math.min(...way.map((p, i) => {
    const q = way[Math.min(way.length - 1, i + 1)], dx = q.x - p.x, dy = q.y - p.y, t = Math.max(0, Math.min(1, ((x - p.x) * dx + (y - p.y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - p.x - dx * t, y - p.y - dy * t);
}));

test('R6: gentle jets meet where their drops do, and not where these don\u2019t get', t => {
    const w = make(500, 1300); // nothing lands
    let met = 0, apart = 0, worst = 0;
    const ways = new Map(), way = jet => { const key = JSON.stringify(jet); if (!ways.has(key)) ways.set(key, middleOf(jet)); return ways.get(key); };
    for (const [a, b] of PAIRS) for (const force of [0.25, 0.5]) for (const cells of [60, 120, 200, 300]) {
        const jets = [toward(250, 130, cells / 2, 0, BY_ID[a].key, force), toward(250, 130, cells / 2, 180, BY_ID[b].key, force)];
        const what = `${nameOf([a, b])} at ${force}, ${cells} cells`, [one, two] = jets.map(way), places = judge(linesOf(w, jets), w);
        if (places.length) {
            const far = Math.max(besides(one, places[0]), besides(two, places[0]));
            worst = Math.max(worst, far);
            met++;
            assert.ok(far <= 12, `${what}: ${far} cells from where the drops are`);
        } else {
            const near = Math.min(...one.map(p => besides(two, p)));
            apart++;
            assert.ok(near > 2, `${what}: no place, but the drops come within ${near} cells`);
        }
    }
    assert.ok(met > 100 && apart > 100, `${met} meet, ${apart} don't`);
    t.diagnostic(`R6: ${met} meet, at most ${worst.toFixed(1)} cells from the middle of the drops. ${apart} don't`);
});

test('R7: a place begins when the drops of both jets get there, and glides to where it belongs', () => {
    const w = make(500, 260), jets = SETUPS['lava against water'].jets, d = w.flying.data;
    const end = judge(linesOf(w, jets), w)[0];
    // Both at once: nothing until the drops have flown 200 cells together.
    const first = Array.from({ length: 30 }, (_, t) => t).find(t => judge(linesOf(w, jets, [t, t]), w).length > 0);
    assert.ok(first >= 2 && first <= 4, `after ${first} ticks`);
    // The water comes 100 ticks later.
    let shown = [], jumps = 0;
    for (let t = 0; t < 200; t++) {
        const before = shown;
        shown = glide(before, judge(linesOf(w, jets, [t, t - 100]), w));
        if (t < 100) assert.deepEqual(shown, [], `after ${t} ticks`);
        if (before.length) { const far = Math.hypot(shown[0].x - before[0].x, shown[0].y - before[0].y); assert.ok(far <= 8 + 1e-9, `${far} cells`); jumps += far > 0; }
    }
    assert.ok(jumps > 3);
    close(shown[0].x, end.x, 1e-9, 'where it ends');
    assert.equal(d.length > 0 && w.flying.n, 0);
});

test('R7: what goes on from a place only gets as far as its drops have flown', () => {
    // Two waters join at 200, 130. The sand crosses their way 200 cells behind that.
    const w = make(600, 260), jets = [toward(200, 130, 100, 45, 'water'), toward(200, 130, 100, 315, 'water'), toward(400, 130, 100, 90, 'sand')];
    const meets = (ages, many) => judge(linesOf(w, jets, ages), w).some(({ seats }) => seats.length === many);
    const from = many => Array.from({ length: 60 }, (_, t) => t).find(t => meets([t, t, 100], many));
    const joined = from(2), crossed = from(3);
    // 200 cells at 50 cells per tick. What is joined at a right angle flies as fast as before.
    assert.ok(joined >= 2 && joined <= 3, `joined after ${joined} ticks`);
    assert.ok(crossed - joined >= 3 && crossed - joined <= 5, `crossed ${crossed - joined} ticks later`);
});

test('R7: a place glides when a jet gets stronger all at once', () => {
    const w = make(500, 260), at = force => judge(linesOf(w, [toward(250, 130, 100, 0, 'water', force), toward(250, 130, 100, 180, 'water', 0.75)]), w);
    let shown = at(0.5), ticks = 0;
    const [from] = shown, [to] = at(1);
    assert.ok(to.x - from.x > 60, 'it has a long way to go');
    while (Math.hypot(shown[0].x - to.x, shown[0].y - to.y) > 1e-9) {
        const [before] = shown;
        shown = glide(shown, at(1));
        assert.ok(Math.hypot(shown[0].x - before.x, shown[0].y - before.y) <= 8 + 1e-9);
        assert.equal(shown[0].share, to.share, 'the answer itself changes at once');
        assert.ok(++ticks < 60);
    }
    assert.ok(ticks >= 8);
    assert.deepEqual(glide(shown, []), []);
    assert.deepEqual(glide([], at(1)), at(1), 'a new one is where it belongs at once');
});
