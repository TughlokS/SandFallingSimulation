// The jet: how force turns into speed, spread and power, and what it can do.

import { TYPE, BY_ID, HARD, OPEN, SHADES, LIFE_MIN, LIFE_RANGE, START, GONE_AT, MAX_TEMP } from '../elements.js';
import { fly1, dragAt, pullOn } from './flight.js';
import { isFalling } from './impact.js';
import { bolt, beam, FULL } from './electric.js';
import { shootLight, lightHits } from './light.js';
import { MARK } from './flying.js';
import { CHUNK_BITS } from './chunks.js';

const CELLS_PER_METER = 100, TICKS_PER_SECOND = 120;
const NO_LIMIT = 1200; // ticks; falling particles always land long before this
const between = ([a, b], t) => a + (b - a) * t;

export const canShoot = type => !!BY_ID[type].shot;

// Every step in force multiplies the speed, so both gentle and huge forces are easy
// to aim for. Force goes from 0 to 1.
export const speedFor = (shot, force) => shot.light ? shot.top : Math.pow(shot.top, drive(shot, force));
// What a force does inside the jet. A material with a limit never gets all of its power.
const drive = (shot, force) => force * (shot.limit ?? 1);

// How hot a jet is at this share of its top speed. Friction heat grows with the square of
// the speed, as in real life, only much more of it, so that it matters.
export const jetTemp = ({ hot, rub }, rate, own) => hot ? hot[0] + hot[1] * rate : own + rub * rate * rate;

// Light gets hotter with the force itself: a little at first, and then all at once.
export const lightTemp = ({ light: { hot: [cold, evenly, gains, curve] } }, force) => cold + evenly * force + gains * force ** curve;
export const lightJoules = ({ light: { joules: [least, gains, curve] } }, force) => least + gains * force ** curve;

// How far to each side a jet can turn, in radians. Each material has a spread of its own,
// which gets narrower with more force. The setting goes from 0, a line, over 0.5, where it
// is left alone, to 1, a fan.
const WIDEST = 0.8;
export function spreadFor(shot, force, setting) {
    const own = shot.spread[1] + (shot.spread[0] - shot.spread[1]) * (1 - drive(shot, force)) ** 1.5;
    return setting <= 0.5 ? own * setting * 2 : own + (WIDEST - own) * (setting * 2 - 1) ** 2;
}

// How far bolts have joined into one straight beam, 0 to 1. A narrow spread helps, and a
// fan never does.
const JOINS = [0.55, 0.88]; // force
export function focusOf(force, setting, to = JOINS[1]) {
    const narrow = Math.max(0, 1 - setting * 2), wide = Math.max(0, setting * 2 - 1);
    const t = Math.max(0, Math.min(1, (force - JOINS[0]) / (to - JOINS[0]) + 0.6 * narrow));
    return t * t * (3 - 2 * t) * (1 - wide);
}
// How much loose bolts bend toward what conducts. At full force nothing turns them.
const bendOf = force => 1 - force * force;
// In cells. The more bolts have joined, the further they get together, and one line has no end.
const reachOf = (shot, force, focus) => focus === 1 ? Infinity : between(shot.reach, force) * (1 + 1.5 * focus ** 3);
const beamHeat = (shot, focus) => shot.beam.joules * focus ** 3;
const beamTemp = (shot, focus) => shot.beam.hot[0] + shot.beam.hot[1] * focus;

// Shoot for one tick. dx, dy is the direction, with length 1. late: this is the second of two
// ticks that go at once, which matters to light. mark: which jet this is, see clash.js, or 0.
export function shoot(w, x, y, dx, dy, force, type, setting = 0.5, late = false, mark = 0) {
    const { shot, life } = BY_ID[type];
    const speed = speedFor(shot, force);
    const power = drive(shot, force);
    const width = between(shot.width, power), spread = spreadFor(shot, force, setting);
    let flow = between(shot.flow, power), focus = 0;
    if (shot.light) return shootLight(w, x, y, dx, dy, flow, width, spread, lightJoules(shot, force), lightTemp(shot, force), late);
    if (shot.beam) {
        focus = focusOf(force, setting);
        if (focus > 0) beam(w, x, y, dx, dy, reachOf(shot, force, focus), chargeOf(force), focus, focusOf(force, setting, 1), beamHeat(shot, focus), beamTemp(shot, focus), heatAt(shot, force));
        flow *= 1 - focus; // the rest still goes its own way, closer and closer to the beam
    }
    // What is hot by itself is an ordinary flame or puff of steam again once it lands.
    const temp = shot.hot ? START[type] : jetTemp(shot, speed / shot.top, START[type]);
    for (let n = mark ? w.clash.drops(mark, flow) : Math.floor(flow + w.rand()); n > 0; n--) {
        const turn = (w.rand() + w.rand() - 1) * spread * (1 - 0.7 * focus); // most particles stay near the middle
        const v = speed * (0.93 + 0.14 * w.rand());
        const cos = Math.cos(turn) * v, sin = Math.sin(turn) * v;
        const side = (w.rand() - 0.5) * (width - 1);
        // A wide jet at the edge of the screen must not start outside it.
        const px = Math.max(0, Math.min(w.width - 0.01, x - dy * side)), py = Math.max(0, Math.min(w.height - 0.01, y + dx * side));
        if (shot.reach) { bolt(w, px, py, Math.atan2(dy, dx) + turn, between(shot.reach, force), chargeOf(force), heatAt(shot, force), bendOf(force), focus); continue; }
        const p = w.flying.add(px, py, dx * cos - dy * sin, dx * sin + dy * cos, type,
            Math.floor(w.rand() * SHADES), life ? LIFE_MIN[type] + w.rand() * LIFE_RANGE[type] : 0,
            shot.fuse ? between(shot.fuse, w.rand()) : NO_LIMIT, temp);
        if (p < 0) return;
        w.flying.data[p + MARK] = mark;
        // Particles leave at different moments within the tick, so fast jets have no gaps.
        fly1(w, p, w.rand());
    }
}

