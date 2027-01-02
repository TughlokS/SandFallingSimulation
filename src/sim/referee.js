// Where the streams of several jets meet, and what goes on from there. It works with the middle
// lines and the power cards of the jets, and never with their drops, a random number or the
// clock. So the same jets always get the same answer, in whatever order they come.
//
//   traceLine   the way of one jet
//   judge       all places where jets meet, and what happens there
//   glide       moves the places of the last tick to those of this one

import { BY_ID } from '../elements.js';
import { follow, isInTheWay } from './jet.js';
import { DRIFTS } from './flight.js';
import { reactAll, keptAfter, meetAt, goOn } from './clash-power.js';

const EVERY = 8, MOST_POINTS = 24; // ticks between the points of a line
const DEEP = 12;       // cells. Meetings as close as this are one place
const REACH = 4;       // cells between the edges of two streams that still meet
const MARGIN = 4;      // cells that a place is wider than the widest stream there
const DRAW = 0.2;      // when less of three or more jets goes on, nothing does
const NOTHING = 0.02;  // the same for two jets, and a third one this faint changes nothing for two straight against each other
const MOST_ROUNDS = 12;
const HEAD_ON = -0.9998; // jets aimed this straight at each other (about 1 degree) cross just anywhere
const GLIDES = 8;      // cells per tick
const FAR = 2000;      // cells that a line is long where there is no world
const TINY = 1e-9;
const dist = (x, y) => Math.sqrt(x * x + y * y); // much faster than Math.hypot

// --- Lines ---

// Ticks that an average drop of it flies.
const lasts = type => { const { fuse } = BY_ID[type].shot; return fuse ? (fuse[0] + fuse[1]) / 2 : Infinity; };
// The same, but no longer than a line is.
export const lastsFor = type => Math.min(lasts(type), EVERY * (MOST_POINTS - 1));

// The way of an average drop of a jet that started `age` ticks ago: up to the first thing in the
// way, to where it burns out, or as far as the first drops have got. Returns { points, length }.
// A point is { x, y, at, ticks }: how many cells and ticks it is from the nozzle.
export function traceLine(w, x, y, dx, dy, { type, speed }, age = Infinity) {
    x = Math.max(0, Math.min(w.width - 0.01, x));
    y = Math.max(0, Math.min(w.height - 0.01, y));
    const { shot } = BY_ID[type], points = [{ x, y, at: 0, ticks: 0 }];
    const add = (x, y, ticks) => {
        const last = points.at(-1), cells = dist(x - last.x, y - last.y);
        if (cells > 0) points.push({ x, y, at: last.at + cells, ticks });
    };
    if (!isInTheWay(w, Math.floor(x), Math.floor(y))) {
        let ticks = 0;
        const end = follow(w, x, y, dx * speed, dy * speed, shot, Math.min(age, lastsFor(type)), () => true, (x, y, speed) => {
            if (++ticks % EVERY === 0) add(x, y, ticks);
            return shot.fuse && speed < DRIFTS;
        });
        add(end.x, end.y, end.ticks);
    }
    return { points, length: points.at(-1).at };
}
const straight = (x, y, dx, dy) => ({ points: [{ x, y, at: 0, ticks: 0 }, { x: x + dx * FAR, y: y + dy * FAR, at: FAR, ticks: 0 }], length: FAR });

