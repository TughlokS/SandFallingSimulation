// The power cards of jets and the formulas that decide a clash, see src/sim/clash-power.js.
// P1 to P9 are the names of these checks in the plan.

import test from 'node:test';
import assert from 'node:assert/strict';
import { BY_KEY, BY_ID, ELEMENTS, TYPE } from '../src/elements.js';
import { cardOf, reactAll, meetAt, goOn } from '../src/sim/clash-power.js';
import { balance, unfair } from '../perf/balance.mjs';

const { SAND, GRAVEL, WATER, WET_SAND, FIRE, SMOKE, STEAM, NITROGEN, LAVA, ASH, NANOBOT, ACID, OIL } = TYPE;
// Lightning and light have no push and come later.
const ORDINARY = ELEMENTS.filter(e => e.shot && e.shot.mass > 0).map(e => e.id);
const PAIRS = ORDINARY.flatMap((a, i) => ORDINARY.slice(i).map(b => [a, b]));
const FORCES = [0, 0.25, 0.5, 0.75, 1], SPREADS = [0, 0.5, 1]; // a line, as it is, and a fan
const USUAL = 0.5;
const nameOf = ids => ids.map(id => BY_ID[id].key).join(' and ');

// Where two jets meet that fire at each other, in cells from the first.
const meeting = (a, b, distance) => meetAt(...reactAll([a, b]), distance);
const head = (a, forceA, b, forceB, distance = 200) => meeting(cardOf(a, forceA, USUAL), cardOf(b, forceB, USUAL), distance);
// What is left of a push after some cells.
const pushAt = ({ left, grip }, cells) => left / (1 + cells / grip);
const close = (value, wanted, most, what) => assert.ok(Math.abs(value - wanted) <= most, `${what}: ${value} instead of ${wanted}`);

// The same numbers in every run, all from 0 to 1.
function numbers(seed) {
    return () => {
        seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 2 ** 32;
    };
}
const pick = (rand, list) => list[Math.floor(rand() * list.length)];

// flow, speed, push at 100, 50 and 25% force, grip, gives, takes
const CARDS = {
    'sand': [14, 30, 3360, 438, 150, 89, 0, 6216],
    'molten-metal': [7, 26, 3276, 459, 163, 109, 28175, 0],
    'water': [9, 50, 3150, 371, 126, 182, 4311, 5589],
    'lava': [7, 26, 2912, 408, 145, 109, 32725, 0],
    'wet-sand': [11, 24, 2904, 431, 158, 80, 0, 11231],
    'acid': [9, 44, 2772, 325, 108, 109, 0, 6102],
    'gravel': [5, 36, 2520, 294, 94, 63, 0, 17750],
    'sludge': [10, 20, 2400, 402, 159, 67, 0, 17600],
    'oil': [9, 40, 2160, 266, 91, 80, 0, 0],
    'steam': [11, 24, 1056, 157, 58, 36, 3575, 0],
    'fire': [11, 28, 913, 126, 45, 60, 45304, 0],
    'nitrogen': [11, 26, 858, 122, 44, 36, 0, 5720],
    'nanobot': [2, 36, 576, 72, 24, 80, 0, 720], // the plan says 25 for 24.49
    'ash': [12, 16, 384, 68, 27, 36, 0, 2064],
    'smoke': [10, 12, 144, 29, 12, 31, 0, 0]
};
test('P1: every material has the power card of the plan', () => {
    assert.deepEqual(ORDINARY.map(id => BY_ID[id].key).sort(), Object.keys(CARDS).sort());
    for (const [key, [flow, speed, full, half, quarter, grip, gives, takes]] of Object.entries(CARDS)) {
        const id = BY_KEY[key].id, card = cardOf(id, 1, USUAL);
        const got = { flow: card.flow, speed: card.speed, full: card.push, half: cardOf(id, 0.5, USUAL).push, quarter: cardOf(id, 0.25, USUAL).push, grip: card.grip, gives: card.gives, takes: card.takes };
        // The table has whole numbers, so half of one more can be rounding.
        for (const [name, wanted] of Object.entries({ flow, speed, full, half, quarter, grip, gives, takes })) close(got[name], wanted, Math.max(0.5, wanted * 0.005), `${key}, ${name}`);
    }
});
test('P1: the same jet always has the same card', () => {
    for (const id of ORDINARY) for (const force of FORCES) for (const spread of SPREADS) {
        const card = cardOf(id, force, spread);
        assert.deepEqual(card, cardOf(id, force, spread));
        assert.deepEqual(Object.keys(card), ['type', 'flow', 'speed', 'rate', 'mass', 'width', 'turn', 'push', 'grip', 'gives', 'takes']);
    }
});