// Of a bolt from the jet, up to FULL.
const chargeOf = force => FULL * (0.05 + 0.95 * force * force);

// What one particle does at this share of its top speed. Energy grows with the
// square of the speed, like the wear from a real sandblaster or water jet.
export const punchAt = (shot, rate) => shot.punch * rate * rate;
// Joules in one hit. It grows even faster, so only a strong flame cuts.
export const heatAt = (shot, rate) => shot.heat ? shot.heat[0] + shot.heat[1] * rate ** 3 : 0;
export const BREAK_FROM = 0.008; // weaker hits than this never leave a mark

// A jet coats what it hits with its own material. A layer this thin is looked through.
const OWN_LAYER = 6; // cells

// Does this cell stop a jet? Drops that fall across it don't.
export const isInTheWay = (w, x, y) => !OPEN[w.cells[y * w.width + x]] && !isFalling(w, y * w.width + x, y);

// The way of one drop from the middle of a jet, for some ticks. It flies like a particle, see
// fly1, until it leaves the world or one of these two returns true:
//   meets(x, y, corner)   for each cell that is in the way. corner: it only got stuck between two
//   ticked(x, y, speed)   after each tick
// Returns the last place before that, and after how many ticks: { x, y, ticks }.
export function follow(w, x, y, vx, vy, shot, ticks, meets, ticked) {
    const { cells, width, height } = w;
    const pull = pullOn(shot);
    let cx = Math.floor(x), cy = Math.floor(y), speed = Math.sqrt(vx * vx + vy * vy), t = 0; // faster than hypot
    for (; t < ticks; t++) {
        const keep = 1 - dragAt(shot, speed);
        vx *= keep;
        vy = vy * keep + pull;
        speed = Math.sqrt(vx * vx + vy * vy);
        const toX = x + vx, toY = y + vy;
        if (!isAllOpen(w, x, y, toX, toY)) {
            const steps = Math.max(1, Math.ceil(Math.max(Math.abs(vx), Math.abs(vy))));
            for (let s = 1; s <= steps; s++) {
                const tx = Math.floor(x + vx * s / steps), ty = Math.floor(y + vy * s / steps);
                if (tx === cx && ty === cy) continue;
                if (tx < 0 || tx >= width || ty >= height || (ty >= 0 && (
                    (!OPEN[cells[ty * width + tx]] && isInTheWay(w, tx, ty) && meets(tx, ty, false)) ||
                    (tx !== cx && ty !== cy && cy >= 0 && isInTheWay(w, tx, cy) && isInTheWay(w, cx, ty) && meets(tx, cy, true))))) {
                    return { x: x + vx * (s - 1) / steps, y: y + vy * (s - 1) / steps, ticks: t + (s - 1) / steps };
                }
                cx = tx;
                cy = ty;
            }
        }
        x = toX;
        y = toY;
        cx = Math.floor(x);
        cy = Math.floor(y);
        if (ticked?.(x, y, speed)) return { x, y, ticks: t + 1 };
    }
    return { x, y, ticks: t };
}
// Is there nothing in any chunk between two places that could be in the way? Most of the way of a
// jet is like that, and then nobody has to look at the cells.
const SOLID = OPEN.reduce((all, open, type) => open ? all : all | 1 << type, 0); // kinds, see World.kinds
function isAllOpen({ kinds, chunksX, width, height }, x, y, toX, toY) {
    const left = Math.min(x, toX), right = Math.max(x, toX), low = Math.max(y, toY);
    if (left < 0 || right >= width || low >= height) return false;
    for (let cy = Math.max(0, Math.min(y, toY)) >> CHUNK_BITS; cy <= low >> CHUNK_BITS; cy++) {
        for (let cx = left >> CHUNK_BITS; cx <= right >> CHUNK_BITS; cx++) if (kinds[cy * chunksX + cx] & SOLID) return false;
    }
    return true;
}

