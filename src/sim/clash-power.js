// How strong a jet is, and what is left of several that meet. Only formulas: nothing here
// reads the world, a random number or the clock, so the same jets always get the same answer.
//
//   cardOf     what one jet can do
//   reactAll   what jets that meet do to each other, all at once
//   meetAt     where two that fire at each other meet
//   goOn       which share of all of them goes on, and where

import { TYPE, BY_ID, STATE, STATE_OF, CAP, START, LIFE_MIN, LOW_DONE, HIGH_DONE } from '../elements.js';
import { speedFor, spreadFor, jetTemp, heatAt } from './jet.js';

const { SAND, WATER, FIRE, SMOKE, STEAM, ACID, LAVA, ASH, NANOBOT, GRAVEL, WET_SAND, SLUDGE, NITROGEN, MOLTEN_METAL } = TYPE;

// What decides who beats whom, beside the numbers in elements.js. After a change here, look
// at what `node perf/balance.mjs` says.
const LONGEST_GRIP = 400; // cells after which a jet with no spread has half its push left
// By material: the share of its push that it keeps when all of it has boiled, melted or
// burned, and when all of it has hardened or gone out. 1 for what isn't here.
const KEEPS_HOT = table({ [WATER]: 0.5, [ACID]: 0.5, [SLUDGE]: 0.5, [WET_SAND]: 0.75, [ASH]: 0.25, [NANOBOT]: 0.25 }, 1);
const KEEPS_COLD = table({ [LAVA]: 0.5, [MOLTEN_METAL]: 0.5, [FIRE]: 0.1 }, 1);
// How well it puts out a flame that is as strong as itself, and what a flame loses at most.
// Except for water, these are the numbers that CHOKES in impact.js has.
const CHOKES = table({
    [WATER]: 1, [NITROGEN]: 0.85, [SLUDGE]: 0.65, [WET_SAND]: 0.55, [STEAM]: 0.4, [ACID]: 0.4,
    [SAND]: 0.37, [GRAVEL]: 0.29, [ASH]: 0.25, [SMOKE]: 0.12
}, 0);
const CHOKED = 0.9;
// The share of its push that a stream keeps when these shares of it have changed.
export const keptAfter = (type, hot, cold) => (1 - (1 - KEEPS_HOT[type]) * hot) * (1 - (1 - KEEPS_COLD[type]) * cold);
const GRINDS = 0.7;        // share of a grain's push that a far harder one takes at top speed
const BOTS_EAT = 0.5;      // of a stream, at most
const ACID_EATS_BOTS = 0.4;
const DRYING = 12;         // joules for each unit of water in a grain, as in thermal.js

function table(values, rest) {
    return Float64Array.from({ length: 32 }, (_, type) => values[type] ?? rest);
}
const between = ([a, b], t) => a + (b - a) * t;

// Joules that one drop takes before it has changed for good.
function takesUp(type, celsius) {
    const c = CAP[type], { reacts } = BY_ID[type].heat ?? {};
    if (type === WET_SAND || type === SLUDGE) return c * Math.max(0, 100 - celsius) - DRYING * LIFE_MIN[type];
    if (reacts) return c * (reacts - START[type]);
    return HIGH_DONE[type] < Infinity ? c * Math.max(0, HIGH_DONE[type] - celsius) : 0;
}
// Joules that one drop gives away until it has hardened.
const givesOff = (type, celsius) => LOW_DONE[type] > -Infinity ? CAP[type] * Math.max(0, celsius - LOW_DONE[type]) : 0;

// The power card of a jet. Force and spread go from 0 to 1, as in shoot.
//   flow: drops per tick      speed: cells per tick      rate: share of its top speed
//   width: of the nozzle      turn: how far a drop turns to each side at most, in radians
//   push: at the nozzle       grip: cells after which half of it is left
//   gives, takes: joules per tick, until all of it has changed
export function cardOf(type, force, spread) {
    const { shot } = BY_ID[type], power = force * (shot.limit ?? 1);
    const speed = speedFor(shot, force), rate = speed / shot.top, { mass } = shot;
    const flow = between(shot.flow, power), width = between(shot.width, power), turn = spreadFor(shot, force, spread);
    // Flames and gases pass on a fixed number of joules, and cold ones take as many.
    const celsius = jetTemp(shot, rate, START[type]), joules = shot.hot ? heatAt(shot, rate) : 0, cold = type === NITROGEN;
    const gives = shot.hot ? cold ? 0 : joules : givesOff(type, celsius);
    const takes = shot.hot ? cold ? joules : 0 : takesUp(type, celsius);
    return {
        type, flow, speed, rate, mass, width, turn,
        push: flow * mass * speed,
        grip: 1 / (1 / LONGEST_GRIP + turn / Math.max(1, width)),
        gives: flow * gives, takes: flow * takes
    };
}

