// The jet: how force turns into speed, spread and power, and what it can do.

import { TYPE, BY_ID, HARD, SHADES, LIFE_MIN, LIFE_RANGE, START } from '../elements.js';
import { fly1 } from './flight.js';

const NO_LIMIT = 1200; // ticks; falling particles always land long before this
const between = ([a, b], t) => a + (b - a) * t;

export const canShoot = type => !!BY_ID[type].shot;

// Every step in force multiplies the speed, so both gentle and huge forces are easy
// to aim for. Force goes from 0 to 1.
export const speedFor = (shot, force) => Math.pow(shot.top, force);

// How hot a jet is at this share of its top speed. Friction heat grows with the square of
// the speed, as in real life, only much more of it, so that it matters.
export const jetTemp = ({ hot, rub }, rate, own) => hot ? hot[0] + hot[1] * rate : own + rub * rate * rate;

// How far to each side a jet can turn, in radians. Each material has a spread of its own,
// which gets narrower with more force. The setting goes from 0, a line, over 0.5, where it
// is left alone, to 1, a fan.
const WIDEST = 0.8;
export function spreadFor(shot, force, setting) {
    const own = shot.spread[1] + (shot.spread[0] - shot.spread[1]) * (1 - force) ** 1.5;
    return setting <= 0.5 ? own * setting * 2 : own + (WIDEST - own) * (setting * 2 - 1) ** 2;
}

// Shoot for one tick. dx, dy is the direction, with length 1.
export function shoot(w, x, y, dx, dy, force, type, setting = 0.5) {
    const { shot, life } = BY_ID[type];
    const speed = speedFor(shot, force);
    const width = between(shot.width, force), spread = spreadFor(shot, force, setting);
    const flow = between(shot.flow, force);
    // What is hot by itself is an ordinary flame or puff of steam again once it lands.
    const temp = shot.hot ? START[type] : jetTemp(shot, speed / shot.top, START[type]);
    for (let n = Math.floor(flow + w.rand()); n > 0; n--) {
        const turn = (w.rand() + w.rand() - 1) * spread; // most particles stay near the middle
        const v = speed * (0.93 + 0.14 * w.rand());
        const cos = Math.cos(turn) * v, sin = Math.sin(turn) * v;
        const side = (w.rand() - 0.5) * (width - 1);
        // A wide jet at the edge of the screen must not start outside it.
        const px = Math.max(0, Math.min(w.width - 0.01, x - dy * side)), py = Math.max(0, Math.min(w.height - 0.01, y + dx * side));
        const p = w.flying.add(px, py, dx * cos - dy * sin, dx * sin + dy * cos, type,
            Math.floor(w.rand() * SHADES), life ? LIFE_MIN[type] + w.rand() * LIFE_RANGE[type] : 0,
            shot.fuse ? between(shot.fuse, w.rand()) : NO_LIMIT, temp);
        if (p < 0) return;
        // Particles leave at different moments within the tick, so fast jets have no gaps.
        fly1(w, p, w.rand());
    }
}

// What one particle does at this share of its top speed. Energy grows with the
// square of the speed, like the wear from a real sandblaster or water jet.
export const punchAt = (shot, rate) => shot.punch * rate * rate;
// Joules in one hit. It grows even faster, so only a strong flame cuts.
export const heatAt = (shot, rate) => shot.heat ? shot.heat[0] + shot.heat[1] * rate ** 3 : 0;
export const BREAK_FROM = 0.008; // weaker hits than this never leave a mark

const MELTS = 700, VAPORIZES = 18000; // joules per hit that do this to stone soon enough to notice

// For the values beside the cursor.
export function describe(type, force) {
    const { shot } = BY_ID[type];
    const rate = speedFor(shot, force) / shot.top;
    const heat = heatAt(shot, rate), punch = punchAt(shot, rate);
    const stone = punch / HARD[TYPE.STONE] - BREAK_FROM, wood = punch / HARD[TYPE.WOOD] - BREAK_FROM;
    let effect;
    if (type === TYPE.STEAM) effect = wood > 0.04 ? 'Strips wood' : shot.mass * rate > 0.6 ? 'Blows piles away' : shot.gentle;
    else if (heat >= VAPORIZES) effect = 'Vaporizes stone';
    else if (heat >= MELTS) effect = 'Melts stone';
    else if (heat > 0) effect = shot.gentle;
    else if (stone > 0.05) effect = 'Cuts stone';
    else if (stone > 0) effect = 'Wears stone down';
    else if (wood > 0.05) effect = 'Cuts wood';
    else if (wood > 0) effect = 'Wears wood down';
    else if (punch / HARD[TYPE.GLASS] > BREAK_FROM * 2) effect = 'Breaks glass';
    else if (shot.mass * rate > 0.6) effect = 'Blows piles away';
    else effect = shot.gentle ?? 'Gentle push';
    return {
        name: shot.names[force < 0.4 ? 0 : force < 0.8 ? 1 : 2],
        metersPerSecond: speedFor(shot, force) * 1.2, // 120 ticks a second, 100 cells a meter
        effect
    };
}
