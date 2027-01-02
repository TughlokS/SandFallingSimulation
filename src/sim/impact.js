// What happens when something in the air hits something in the grid.
//
// Heat goes first: it warms, melts and finally vaporizes. Then the punch: hard
// things chip away bit by bit, and loose things are thrown aside. A particle that
// is much stronger than what it hits goes straight through and loses some power.

import {
    TYPE, STATE, STATE_OF, BY_ID, HARD, OPEN, SMOTHER, ACID_COST, AMBIENT, MAX_TEMP, START, CAP, BURNS, FUEL, GONE_AT,
    BRITTLE_AT, BRITTLE, TOUGH, LOW_DONE, HIGH_TO, CRACKS_AT, CRACKS, HOLDS, IN_WATER, IN_OIL
} from '../elements.js';
import { X, Y, VX, VY, POWER, KIND, SHADE, LIFE, TEMP, MARK, DUST } from './flying.js';
import { punchAt, heatAt, jetTemp, BREAK_FROM } from './jet.js';
import { UNIT } from './motion.js';
import { dampen, putOut, freezeOut } from './burning.js';
import { settle, crack } from './thermal.js';
import { store, roomFor, take } from './soak.js';
import { eatAway, boilAcid } from './acid.js';
import { shatter } from './glass.js';
import { arm } from './blast.js';

export const GONE = 0;     // landed, soaked in or burned up
export const THROUGH = 1;  // went on into the cell, which is free now
export const BOUNCED = 2;  // stopped by it

const MIN_POWER = 0.06;
const SPLASH_SPEED = 7;    // thrown material is never faster than this
const BURNING_DROP = 60;   // joules in a burning drop of oil
const MOST_OF_GAP = 0.8;   // one hit gets a cell no closer than this to the heat of the jet
const TOUCH = 0.25;        // share of the difference that evens out in one touch
const EVEN = 2;            // degrees that are not worth warming a whole chunk for
const STEAM_DOUSES = 0.1;  // chance that a puff of steam puts out what it hits
const COLD_CRACKS = 5;     // a jet of cold gas cracks things this much sooner than a cloud of it
const CUT_EDGE_HEAT = 700; // rock beside a fresh cut glows for a while
const HISSES = 300;        // degrees from which water boils away on it
const BOILS_AWAY = 900, WETS = 200; // joules a drop takes when all of it boils, and when not
const ACID_CHILL = 200;    // degrees
const SHORTS = 0.04;       // chance that a drop of water sets off a nano bot
const CLEAN_CUT = 0.7;     // share of top speed at which water cuts glass without breaking it
const SHOCK = 4;           // times as likely to break brittle metal, for hot gas
const CRACK_LONG = 20;     // cells of the crack after that
const GRINDS_FROM = 0.3;   // share of top speed at which grains grind each other down
const SHATTER_FROM = 0.45; // share of top speed at which grains break on hard things

// Particles still falling are no wall. Without this, a stream that meets its own
// drips would clog up in mid-air.
export const isFalling = (w, j, y) => STATE_OF[w.cells[j]] !== STATE.STATIC &&
    ((y < w.height - 1 && OPEN[w.cells[j + w.width]] !== 0) || w.vy[j] >= UNIT);

export function hit(w, p, j, x, y, there, type) {
    const result = collide(w, p, j, x, y, there, type);
    return result === BOUNCED && w.cells[j] === there && isFalling(w, j, y) ? THROUGH : result;
}

function collide(w, p, j, x, y, there, type) {
    const d = w.flying.data, { shot } = BY_ID[type];
    const speed = Math.hypot(d[p + VX], d[p + VY]);
    const rate = Math.min(1.1, speed / shot.top);
    const burning = type === TYPE.OIL && d[p + LIFE] > 0;
    const wasBrittle = w.temp[j] < BRITTLE_AT[there]; // a hot gas hits it before it warms it

    if (shot.heat || burning) {
        const result = scorch(w, p, j, x, y, there, type, burning ? BURNING_DROP : heatAt(shot, rate) * d[p + POWER], rate);
        if (result === THROUGH || type === TYPE.FIRE) return result;
    } else if (type === TYPE.WATER) {
        if (chill(w, p, j, x, y, there)) { turnInto(d, p, TYPE.STEAM); return BOUNCED; }
        if (there === TYPE.NANOBOT && w.rand() < SHORTS) arm(w, j, x, y);
        if (soaksIn(w, j, x, y, IN_WATER)) return GONE;
    } else {
        share(w, p, j, x, y, there, type);
        there = w.cells[j];
        if (type === TYPE.OIL) { if (soaksIn(w, j, x, y, IN_OIL)) return GONE; }
        else if (type === TYPE.ACID) { if (corrode(w, d, p, j, x, y, there)) return GONE; }
        else if (SMOTHER[type] > 0 && isBurning(w, j) && w.rand() < 0.2 + SMOTHER[type]) putOut(w, j, x, y);
    }
    there = w.cells[j]; // it may have changed
    if (OPEN[there]) return THROUGH;
    return STATE_OF[there] === STATE.STATIC
        ? strike(w, p, j, x, y, there, type, shot, rate, wasBrittle)
        : shove(w, p, j, x, y, there, type, shot, rate, speed);
}