test('P2: lava against water', () => {
    const [lava, water] = reactAll([cardOf(LAVA, 1, USUAL), cardOf(WATER, 1, USUAL)]);
    assert.equal(water.hot, 1);
    close(lava.cold, 0.171, 0.0005, 'share of the lava that hardens');
    close(lava.left, 2663, 1, 'push of the lava');
    close(water.left, 1575, 1e-9, 'push of the steam');
    close(meetAt(lava, water, 200), 138, 0.5, 'meeting point');
    close(head(LAVA, 0.95, WATER, 1), 111, 0.5, 'at 95% force');
    close(head(LAVA, 0.93, WATER, 1), 100, 4, 'at 93% force'); // 48 to 52% is even
    close(head(LAVA, 0.9, WATER, 1), 82, 0.5, 'at 90% force');
});
test('P2: lava, and water from two sides', () => {
    const threeJets = (...angles) => {
        const jets = reactAll([cardOf(LAVA, 1, USUAL), cardOf(WATER, 1, USUAL), cardOf(WATER, 1, USUAL)]);
        close(jets[0].cold, 0.342, 0.0005, 'share of the lava that hardens');
        return goOn(jets.map((jet, i) => {
            const angle = angles[i] * Math.PI / 180;
            return { push: pushAt(jet, 150), dx: Math.cos(angle), dy: Math.sin(angle), speed: jet.speed };
        }));
    };
    const along = threeJets(0, 60, 300), against = threeJets(0, 120, 240);
    close(along.share, 0.69, 0.01, 'share that goes on');
    close(along.speed, 37.3, 0.5, 'its speed');
    close(along.dx, 1, 1e-9, 'straight ahead');
    close(along.dy, 0, 1e-9, 'and not to the side');
    close(against.share, 0.06, 0.01, 'share that goes on against the water');
});

test('P3: numbers are always finite, and jets meet between the nozzles', () => {
    for (const [a, b] of PAIRS) for (const spread of SPREADS) for (const forceA of [0, 0.01, 0.25, 0.5, 1]) for (const forceB of [0, 0.01, 0.25, 0.5, 1]) {
        const jets = reactAll([cardOf(a, forceA, spread), cardOf(b, forceB, spread)]), name = `${nameOf([a, b])} at ${forceA} and ${forceB}, spread ${spread}`;
        for (const jet of jets) {
            for (const [key, value] of Object.entries(jet)) assert.ok(Number.isFinite(value) && value >= 0, `${name}: ${key} is ${value}`);
            assert.ok(jet.push > 0 && jet.left > 0, `${name}: no push`);
        }
        for (const distance of [0, 1, 60, 200, 500]) {
            const x = meetAt(...jets, distance);
            assert.ok(x >= 0 && x <= distance, `${name}: ${x} of ${distance}`);
        }
    }
});

test('P4: with the sides swapped, jets meet at the mirrored place', () => {
    for (const [a, b] of PAIRS) for (const spread of SPREADS) for (const forceA of FORCES) for (const forceB of FORCES) for (const distance of [0, 1, 60, 200, 500]) {
        const left = cardOf(a, forceA, spread), right = cardOf(b, forceB, spread);
        close(distance - meeting(right, left, distance), meeting(left, right, distance), 1e-6, nameOf([a, b]));
    }
    for (const id of ORDINARY) close(head(id, 1, id, 1), 100, 1e-9, nameOf([id]));
});