// What the referee knows about a line. wide: half of its width where it starts.
// shares: among how many places its drops are shared out, which is 1 but for a ring.
function prepare({ points, length, age = Infinity }, rest) {
    const ways = [];
    for (let i = 1; i < points.length; i++) {
        const { x, y, at, ticks } = points[i - 1], next = points[i], cells = next.at - at;
        ways.push({
            x, y, at, ticks, cells, dx: (next.x - x) / cells, dy: (next.y - y) / cells, perCell: (next.ticks - ticks) / cells,
            left: Math.min(x, next.x), right: Math.max(x, next.x), top: Math.min(y, next.y), low: Math.max(y, next.y)
        });
    }
    let left = Infinity, right = -Infinity, top = Infinity, low = -Infinity;
    for (const way of ways) { left = Math.min(left, way.left); right = Math.max(right, way.right); top = Math.min(top, way.top); low = Math.max(low, way.low); }
    return { points, length, age, ways, left, right, top, low, shares: 1, places: [], ...rest };
}
// Are two lines, or parts of them, so far apart that they can't meet?
const isApart = (a, b, reach) => a.left > b.right + reach || b.left > a.right + reach || a.top > b.low + reach || b.top > a.low + reach;
const wayAt = ({ ways }, s) => { let i = 0; while (i < ways.length - 1 && s > ways[i + 1].at) i++; return ways[i]; };
const spotAt = (line, s) => { const way = wayAt(line, s), on = s - way.at; return { x: way.x + way.dx * on, y: way.y + way.dy * on }; };
const pushAt = (line, s) => line.push / (1 + s / line.grip);

// --- Two lines ---

const haveSame = (a, b) => a.seats.some(seat => b.seats.includes(seat));

// The share of its push that each line keeps when all of these meet, and what happens to each card.
// What goes on from a place may have changed there already, and only the rest of it can still change:
// boiled and hardened are the shares of a card that have. hot and cold are the shares that do now.
function react(lines) {
    const cards = lines.flatMap(line => line.cards);
    // Two lines may hold drops of the same jet. Those leave each other alone as well.
    const group = lines.map((_, i) => i);
    lines.forEach((line, i) => lines.forEach((other, k) => {
        if (k >= i || group[i] === group[k] || !haveSame(line, other)) return;
        const [from, to] = [group[i], group[k]];
        group.forEach((one, n) => { if (one === from) group[n] = to; });
    }));
    const all = reactAll(cards, lines.flatMap((line, i) => line.cards.map(() => group[i])));
    let n = 0;
    return lines.map(line => {
        let before = 0, after = 0;
        const reacted = all.slice(n, n += line.cards.length).map(card => {
            const { type, push, left, boiled = 0, hardened = 0 } = card, hot = card.hot * (1 - boiled), cold = card.cold * (1 - hardened);
            before += push * keptAfter(type, boiled, hardened);
            after += left / keptAfter(type, card.hot, card.cold) * keptAfter(type, boiled + hot, hardened + cold);
            return { card, hot, cold, boiled: boiled + hot, hardened: hardened + cold };
        });
        return { reacted, kept: before && after / before };
    });
}

// Where two lines touch for the first time, as cells along both, or null.
function touch(a, b) {
    const beside = (a.width + b.width) / 2, reach = beside + REACH, [firstA] = a.ways, [firstB] = b.ways;
    if (isApart(a, b, reach)) return null;
    let first = null, nearest = null;
    const found = (s, u, along) => { if (!first || s + u < first.s + first.u) first = { s, u, along }; };
    for (const p of a.ways) {
        if (isApart(p, b, reach)) continue;
        for (const q of b.ways) {
            if (isApart(p, q, reach)) continue;
            // One that fires into another from behind, or beside its nozzle. Curves of two speeds
            // cross only far behind it.
            if (p === firstA) { const u = fromNozzle(p, q, beside); if (u >= 0) found(p.at, u, 1); }
            if (q === firstB) { const s = fromNozzle(q, p, beside); if (s >= 0) found(s, q.at, 1); }
            const along = p.dx * q.dx + p.dy * q.dy, across = p.dx * q.dy - p.dy * q.dx;
            const ex = q.x - p.x, ey = q.y - p.y;
            if (Math.abs(across) > TINY) {
                const s = (ex * q.dy - ey * q.dx) / across, u = (ex * p.dy - ey * p.dx) / across;
                if (s >= -TINY && u >= -TINY && s <= p.cells + TINY && u <= q.cells + TINY) { found(p.at + Math.max(0, s), q.at + Math.max(0, u), along); continue; }
            }
            if (along >= -TINY) continue;
            // They pass each other. The closest two spots are at an end of one of them.
            const onA = ex * p.dx + ey * p.dy, onB = -(ex * q.dx + ey * q.dy);
            for (const [onP, onQ] of [[0, onB], [p.cells, onB + p.cells * along], [onA, 0], [onA + q.cells * along, q.cells]]) {
                const s = Math.max(0, Math.min(p.cells, onP)), u = Math.max(0, Math.min(q.cells, onQ));
                const far = dist(ex + q.dx * u - p.dx * s, ey + q.dy * u - p.dy * s);
                if (far > reach || (nearest && far >= nearest.far)) continue;
                // Two nozzles that fire away from each other don't meet.
                if (far > TINY && p === firstA && q === firstB && s === 0 && u === 0) continue;
                nearest = { s: p.at + s, u: q.at + u, along: -1, far };
            }
        }
    }
    return first ?? nearest;
}
// From the nozzle of one line to a part of another that flies about the same way: how far along
// that part they meet, or -1.
function fromNozzle({ x, y, dx, dy }, way, beside) {
    if (dx * way.dx + dy * way.dy < -TINY) return -1;
    const on = Math.max(0, Math.min(way.cells, (x - way.x) * way.dx + (y - way.y) * way.dy));
    return dist(way.x + way.dx * on - x, way.y + way.dy * on - y) <= beside ? way.at + on : -1;
}