// --- Heat ---

// A hot or a cold hit. Enough heat destroys the cell outright. Less of it warms the cell
// up. Steam and nitrogen only change its temperature.
function scorch(w, p, j, x, y, there, type, heat, rate) {
    const d = w.flying.data, { shot } = BY_ID[type], gas = STATE_OF[type] === STATE.GAS;
    const melt = shot.heat !== undefined && CAP[type] !== 0; // lava or molten metal
    if (melt && there === type) return BOUNCED;
    if (there === TYPE.NANOBOT && !gas) arm(w, j, x, y);
    if (gas && isBurning(w, j)) {
        if (SMOTHER[type] === 0) { if (w.rand() < STEAM_DOUSES) putOut(w, j, x, y); }
        else if (w.rand() < SMOTHER[type]) freezeOut(w, x, y);
    }

    const needs = Math.max(0, GONE_AT[there] - Math.max(0, w.temp[j] - AMBIENT) * CAP[there]);
    if (heat >= needs && !gas) {
        vaporize(w, j, x, y, there);
        if (w.rand() < 0.3) spark(w, p, 5);
        return drain(d, p, needs / heat);
    }
    const degrees = shot.hot ? jetTemp(shot, rate) : type === TYPE.OIL ? BURNS[type] : d[p + TEMP]; // only burning oil gets here
    const cold = degrees < AMBIENT, gap = cold ? w.seen(j) - degrees : degrees - w.seen(j);
    if (cold && gap > CRACKS_AT[there] && w.rand() < CRACKS[there] * COLD_CRACKS) {
        crack(w, j, x, y);
        return BOUNCED;
    }
    if (gap > 0) {
        const warmer = Math.min(heat / CAP[there], gap * MOST_OF_GAP) * (cold ? -1 : 1);
        w.temp[j] = Math.min(MAX_TEMP, w.temp[j] + warmer);
        w.markWarm(x, y);
        w.wake(x, y);
        if (melt) d[p + TEMP] -= warmer * CAP[there] / CAP[type] / 2;
        if (w.temp[j] > 850 && w.rand() < 0.1) spark(w, p, 3);
        settle(w, j, x, y, !gas);
    }
    // Fire that can't burn through licks at the surface. Other hot things just hit it.
    return type === TYPE.FIRE && w.rand() >= 0.35 ? GONE : BOUNCED;
}

export function vaporize(w, j, x, y, there) {
    if (there === TYPE.WATER || there === TYPE.ICE) return w.set(j, x, y, TYPE.STEAM);
    if (there === TYPE.ACID) return boilAcid(w, j, x, y);
    if (there === TYPE.OIL) return w.set(j, x, y, TYPE.FIRE);
    w.set(j, x, y, w.rand() < 0.06 ? TYPE.SMOKE : TYPE.EMPTY);
    if (there !== TYPE.ASH && !FUEL[there]) glowAround(w, j, x, y);
}

function glowAround(w, j, x, y) {
    const heat = CUT_EDGE_HEAT * (0.6 + 0.4 * w.rand());
    const glow = (n, nx, ny) => {
        const t = w.cells[n];
        if (t === TYPE.SAND && w.rand() < 0.5) w.set(n, nx, ny, TYPE.GLASS); // a beam through sand leaves a glass tube
        if (HIGH_TO[w.cells[n]] !== TYPE.LAVA || w.temp[n] >= heat) return;
        w.temp[n] = heat;
        w.markWarm(nx, ny);
        w.wake(nx, ny);
    };
    if (y > 0) glow(j - w.width, x, y - 1);
    if (y < w.height - 1) glow(j + w.width, x, y + 1);
    if (x > 0) glow(j - 1, x - 1, y);
    if (x < w.width - 1) glow(j + 1, x + 1, y);
}