const STEPS = Array.from({ length: 21 }, (_, i) => i / 20); // of force
test('P5: a stronger jet never loses ground', () => {
    for (const a of ORDINARY) for (const b of ORDINARY) for (const spread of SPREADS) {
        const growing = STEPS.map(force => cardOf(a, force, spread));
        for (const force of FORCES) {
            const jets = growing.map(card => reactAll([card, cardOf(b, force, spread)]));
            for (const distance of [60, 200, 350, 500]) {
                let best = 0;
                jets.forEach((pair, i) => {
                    const x = meetAt(...pair, distance);
                    assert.ok(x >= best - 0.01 * distance, `${nameOf([a, b])}, force ${STEPS[i]} against ${force}, spread ${spread}: back from ${best} to ${x} of ${distance}`);
                    best = Math.max(best, x);
                });
            }
        }
    }
});
// Three or four jets that meet in one point, and what happens as the first one gets stronger.
// Only its push and that of the jets against it count. Those that fly the same way are left out.
function strengthen(rand, setups) {
    const within = (from, to) => from + rand() * (to - from);
    const seen = { steps: 0, turned: 0, weaker: 0, mostWeaker: 0, gains: 0, mostGain: 0 };
    for (let n = 0; n < setups; n++) {
        const jets = Array.from({ length: 3 + n % 2 }, () => ({ type: pick(rand, ORDINARY), force: within(0.1, 1), spread: rand(), cells: within(40, 340), angle: within(0, 2 * Math.PI) }));
        const facing = jets.map(({ angle }) => Math.max(0, -Math.cos(angle - jets[0].angle)));
        let wasAhead = false, before = null;
        for (const force of STEPS.slice(2)) {
            const pushes = reactAll(jets.map((jet, i) => cardOf(jet.type, i ? jet.force : force, jet.spread))).map((jet, i) => pushAt(jet, jets[i].cells));
            const own = pushes[0], all = pushes.reduce((sum, push) => sum + push, 0), against = pushes.reduce((sum, push, i) => sum + facing[i] * push, 0);
            const ahead = (own - against) / all;
            if (wasAhead && ahead < -0.02) seen.turned++;
            wasAhead ||= ahead > 0.02;
            if (before) {
                const lost = 1 - own / before.own, gain = (against - before.against) / all;
                seen.steps++;
                if (lost > 1e-9) seen.weaker++;
                if (gain > 0.005) seen.gains++;
                seen.mostWeaker = Math.max(seen.mostWeaker, lost);
                seen.mostGain = Math.max(seen.mostGain, gain);
            }
            before = { own, against };
        }
    }
    return seen;
}
// Who beats one enemy frees the others from it, so those against a jet may gain a little.
// SETUPS=100000 tries more of them.
test('P5: with three or four jets, more force never makes a jet do worse', t => {
    const seen = strengthen(numbers(5), Number(process.env.SETUPS ?? 4000)), share = n => n / seen.steps;
    t.diagnostic(JSON.stringify(seen));
    assert.equal(seen.turned, 0, 'from ahead to behind');
    assert.ok(share(seen.weaker) <= 1 / 10000 && seen.mostWeaker <= 0.05, `its own push fell in ${seen.weaker} steps, by up to ${seen.mostWeaker}`);
    assert.ok(share(seen.gains) <= 0.01, `those against it gained in ${seen.gains} of ${seen.steps} steps`);
});
test('grains that two others grind push more with more force', () => {
    const left = force => reactAll([cardOf(WET_SAND, force, USUAL), cardOf(SAND, 1, USUAL), cardOf(GRAVEL, 1, USUAL)])[0].left;
    close(left(0.8), 944, 1, 'at 80% force');
    close(left(1), 1196, 1, 'at full force');
});