const isHot = type => type === LAVA || type === MOLTEN_METAL || type === FIRE || type === STEAM;
const heats = (a, b) => isHot(a) ? !isHot(b) : a === WATER && b === NITROGEN;
const isGrain = type => !!BY_ID[type].shot.wear;
const isFood = type => type !== NANOBOT && (STATE_OF[type] === STATE.POWDER || STATE_OF[type] === STATE.LIQUID);

// The share of a stream that another one wears away.
function wearBy(card, other) {
    if (other.type === NANOBOT) return isFood(card.type) ? Math.min(BOTS_EAT, other.flow / card.flow) : 0;
    if (card.type === NANOBOT) return other.type === ACID ? ACID_EATS_BOTS : 0;
    if (!isGrain(card.type) || !isGrain(other.type)) return 0;
    const punch = BY_ID[card.type].shot.punch, others = BY_ID[other.type].shot.punch;
    return GRINDS * Math.min(card.rate, other.rate) * others / (punch + others);
}

// What jets that meet do to each other. None goes first, so their order doesn't matter. Those
// with the same number in groups flow together already, and leave each other alone.
// Gives every card back with five numbers more:
//   hot: share that boils, melts or burns      cold: share that hardens or goes out
//   choke: how far a flame is put out
//   wear: share that is ground down or eaten, by the one stream that does it most
//   left: what all this leaves of its push at the nozzle
export function reactAll(cards, groups = cards.map((_, i) => i)) {
    const meets = (i, k) => groups[i] !== groups[k] && cards[i].type !== cards[k].type;
    const warms = (i, k) => meets(i, k) && heats(cards[i].type, cards[k].type);
    // All that each one could take from those that warm it, and give to those that it warms.
    const offered = cards.map((_, k) => cards.reduce((sum, card, i) => warms(i, k) ? sum + card.gives : sum, 0));
    const wanted = cards.map((_, i) => cards.reduce((sum, card, k) => warms(i, k) ? sum + card.takes : sum, 0));
    return cards.map((card, i) => {
        const { type, gives, takes, push } = card;
        let hot = 0, cold = 0, choke = 0, wear = 0;
        cards.forEach((other, k) => {
            if (!meets(i, k)) return;
            // Of what the one could give, the share that the other gets, and the other way round.
            if (warms(k, i) && takes > 0) hot += other.gives / Math.max(wanted[k], offered[i]);
            // Ash and nano bots burn in a flame, and don't put it out.
            if (warms(i, k) && gives > 0 && !(type === FIRE && (other.type === ASH || other.type === NANOBOT))) cold += other.takes / Math.max(wanted[i], offered[k]);
            if (type === FIRE) choke += CHOKES[other.type] * other.push / push;
            // Parts that added up would make a fast grain between two others weaker than a slow one.
            wear = Math.max(wear, wearBy(card, other));
        });
        // Sums of shares may miss 1 by a rounding.
        hot = Math.min(1, hot); cold = Math.min(1, cold); choke = Math.min(1, choke);
        const left = push * keptAfter(type, hot, cold) * (1 - CHOKED * choke) * (1 - wear);
        return { ...card, hot, cold, choke, wear, left };
    });
}

// Where two jets meet that fire at each other, in cells from the first: where both push
// equally. They need grip and left, as reactAll gives them back.
export function meetAt(a, b, distance) {
    const loss = a.left / b.grip + b.left / a.grip;
    if (loss === 0) return distance / 2; // neither pushes
    return Math.max(0, Math.min(distance, (a.left * (1 + distance / b.grip) - b.left) / loss));
}

// What goes on from a place. Each stream comes in with its push there, its direction with
// length 1 and its speed. share of all drops goes on in direction dx, dy, and the rest splashes.
export function goOn(streams) {
    let all = 0, x = 0, y = 0, time = 0;
    for (const { push, dx, dy, speed } of streams) {
        all += push;
        x += push * dx;
        y += push * dy;
        time += push / Math.max(1, speed);
    }
    const ahead = Math.hypot(x, y);
    if (ahead === 0) return { share: 0, dx: 0, dy: 0, speed: all && all / time };
    return { share: ahead / all, dx: x / ahead, dy: y / ahead, speed: all / time };
}