// Can the two streams touch there, or is something between them?
function isOpen(w, p, q) {
    const steps = Math.ceil(2 * Math.max(Math.abs(q.x - p.x), Math.abs(q.y - p.y)));
    let cx = Math.floor(p.x), cy = Math.floor(p.y);
    for (let n = 1; n < steps; n++) {
        const x = Math.floor(p.x + (q.x - p.x) * n / steps), y = Math.floor(p.y + (q.y - p.y) * n / steps);
        if (isInTheWay(w, x, y) || (x !== cx && y !== cy && isInTheWay(w, x, cy) && isInTheWay(w, cx, y))) return false;
        cx = x;
        cy = y;
    }
    return true;
}

// Where two lines meet: { a, b, s, u, x, y, weight, cross }, with s and u in cells along a and b, or null.
function meeting(a, b, w) {
    const at = touch(a, b);
    if (!at) return null;
    let { s, u } = at;
    const spots = s => [spotAt(a, s), spotAt(b, at.s + at.u - s)];
    if (at.along < -TINY) {
        // Where both push the same, but only as far as both lines go and are within reach.
        const cells = s + u, [one, two] = react([a, b]), within = (a.width + b.width) / 2 + REACH + TINY;
        s = meetAt({ left: a.push * one.kept, grip: a.grip }, { left: b.push * two.kept, grip: b.grip }, cells);
        s = Math.max(cells - b.length, Math.min(a.length, s));
        const isNear = s => { const [p, q] = spots(s); return dist(p.x - q.x, p.y - q.y) <= within; };
        if (!isNear(s)) {
            let near = at.s, far = s;
            for (let n = 0; n < 24; n++) { const half = (near + far) / 2; if (isNear(half)) near = half; else far = half; }
            s = near;
        }
        u = cells - s;
    }
    const [p, q] = spots(s);
    if (w && !isOpen(w, p, q)) return null;
    // In the middle, or nearer to the stronger one.
    const one = pushAt(a, s) + TINY, two = pushAt(b, u) + TINY, weight = one + two;
    const x = (p.x * one + q.x * two) / weight, y = (p.y * one + q.y * two) / weight;
    // Jets that go through one point meet in one place, however far the stronger ones push the
    // others back there. So a meeting also knows where the two lines themselves cross. What goes on
    // from a place often flies almost beside another line, and where those cross says nothing.
    let cross = { s, u, x, y };
    const isOwn = a.seats.length === 1 && b.seats.length === 1, isHeadOn = at.along <= HEAD_ON;
    if (isOwn && !isHeadOn) {
        const [p, q] = spots(at.s);
        cross = { s: at.s, u: at.u, x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
    }
    return y < 0 ? null : { a, b, s, u, x, y, weight, cross, own: isOwn && isHeadOn ? cross : null }; // nobody sees what flies above the screen
}

// --- All of them ---

const spotOn = (m, line) => m.a === line ? m.s : m.b === line ? m.u : Infinity;
function linesOf(group) {
    const lines = new Set();
    for (const { a, b } of group) lines.add(a).add(b);
    return [...lines].sort((a, b) => a.rank - b.rank);
}

// What happens where some lines meet, and the line that goes on from there, if there is one.
function solve(group, w) {
    const ins = linesOf(group), spots = ins.map(line => Math.min(...group.map(m => spotOn(m, line)))), met = react(ins);
    let weight = 0, x = 0, y = 0, half = 0;
    for (const m of group) { weight += m.weight; x += m.x * m.weight; y += m.y * m.weight; }
    x /= weight;
    y /= weight;
    ins.forEach((line, i) => { half = Math.max(half, line.wide + line.turn * spots[i]); });
    // Every stream has to get there. Where two of them would push the place out of the way of a
    // third, it stays closer to where they cross.
    if (ins.length > 2) {
        const from = ins.map(line => Math.min(...group.map(m => crossOn(m, line)))), to = [...spots], far = { x, y };
        let cx = 0, cy = 0;
        for (const { cross } of group) { cx += cross.x / group.length; cy += cross.y / group.length; }
        const pull = share => { x = cx + (far.x - cx) * share; y = cy + (far.y - cy) * share; ins.forEach((_, i) => { spots[i] = from[i] + (to[i] - from[i]) * share; }); };
        const isHit = () => ins.every((line, i) => { const p = spotAt(line, spots[i]), { dx, dy } = wayAt(line, spots[i]); return Math.abs((x - p.x) * dy - (y - p.y) * dx) <= half; });
        if (!isHit()) {
            let near = 0, out = 1;
            for (let n = 0; n < 16; n++) { const share = (near + out) / 2; pull(share); if (isHit()) near = share; else out = share; }
            pull(near);
        }
    }
    const ways = ins.map((line, i) => wayAt(line, spots[i]));
    const pushes = ins.map((line, i) => pushAt(line, spots[i]) * met[i].kept / line.shares);
    const on = goOn(ins.map(({ speed }, i) => ({ push: pushes[i], dx: ways[i].dx, dy: ways[i].dy, speed })));
    // In a ring, drops of one jet may come in on two lines. Then the larger part of them says what happens.
    const most = new Map();
    ins.forEach((line, i) => met[i].reacted.forEach(({ card: { flow, choke, wear }, hot, cold }, k) => {
        const seat = line.seats[k], drops = flow / line.shares;
        if (!(most.get(seat)?.drops >= drops)) most.set(seat, { line, drops, answer: { hot, cold, choke, wear, part: 1 / line.shares } });
    }));
    const seats = [...most.keys()], answers = [...most.values()].map(({ answer }) => answer), cards = [];
    if (on.share < (seats.length > 2 ? DRAW : NOTHING)) on.share = on.dx = on.dy = 0;
    const place = { x, y, half: half + MARGIN / 2, seats, answers, ...on, part: Math.min(...answers.map(({ part }) => part)) };
    const solved = { place, group, ins, spots, from: [...most.values()].map(({ line }) => line), out: null, key: ins.map(({ key }) => key).sort().join('+') };
    if (on.share === 0) return solved;
    // The strongest stream says how the rest flies on. Equal ones may differ by a rounding.
    let best = 0;
    pushes.forEach((push, i) => { if (push > pushes[best] * (1 + TINY) || (push >= pushes[best] * (1 - TINY) && ins[i].type < ins[best].type)) best = i; });
    const { type } = ins[best], ticks = ins.map((_, i) => ways[i].ticks + (spots[i] - ways[i].at) * ways[i].perCell);
    const age = Math.min(lasts(type) - ticks[best], ...ins.map((line, i) => line.age - ticks[i]));
    const line = w ? traceLine(w, x, y, on.dx, on.dy, { type, speed: on.speed }, age) : straight(x, y, on.dx, on.dy);
    if (line.length === 0) return solved;
    // Each jet goes on with its share of the drops, and with the heat that it hasn't used up.
    ins.forEach((from, i) => met[i].reacted.forEach(({ card, boiled, hardened }) => {
        const share = on.share / from.shares, { type, rate, flow, push, gives, takes } = card;
        // Of what it could still give and take when it came in.
        const rest = (now, before = 0) => before < 1 ? (1 - now) / (1 - before) : 0;
        cards.push({ type, rate, boiled, hardened, flow: flow * share, push: push * share, gives: gives * share * rest(hardened, card.hardened), takes: takes * share * rest(boiled, card.boiled) });
    }));
    const all = pushes.reduce((sum, push) => sum + push, 0), mean = of => ins.reduce((sum, line, i) => sum + pushes[i] * of(line, i), 0) / all;
    solved.out = prepare({ ...line, age }, {
        key: `(${solved.key})`, type, seats: ins.flatMap(line => line.seats), cards, speed: on.speed, push: all * on.share,
        // It thins out from here as its streams did, so a faint one that crosses a strong one changes nothing.
        grip: 1 / mean((line, i) => 1 / (line.grip + spots[i])),
        width: Math.max(...ins.map(({ width }) => width)), wide: half, turn: mean(({ turn }) => turn)
    });
    return solved;
}

const crossOn = (m, line) => m.a === line ? m.cross.s : m.b === line ? m.cross.u : Infinity;
// Do the lines of two meetings cross in the same spot?
const sameCross = ({ a, b, cross }, o) => dist(cross.x - o.cross.x, cross.y - o.cross.y) <= DEEP || Math.abs(cross.s - crossOn(o, a)) <= DEEP || Math.abs(cross.u - crossOn(o, b)) <= DEEP;
// Two jets straight against each other cross all along. If others go through both of them in one
// spot, all meet there: in the one closest to where the two meet, or in none if two are as close.
// A faint one changes nothing for them.
function crossHeadOn(meetings) {
    const all = meetings.filter(({ a, b, own }) => !own && a.seats.length === 1 && b.seats.length === 1);
    for (const m of meetings) if (m.own) {
        const { a, b, own } = m, spots = [];
        for (const one of all) for (const two of all) {
            const c = one.a === a ? one.b : one.b === a ? one.a : null;
            if (!c || !(two.a === b && two.b === c || two.b === b && two.a === c)) continue;
            const s = crossOn(one, a), u = crossOn(two, b), x = (one.cross.x + two.cross.x) / 2, y = (one.cross.y + two.cross.y) / 2;
            if (dist(one.cross.x - two.cross.x, one.cross.y - two.cross.y) > DEEP || pushAt(c, (crossOn(one, c) + crossOn(two, c)) / 2) < NOTHING * Math.max(pushAt(a, s), pushAt(b, u))) continue;
            spots.push({ s, u, x, y, far: dist(x - own.x, y - own.y) });
        }
        const best = spots.reduce((best, spot) => best && best.far <= spot.far ? best : spot, null);
        m.cross = !best || spots.some(({ x, y, far }) => far < best.far + DEEP && dist(x - best.x, y - best.y) > DEEP) ? own : best;
    }
}
// If not, are they close to each other anyway, or close on a line that both have?
const isTogether = (m, o) => sameCross(m, o) || dist(m.x - o.x, m.y - o.y) <= DEEP || Math.abs(m.s - spotOn(o, m.a)) <= DEEP || Math.abs(m.u - spotOn(o, m.b)) <= DEEP;
function groupsOf(meetings) {
    const left = new Set(meetings), groups = [];
    for (const m of left) {
        const group = [m];
        left.delete(m);
        for (const one of group) for (const other of left) if (isTogether(one, other)) { group.push(other); left.delete(other); }
        groups.push(group);
    }
    return groups;
}

// Meetings in rings, where each one waits for the next, and nothing else comes before them.
function ringsOf(meetings, before) {
    const reached = new Map(meetings.map(m => {
        const seen = new Set(before.get(m));
        for (const o of seen) for (const next of before.get(o)) seen.add(next);
        return [m, seen];
    }));
    return meetings.filter(m => [...reached.get(m)].every(o => reached.get(o).has(m)));
}

// judge, with the lines up to where they end and the number of rounds it took.
export function referee(lines, w = null) {
    // By place and angle, so that not even rounding depends on which jet came first.
    const open = lines.filter(({ length }) => length > 0).map(line => {
        const { type, speed, push, grip, width, turn } = line.card;
        return prepare(line, { seats: [line.seat], cards: [line.card], type, speed, push, grip, width, turn, wide: width / 2 });
    });
    open.sort((one, two) => {
        const [a] = one.ways, [b] = two.ways;
        return a.x - b.x || a.y - b.y || a.dx - b.dx || a.dy - b.dy || one.type - two.type || one.push - two.push || one.turn - two.turn || one.length - two.length;
    });
    let solved = [], all = [], rank = 0, rounds = 0;
    const live = new Set(), undone = new Set(), shared = new Map(), trimmed = new Set();
    const enter = line => {
        line.rank = rank++;
        line.key ??= String(line.rank);
        line.shares = shared.get(line.key) ?? 1;
        for (const other of live) if (!haveSame(other, line)) { const m = meeting(other, line, w); if (m) all.push(m); }
        live.add(line);
    };
    const undo = old => {
        if (!solved.includes(old)) return;
        solved = solved.filter(one => one !== old);
        for (const line of old.ins) {
            line.places = line.places.filter(one => one !== old);
            if (!line.places.length) line.shares = shared.get(line.key) ?? 1;
        }
        if (old.out) {
            live.delete(old.out);
            all = all.filter(({ a, b }) => a !== old.out && b !== old.out);
            for (const one of old.out.places) undo(one);
        }
        if (old.ring) for (const one of solved) if (one.ring === old.ring) undo(one);
    };
    const share = (line, many) => { shared.set(line.key, many); line.shares = many; };
    // Would a meeting there come too late on this line, or is there a place already?
    const endOf = line => Math.max(...line.places.map(({ ins, spots }) => spots[ins.indexOf(line)]));
    const isFree = (line, s) => {
        if (!line.places.length) return true;
        if (line.shares > 1) return line.places.length < line.shares && line.places.every(({ ins, spots }) => Math.abs(spots[ins.indexOf(line)] - s) > DEEP);
        const end = endOf(line);
        return s < end - DEEP || (s <= end + DEEP && !undone.has(line.places[0].key));
    };
    for (const line of open) enter(line);
    while (rounds < MOST_ROUNDS) {
        const meetings = all.filter(({ a, b, s, u }) => isFree(a, s) && isFree(b, u) && !a.places.some(one => b.places.includes(one)));
        if (!meetings.length) {
            // One of the places that shared a line may be gone by now. The others are solved again, once.
            const spare = [...live].filter(line => line.places.length && line.places.length < line.shares && !trimmed.has(line.key)).map(line => ({ line, many: line.places.length, old: line.places }));
            if (!spare.length) break;
            for (const { old } of spare) for (const one of old) undo(one);
            for (const { line, many } of spare) { trimmed.add(line.key); share(line, many); }
            continue;
        }
        crossHeadOn(meetings);
        // Those that come first on both of their lines are solved first, with all that cross in the same spot.
        const before = new Map(meetings.map(m => [m, meetings.filter(o => ((m.a.shares === 1 && spotOn(o, m.a) < m.s - DEEP) || (m.b.shares === 1 && spotOn(o, m.b) < m.u - DEEP)) && !sameCross(m, o))]));
        let ready = meetings.filter(m => before.get(m).length === 0), ring = 0;
        if (!ready.length) { ring = rounds + 1; ready = ringsOf(meetings, before); }
        // A line that ended further on: that place is solved again, once. After that both share the
        // line, and so they do at once when the older place is what made the newer one.
        const ends = (m, isLate) => [m.a, m.b].filter(line => line.shares === 1 && line.places.length && spotOn(m, line) < endOf(line) - DEEP === isLate);
        const cuts = ready.flatMap(m => ends(m, true).map(line => ({ m, line, old: line.places[0] })));
        if (cuts.length) {
            for (const { old } of cuts) undo(old);
            for (const { m, line, old } of cuts) if (undone.has(old.key) || !live.has(m.a) || !live.has(m.b)) share(line, 2);
            for (const { old } of cuts) undone.add(old.key);
            continue;
        }
        rounds++;
        // What comes to a place that is there already joins it, and that place is solved again as well.
        const joined = new Set(ready.flatMap(m => ends(m, false).flatMap(line => line.places)));
        for (const old of joined) { undone.add(old.key); undo(old); }
        const groups = groupsOf([...ready, ...[...joined].flatMap(({ group }) => group)].filter(({ a, b }) => live.has(a) && live.has(b)));
        const wants = new Map(); // how many of them each line goes to
        for (const group of groups) for (const line of linesOf(group)) wants.set(line, (wants.get(line) ?? 0) + 1);
        // Places that took too large a part are solved again.
        const tooFew = [...wants].map(([line, more]) => ({ line, many: line.places.length + more, old: line.places })).filter(({ line, many, old }) => old.length && many > line.shares);
        if (tooFew.length) {
            for (const { old } of tooFew) for (const one of old) undo(one);
            for (const { line, many } of tooFew) share(line, many);
            continue;
        }
        for (const [line, more] of wants) line.shares = Math.max(line.shares, more);
        for (const one of groups.map(group => solve(group, w))) {
            one.ring = ring;
            solved.push(one);
            for (const line of one.ins) line.places.push(one);
            if (one.out) enter(one.out);
        }
    }
    for (const line of live) if (line.places.length) {
        line.length = endOf(line);
        // A place may be gone that had a share of this line. The others get what is left of it, so
        // that no drop flies on.
        if (line.places.length === line.shares) continue;
        line.shares = line.places.length;
        for (const { place, from } of line.places) {
            place.answers.forEach((answer, i) => { if (from[i] === line) answer.part = 1 / line.shares; });
            place.part = Math.min(...place.answers.map(({ part }) => part));
        }
    }
    return { places: solved.map(({ place }) => place), lines: [...live], rounds };
}

// All places where jets meet. A line is what traceLine returns with the card of the jet and its
// seat, and age if it only started: { seat, card, points, length, age }. Without a world
// nothing is in the way, and what goes on flies straight.
//
// Returns places, in an order that says nothing:
//   x, y, half       its middle, and how far it reaches to each side
//   seats, answers   which jets have drops there, and for each one what becomes of them: the
//                    shares hot, cold, choke and wear of reactAll, and part, the share of its
//                    drops that this place takes
//   share            of all drops there that goes on, in direction dx, dy with this speed
//   part             the smallest part of a jet. Less than 1 only in a ring, where each place
//                    gets an equal share of the drops
export const judge = (lines, w = null) => referee(lines, w).places;

// The places that are shown after one more tick: what happens there changes at once, and they
// move to where they belong bit by bit. Places belong together when the same jets meet there.
export function glide(before, now) {
    const sign = ({ seats }) => seats.reduce((bits, seat) => bits | 1 << seat, 0), left = new Set(before);
    return now.map(place => {
        let from = null, far = Infinity;
        for (const old of left) {
            const cells = dist(place.x - old.x, place.y - old.y);
            if (sign(old) === sign(place) && cells < far) { from = old; far = cells; }
        }
        left.delete(from);
        if (far <= GLIDES || !from) return place;
        const share = GLIDES / far;
        return { ...place, x: from.x + (place.x - from.x) * share, y: from.y + (place.y - from.y) * share };
    });
}