// Going through something costs power.
function drain(d, p, share) {
    d[p + POWER] *= 1 - Math.min(1, share);
    return d[p + POWER] > MIN_POWER ? THROUGH : GONE;
}

// Water on something hot. Returns true when the water boiled away.
function chill(w, p, j, x, y, there) {
    const degrees = w.seen(j);
    if (there === TYPE.GLASS && degrees > CRACKS_AT[there]) { shatter(w, j, 30); return true; }
    if (isBurning(w, j)) {
        if (there === TYPE.OIL) { putOut(w, j, x, y); return false; }
        dampen(w, j, x, y);
        return w.rand() < 0.5;
    }
    if (degrees <= HISSES) { share(w, p, j, x, y, there, TYPE.WATER); return false; }
    const all = w.rand() < 0.5;
    w.temp[j] -= Math.min((all ? BOILS_AWAY : WETS) / CAP[there], degrees - 100);
    w.markWarm(x, y);
    w.wake(x, y);
    settle(w, j, x, y);
    return all;
}

// Two things that touch for a moment even out a little.
function share(w, p, j, x, y, there, type) {
    const d = w.flying.data, gap = d[p + TEMP] - w.seen(j);
    if (Math.abs(gap) < EVEN || CAP[type] === 0) return;
    const joules = TOUCH * Math.min(CAP[there], CAP[type]) * gap;
    d[p + TEMP] -= joules / CAP[type];
    w.temp[j] += joules / CAP[there];
    w.markWarm(x, y);
    settle(w, j, x, y);
}

const isBurning = (w, j) => BURNS[w.cells[j]] !== 0 && w.life[j] > 0;

// A drop fills up a porous cell and goes on until it is empty. Returns true when it is.
function soaksIn(w, j, x, y, liquid) {
    const room = roomFor(w, j, liquid);
    if (room <= 0) return false;
    store(w, j, x, y, liquid, HOLDS[w.cells[j] | liquid]);
    return take(w, liquid, room);
}

// Acid that hits something. Returns true when it was used up.
function corrode(w, d, p, j, x, y, there) {
    if (there === TYPE.LAVA) {
        w.temp[j] -= ACID_CHILL;
        w.markWarm(x, y);
        settle(w, j, x, y);
        if (w.rand() < 0.5) return false;
        turnInto(d, p, TYPE.STEAM);
        return true;
    }
    if (there === TYPE.ASH || there === TYPE.SLUDGE) {
        if (w.rand() >= 0.2) return false;
        w.set(j, x, y, there === TYPE.ASH ? TYPE.EMPTY : TYPE.WATER);
        return true;
    }
    if (ACID_COST[there] === 0 || w.rand() >= 0.07) return false;
    if (w.rand() * ACID_COST[there] < d[p + LIFE]) eatAway(w, j, x, y, there);
    return true;
}

// --- Punch ---

// Wear down or break something solid.
function strike(w, p, j, x, y, there, type, shot, rate, wasBrittle) {
    const d = w.flying.data;
    const gas = STATE_OF[type] === STATE.GAS, brittle = w.temp[j] < BRITTLE_AT[there] || (gas && wasBrittle);
    const hard = HARD[there] * (brittle ? BRITTLE[there] : 1);
    const shock = gas && wasBrittle && START[type] > AMBIENT; // hot gas on brittle metal
    const chance = TOUGH[there] && !brittle && gas ? 0 : (punchAt(shot, rate) * d[p + POWER] / hard - BREAK_FROM) * (shock ? SHOCK : 1);
    if (chance > 0 && w.rand() < chance) {
        if (there === TYPE.GLASS && (type !== TYPE.WATER || rate < CLEAN_CUT)) shatter(w, j, 15 + Math.floor(80 * rate));
        else chip(w, p, j, x, y, there, type);
        if (shock) fracture(w, p, x, y, there, type);
        if (shot.blast) {
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
                const nx = x + dx, ny = y + dy;
                if (nx < 0 || nx >= w.width || ny < 0 || ny >= w.height) continue;
                const n = ny * w.width + nx;
                if (STATE_OF[w.cells[n]] === STATE.STATIC && w.rand() < shot.blast * Math.min(1, chance * 3)) chip(w, p, n, nx, ny, w.cells[n], type);
            }
        }
        if (chance > 1) return drain(d, p, 1 / chance);
        if (w.rand() < (shot.wear ?? 0)) { puff(w, p, type); return GONE; } // both are ground to dust
    } else if (chance > 0 && w.rand() < 0.04) spark(w, p, 3);

    if (rate > SHATTER_FROM) {
        // Grains don't survive hitting a wall this fast, and water bursts into mist.
        if (type === TYPE.GRAVEL) { if (w.rand() < 0.5) turnInto(d, p, TYPE.SAND); }
        else if (type === TYPE.SAND || type === TYPE.WET_SAND || type === TYPE.WATER || type === TYPE.ACID || type === TYPE.OIL) {
            if (w.rand() < 0.5) { puff(w, p, type === TYPE.WATER ? TYPE.STEAM : type); return GONE; }
        }
    }
    if (shot.hot && w.rand() < 0.9) return GONE; // steam or nitrogen
    return BOUNCED;
}