// The first thing in the way of the middle of a jet, as { x, y }, or null.
export function firstHit(w, x, y, dx, dy, force, type, setting = 0.5) {
    const { shot } = BY_ID[type], speed = speedFor(shot, force);
    if (shot.light) {
        const at = lightHits(w, x, y, dx, dy);
        return at && hottestNear(w, at.x, at.y);
    }
    const most = shot.reach ? reachOf(shot, force, focusOf(force, setting)) / speed : shot.fuse ? shot.fuse[1] : NO_LIMIT;
    let hit = null, coat = null, depth = 0;
    follow(w, x, y, dx * speed, dy * speed, shot, most, (tx, ty, corner) => {
        if (!corner && w.cells[ty * w.width + tx] === type) {
            coat ??= { x: tx, y: ty };
            return ++depth > OWN_LAYER;
        }
        hit = { x: tx, y: ty };
        return true;
    });
    const at = hit ?? coat;
    return at && hottestNear(w, at.x, at.y);
}

// A jet is wider than one cell, and never hits the same one for long.
const NEAR = 3;
function hottestNear(w, x, y) {
    const { cells, temp, width, height } = w, type = cells[y * width + x];
    let best = y * width + x;
    for (let ny = Math.max(0, y - NEAR); ny <= Math.min(height - 1, y + NEAR); ny++) {
        for (let nx = Math.max(0, x - NEAR); nx <= Math.min(width - 1, x + NEAR); nx++) {
            const n = ny * width + nx;
            if (cells[n] === type && temp[n] > temp[best]) best = n;
        }
    }
    return { x: best % width, y: Math.floor(best / width) };
}

// What does this to stone soon enough to notice.
const MELTS = 2000;      // joules per tick
const VAPORIZES = 18000; // joules per hit

// For the values beside the cursor.
export function describe(type, force, setting = 0.5) {
    const { shot } = BY_ID[type];
    if (shot.reach) {
        const focus = focusOf(force, setting);
        const beamed = beamHeat(shot, focus), joules = heatAt(shot, force) * between(shot.flow, force) * (1 - focus) + beamed;
        return {
            volts: 1000 * 10 ** (4 * force),
            reach: reachOf(shot, force, focus) / CELLS_PER_METER, // about, for bolts
            celsius: focus > 0 ? Math.round(beamTemp(shot, focus)) : null, // loose bolts have no one temperature
            effect: beamed >= GONE_AT[TYPE.STONE] ? 'Vaporizes stone' : joules >= MELTS ? 'Melts stone' : shot.gentle
        };
    }
    if (shot.light) {
        const celsius = Math.round(lightTemp(shot, force)), joules = lightJoules(shot, force);
        return { celsius, effect: celsius > MAX_TEMP ? 'Vaporizes stone' : joules * between(shot.flow, force) >= MELTS ? 'Melts stone' : shot.gentle };
    }
    const rate = speedFor(shot, force) / shot.top;
    const heat = heatAt(shot, rate), punch = punchAt(shot, rate);
    const stone = punch / HARD[TYPE.STONE] - BREAK_FROM, wood = punch / HARD[TYPE.WOOD] - BREAK_FROM;
    let effect;
    if (shot.hot?.[0] < 0) effect = shot.gentle;
    else if (type === TYPE.STEAM) effect = wood > 0.04 ? 'Strips wood' : shot.mass * rate > 0.6 ? 'Blows piles away' : shot.gentle;
    else if (heat >= VAPORIZES) effect = 'Vaporizes stone';
    else if (heat * between(shot.flow, drive(shot, force)) >= MELTS) effect = 'Melts stone';
    else if (heat > 0) effect = shot.gentle;
    else if (stone > 0.05) effect = 'Cuts stone';
    else if (stone > 0) effect = 'Wears stone down';
    else if (wood > 0.05) effect = 'Cuts wood';
    else if (wood > 0) effect = 'Wears wood down';
    else if (punch / HARD[TYPE.GLASS] > BREAK_FROM * 2) effect = 'Breaks glass';
    else if (shot.mass * rate > 0.6) effect = 'Blows piles away';
    else effect = shot.gentle ?? 'Gentle push';
    return {
        celsius: Math.round(jetTemp(shot, rate, START[type])),
        metersPerSecond: speedFor(shot, force) * TICKS_PER_SECOND / CELLS_PER_METER,
        effect
    };
}