// wins, loses, holds
const BALANCE = {
    'sand': [390, 17, 13], 'wet-sand': [341, 59, 20], 'molten-metal': [339, 70, 11], 'lava': [313, 93, 14],
    'gravel': [285, 115, 20], 'sludge': [278, 122, 20], 'water': [267, 140, 13], 'acid': [242, 170, 8],
    'oil': [180, 232, 8], 'steam': [150, 267, 3], 'nitrogen': [117, 302, 1], 'fire': [90, 330, 0],
    'nanobot': [52, 364, 4], 'ash': [37, 380, 3], 'smoke': [0, 420, 0]
};
test('P6: every jet wins and loses some, as often as in the plan', () => {
    const report = balance();
    assert.deepEqual(report.map(row => row.key).sort(), Object.keys(BALANCE).sort());
    for (const { key, wins, loses, holds } of report) {
        BALANCE[key].forEach((wanted, i) => close([wins, loses, holds][i], wanted, 5, `${key}, ${['wins', 'loses', 'holds'][i]}`));
        assert.equal(wins + loses + holds, 420);
    }
    assert.deepEqual(unfair(report), []);
});
test('the balance report finds a jet that nothing beats, or that beats nothing', () => {
    const row = (key, wins, loses) => ({ key, wins, loses, holds: 420 - wins - loses });
    assert.deepEqual(unfair([row('sand', 420, 0), row('ash', 0, 420), row('oil', 1, 419), row('smoke', 0, 420)]).map(r => r.key), ['sand', 'ash']);
    assert.deepEqual(unfair([row('smoke', 420, 0)]).map(r => r.key), ['smoke']);
});

test('P7: the heat that is given is the heat that is taken', () => {
    const rand = numbers(7);
    for (let n = 0; n < 2000; n++) {
        const cards = Array.from({ length: 2 + n % 4 }, () => cardOf(pick(rand, ORDINARY), rand(), rand())), jets = reactAll(cards);
        const name = nameOf(cards.map(card => card.type));
        let given = 0, taken = 0, quietly = 0;
        jets.forEach(({ hot, cold }, i) => {
            assert.ok(hot >= 0 && hot <= 1 + 1e-12 && cold >= 0 && cold <= 1 + 1e-12, `${name}: ${hot} and ${cold}`);
            given += cold * cards[i].gives;
            taken += hot * cards[i].takes;
            if (cards[i].type === ASH || cards[i].type === NANOBOT) quietly += hot * cards[i].takes;
        });
        // Ash and nano bots take heat from a flame without putting it out, so that isn't in its cold.
        const most = cards.some(card => card.type === FIRE) ? quietly : 0;
        assert.ok(taken - given >= -1e-6 * taken && taken - given <= most + 1e-6 * taken, `${name}: ${given} given, ${taken} taken`);
    }
});

test('P8: full-force lava overruns the nozzle of weak smoke', () => assert.equal(head(LAVA, 1, SMOKE, 0.2), 200));

test('P9: a little more force moves the meeting point a little', () => {
    const x = head(WATER, 1, WATER, 0.97);
    assert.ok(x >= 105 && x <= 130, `${x}`);
    close(x, 124, 0.5, 'against 97%');
    close(head(WATER, 1, WATER, 0.95), 140, 0.5, 'against 95%');
    close(head(WATER, 1, WATER, 0.9), 173, 0.5, 'against 90%');
});

// winner: each loser with the percent of the way that the winner pushes it back, both at full
// force and 200 cells apart.
const MEETS = {
    'sand': 'fire 100, molten-metal 52, lava 57, nitrogen 100, nanobot 100, acid 54, steam 100, smoke 100, ash 100, oil 72, wet-sand 69, sludge 71',
    'gravel': 'fire 100, nitrogen 94, nanobot 84, steam 89, smoke 100, ash 100, sand 56, oil 51, wet-sand 71, sludge 51',
    'water': 'fire 100, nitrogen 100, nanobot 100, acid 70, steam 99, smoke 100, ash 100, sand 64, gravel 83, oil 86, wet-sand 73, sludge 84',
    'fire': 'smoke 100, ash 100, nanobot 100',
    'steam': 'fire 63, nitrogen 57, nanobot 100, smoke 100, ash 100',
    'nitrogen': 'fire 85, smoke 99, ash 76',
    'acid': 'fire 100, nitrogen 100, nanobot 100, gravel 67, smoke 100, steam 92, oil 69, ash 100, wet-sand 55, sludge 68',
    'oil': 'fire 89, nitrogen 94, nanobot 94, steam 89, smoke 100, ash 100',
    'lava': 'fire 100, gravel 56, water 69, smoke 100, steam 100, nitrogen 100, acid 83, oil 71, ash 100, nanobot 100, wet-sand 63, sludge 85',
    'molten-metal': 'fire 100, gravel 58, water 75, smoke 100, steam 100, nitrogen 100, acid 87, oil 77, lava 56, ash 100, nanobot 100, wet-sand 66, sludge 87',
    'wet-sand': 'fire 100, nitrogen 99, nanobot 100, steam 94, smoke 100, ash 100, oil 63, sludge 63',
    'sludge': 'fire 100, nitrogen 93, nanobot 94, steam 86, smoke 100, ash 100, oil 50',
    'nanobot': 'nitrogen 54, smoke 100, ash 86',
    'ash': 'smoke 83'
};
test('every pair meets where the tables of the plan say', () => {
    let n = 0;
    for (const [winner, losers] of Object.entries(MEETS)) for (const entry of losers.split(', ')) {
        const [loser, percent] = entry.split(' ');
        close(head(BY_KEY[winner].id, 1, BY_KEY[loser].id, 1) / 2, +percent, 0.5 + 1e-9, `${winner} over ${loser}`);
        n++;
    }
    assert.equal(n, 105);
});