// After a shock a crack runs on through what is still cold.
function fracture(w, p, x, y, there, type) {
    for (let k = 0; k < CRACK_LONG; k++) {
        const first = w.rand() * 4 | 0;
        let next = -1, toX = x, toY = y;
        for (let turn = 0; turn < 4 && next < 0; turn++) {
            const way = first + turn & 3;
            toX = x + (way === 0 ? 1 : way === 1 ? -1 : 0);
            toY = y + (way === 2 ? 1 : way === 3 ? -1 : 0);
            if (toX < 0 || toX >= w.width || toY < 0 || toY >= w.height) continue;
            const n = toY * w.width + toX;
            if (w.cells[n] === there && w.temp[n] < BRITTLE_AT[there]) next = n;
        }
        if (next < 0) return;
        x = toX;
        y = toY;
        chip(w, p, next, x, y, there, type);
    }
}

const ICE_WATER = -19;
// Stone breaks into gravel, sand or dust, wood into splinters, and ice into chips and drops. Fine grains leave
// mostly dust, so sandblasting a wall ends with less material than it began with.
function chip(w, p, j, x, y, there, type) {
    const shade = w.shade[j], r = w.rand();
    // Ice water is just above freezing, however cold the ice was.
    const temp = there === TYPE.ICE ? Math.max(ICE_WATER, LOW_DONE[TYPE.WATER] + w.temp[j] * CAP[TYPE.ICE] / CAP[TYPE.WATER]) : w.seen(j);
    w.set(j, x, y, TYPE.EMPTY);
    const fine = type === TYPE.SAND || type === TYPE.WET_SAND;
    const kind = there === TYPE.ICE && r < 0.3 ? TYPE.WATER
        : there !== TYPE.STONE ? there | DUST
        : r < (fine ? 0.12 : 0.4) ? TYPE.GRAVEL
        : r < (fine ? 0.22 : 0.5) ? TYPE.SAND : there | DUST;
    toss(w, p, x, y, kind, shade, 0, 3, temp);
}

// Fast grains wear each other down: gravel to sand, and sand to dust.
function grind(w, d, p, j, x, y, there, type) {
    const powder = t => t === TYPE.SAND || t === TYPE.GRAVEL || t === TYPE.WET_SAND;
    if (!powder(type) || !powder(there)) return false;
    if (there === TYPE.GRAVEL && w.rand() < 0.6) w.set(j, x, y, TYPE.SAND);
    else { w.set(j, x, y, TYPE.EMPTY); puff(w, p, there); }
    if (type === TYPE.GRAVEL && w.rand() < 0.5) turnInto(d, p, TYPE.SAND);
    return w.rand() < 0.4;
}

// Throw loose material out of the way.
function shove(w, p, j, x, y, there, type, shot, rate, speed) {
    const d = w.flying.data;
    if (rate > GRINDS_FROM && w.rand() < rate * 0.25 && grind(w, d, p, j, x, y, there, type)) return GONE;
    if (w.cells[j] === TYPE.EMPTY) return THROUGH;
    there = w.cells[j];
    const push = shot.mass * rate * d[p + POWER] / HARD[there] - 0.1;
    if (push <= 0 || w.flying.full || w.rand() >= push) return BOUNCED;
    const shade = w.shade[j], life = w.life[j], temp = w.temp[j];
    w.set(j, x, y, TYPE.EMPTY);
    toss(w, p, x, y, there, shade, life, Math.min(SPLASH_SPEED, 1 + speed * 0.3 * Math.min(1, push)), temp);
    if (push < 1.5) return BOUNCED;
    // Plowing on, a bit slower for every particle it moved.
    const slow = 1 - Math.min(0.5, 0.25 / push);
    d[p + VX] *= slow;
    d[p + VY] *= slow;
    return THROUGH;
}

// Send material flying from a cell: onward if there is room, otherwise back out.
function toss(w, p, x, y, kind, shade, life, speed, temp) {
    const d = w.flying.data, v = Math.hypot(d[p + VX], d[p + VY]) || 1;
    const ux = d[p + VX] / v, uy = d[p + VY] / v;
    const bx = Math.floor(x + 0.5 + ux * 2), by = Math.floor(y + 0.5 + uy * 2);
    const onward = bx >= 0 && bx < w.width && by >= 0 && by < w.height && OPEN[w.cells[by * w.width + bx]];
    const angle = Math.atan2(uy, ux) + (onward ? 0 : Math.PI) + (w.rand() - 0.5) * (onward ? 1 : 2.2);
    const s = speed * (0.3 + 0.7 * w.rand());
    w.flying.add(x + 0.5, y + 0.5, Math.cos(angle) * s, Math.sin(angle) * s, kind, shade, life, (kind & DUST) ? 14 + 20 * w.rand() : 1200, temp);
}

// --- Small things for the eye ---

function spark(w, p, speed) {
    const d = w.flying.data;
    toss(w, p, Math.floor(d[p + X]), Math.floor(d[p + Y]), TYPE.FIRE | DUST, 0, 0, speed);
}

function puff(w, p, type) {
    const d = w.flying.data;
    toss(w, p, Math.floor(d[p + X]), Math.floor(d[p + Y]), type | DUST, d[p + SHADE], 0, 4);
}

function turnInto(d, p, type) {
    d[p + KIND] = type;
    d[p + LIFE] = 0;
    if (OPEN[type]) d[p + TEMP] = START[type];
}

// --- Bouncing and passing by ---

// Chance that one particle flying through a flame puts it out.
const CHOKES = SMOTHER.map(v => v > 0 ? 0.25 + v : 0);
CHOKES[TYPE.STEAM] = 0.4;
CHOKES[TYPE.SMOKE] = 0.12;
CHOKES[TYPE.ASH] = 0.25;
CHOKES[TYPE.ACID] = 0.4;

// side and flat say which way the surface faces. Returns false when it stays put.
export function bounce(w, p, side, flat) {
    const d = w.flying.data, { shot } = BY_ID[d[p + KIND] & 31];
    const keep = shot.bounce ?? 0;
    if (!side && !flat) side = flat = true;
    let vx = d[p + VX] * (side ? -keep : 0.6), vy = d[p + VY] * (flat ? -keep : 0.6);
    const v = Math.hypot(vx, vy);
    if (keep === 0 || v < 0.9) return false;
    const s = Math.min(SPLASH_SPEED, v), turn = (w.rand() - 0.5) * 1.2;
    const cos = Math.cos(turn) * s / v, sin = Math.sin(turn) * s / v;
    d[p + VX] = vx * cos - vy * sin;
    d[p + VY] = vx * sin + vy * cos;
    d[p + MARK] = 0; // spray belongs to no jet
    return true;
}

// Flying through gas, flames, or for oil also through plain air.
export function passThrough(w, p, j, x, y, there, type) {
    const d = w.flying.data;
    if (type === TYPE.OIL) {
        if (there === TYPE.FIRE && d[p + LIFE] <= 0) d[p + LIFE] = 60 + 30 * w.rand();
        else if (there === TYPE.EMPTY) { if (d[p + LIFE] > 0 && w.rand() < 0.04) w.set(j, x, y, TYPE.FIRE); return; }
    } else if (there === TYPE.FIRE) {
        if (type === TYPE.FIRE) return;
        if (type === TYPE.WATER) { w.set(j, x, y, w.rand() < 0.3 ? TYPE.STEAM : TYPE.EMPTY); return; }
        if (type === TYPE.NANOBOT && d[p + LIFE] > 0) d[p + LIFE] = -4 - Math.floor(w.rand() * 10); // lands with a lit fuse
        if (w.rand() < CHOKES[type]) { w.set(j, x, y, TYPE.EMPTY); return; }
    } else if (there === TYPE.SMOKE && type === TYPE.WATER && w.rand() < 0.2) {
        w.set(j, x, y, TYPE.EMPTY); // rain washes smoke out of the air
        return;
    }
    // Blow it along.
    const nx = x + Math.sign(Math.round(d[p + VX])), ny = y + Math.sign(Math.round(d[p + VY]));
    if ((nx === x && ny === y) || nx < 0 || nx >= w.width || ny < 0 || ny >= w.height) return;
    const n = ny * w.width + nx;
    if (w.cells[n] === TYPE.EMPTY) w.move(j, x, y, n, nx, ny);
}