const full = (...types) => reactAll(types.map(type => cardOf(type, 1, USUAL)));
test('flames are choked, grains ground down, and streams eaten', () => {
    const wear = (...types) => full(...types).map(jet => jet.wear);
    close(wear(SAND, GRAVEL)[0], 0.54, 0.005, 'sand ground by gravel');
    close(wear(SAND, GRAVEL)[1], 0.16, 0.005, 'gravel ground by sand');
    close(wear(SAND, WET_SAND)[1], 0.42, 0.005, 'wet sand ground by sand');
    close(wear(GRAVEL, NANOBOT)[0], 0.4, 1e-9, 'gravel eaten');
    close(wear(ACID, NANOBOT)[1], 0.4, 1e-9, 'bots dissolved');
    assert.deepEqual(wear(NANOBOT, FIRE, SMOKE, STEAM, NITROGEN), [0, 0, 0, 0, 0]); // nothing to eat
    assert.deepEqual(wear(SAND, ASH, OIL), [0, 0, 0]);
    close(wear(SAND, GRAVEL, NANOBOT)[0], 0.54, 0.005, 'sand, by the one that wears it down most');
    assert.equal(full(FIRE, WATER)[0].choke, 1);
    close(full(FIRE, SMOKE)[0].choke, 0.12 * 144 / 913, 0.0002, 'choked by smoke');
    assert.equal(full(FIRE, LAVA)[0].choke, 0);
    assert.equal(full(SAND, WATER)[0].choke, 0); // only flames choke
});
test('one material leaves itself alone, and so do jets that flow together already', () => {
    for (const id of ORDINARY) for (const jet of full(id, id, id)) assert.deepEqual([jet.hot, jet.cold, jet.choke, jet.wear, jet.left], [0, 0, 0, 0, jet.push]);
    const cards = [LAVA, WATER, SAND].map(type => cardOf(type, 1, USUAL));
    for (const jet of reactAll(cards, [1, 1, 1])) assert.equal(jet.left, jet.push);
    const [, water, sand] = reactAll(cards, [1, 1, 2]);
    assert.equal(water.hot, 0);
    assert.equal(sand.hot, 1);
});

test('crossing jets join, equal ones from both sides splash, and none at all go nowhere', () => {
    const stream = (degrees, push = 1000, speed = 30) => ({ push, dx: Math.cos(degrees * Math.PI / 180), dy: Math.sin(degrees * Math.PI / 180), speed });
    const crossing = goOn([stream(0), stream(90)]);
    close(crossing.share, Math.SQRT1_2, 1e-9, 'share');
    close(crossing.dx, Math.SQRT1_2, 1e-9, 'direction');
    close(crossing.dy, Math.SQRT1_2, 1e-9, 'direction');
    const behind = goOn([stream(0, 3000, 50), stream(0, 1000, 20)]);
    close(behind.share, 1, 1e-9, 'share of two that fly the same way');
    close(behind.speed, 4000 / (3000 / 50 + 1000 / 20), 1e-9, 'their speed');
    close(goOn([stream(0), stream(180)]).share, 0, 1e-9, 'share of two that hold');
    assert.deepEqual(goOn([]), { share: 0, dx: 0, dy: 0, speed: 0 });
    assert.deepEqual(goOn([stream(0, 0)]), { share: 0, dx: 0, dy: 0, speed: 0 });
});
