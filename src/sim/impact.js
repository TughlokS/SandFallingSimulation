// What happens when something in the air hits something in the grid.
//
// Heat goes first: it warms, melts and finally vaporizes. Then the punch: hard
// things chip away bit by bit, and loose things are thrown aside. A particle that
// is much stronger than what it hits goes straight through and loses some power.

import { TYPE, STATE, STATE_OF, BY_ID, HARD, OPEN, ROCK, SMOTHER, ACID_COST, START, MELT_HEAT, VAPOR_HEAT } from '../elements.js';
import { X, Y, VX, VY, POWER, KIND, SHADE, LIFE, TEMP, DUST } from './flying.js';
import { punchAt, heatAt, BREAK_FROM } from './jet.js';
import { UNIT } from './motion.js';
import { light, dampen, putOut } from './burning.js';
import { dryOut, GLASS_CRACKS } from './heat.js';
import { eatAway, boilAcid } from './acid.js';
import { shatter } from './glass.js';
import { arm } from './blast.js';

export const GONE = 0;     // landed, soaked in or burned up
export const THROUGH = 1;  // went on into the cell, which is free now
export const BOUNCED = 2;  // stopped by it

const MIN_POWER = 0.06;
const SPLASH_SPEED = 7;    // thrown material is never faster than this
const MELTS_SAND = 50;     // heat of one hit that turns sand into glass
const STEAM_LIMIT = 60;    // steam only warms rock
const CUT_EDGE_HEAT = 260; // rock beside a fresh cut glows for a while
const WATER_CHILL = 40;
const CLEAN_CUT = 0.7;     // share of top speed at which water cuts glass without breaking it
const GRINDS_FROM = 0.3;   // share of top speed at which grains grind each other down
const SHATTER_FROM = 0.45; // share of top speed at which grains break on hard things

export function hit(w, p, j, x, y, there, type) {
    const result = collide(w, p, j, x, y, there, type);
    // Particles still falling are no wall. Without this, a stream that meets its own
    // drips would clog up in mid-air.
    if (result === BOUNCED && STATE_OF[there] !== STATE.STATIC && w.cells[j] === there &&
        ((y < w.height - 1 && OPEN[w.cells[j + w.width]]) || w.vy[j] >= UNIT)) return THROUGH;
    return result;
}

function collide(w, p, j, x, y, there, type) {
    const d = w.flying.data, { shot } = BY_ID[type];
    const speed = Math.hypot(d[p + VX], d[p + VY]);
    const rate = Math.min(1.1, speed / shot.top);
    const burning = type === TYPE.OIL && d[p + LIFE] > 0;

    if (shot.heat || burning) {
        const result = scorch(w, p, j, x, y, there, type, burning ? 25 : heatAt(shot, rate) * d[p + POWER]);
        if (result === THROUGH || type === TYPE.FIRE) return result;
    } else if (type === TYPE.WATER) {
        if (chill(w, j, x, y, there)) { turnInto(d, p, TYPE.STEAM); return BOUNCED; }
        if (soaksIn(w, j, x, y, there)) return GONE;
    } else if (type === TYPE.ACID) {
        if (corrode(w, d, p, j, x, y, there)) return GONE;
    } else if (SMOTHER[type] > 0 && w.life[j] > 0 && burns(there) && w.rand() < 0.2 + SMOTHER[type]) {
        putOut(w, j, x, y);
    }
    there = w.cells[j]; // it may have changed
    if (OPEN[there]) return THROUGH;
    return STATE_OF[there] === STATE.STATIC
        ? strike(w, p, j, x, y, there, type, shot, rate)
        : shove(w, p, j, x, y, there, type, shot, rate, speed);
}

// --- Heat ---

function scorch(w, p, j, x, y, there, type, heat) {
    const d = w.flying.data;
    // How much heat it takes to destroy this cell outright.
    let needs;
    switch (there) {
        case TYPE.STONE: case TYPE.GRAVEL: case TYPE.GLASS: case TYPE.LAVA: {
            if (type === TYPE.STEAM) {
                if (there !== TYPE.LAVA && w.life[j] < STEAM_LIMIT) { w.life[j] = Math.min(STEAM_LIMIT, w.life[j] + heat); w.wake(x, y); }
                return BOUNCED;
            }
            if (type === TYPE.LAVA && there === TYPE.LAVA) return BOUNCED;
            needs = Math.max(1, VAPOR_HEAT - w.life[j]);
            if (heat < needs) {
                const now = w.life[j] + heat;
                if (there !== TYPE.LAVA && now > MELT_HEAT) w.set(j, x, y, TYPE.LAVA);
                w.life[j] = now;
                w.wake(x, y);
                if (now > MELT_HEAT && w.rand() < 0.15) spark(w, p, 3);
                return fade(w, p, type);
            }
            break;
        }
        case TYPE.WOOD: case TYPE.WOOD_OILED:
            if (type === TYPE.STEAM) {
                if (w.life[j] > 0 && w.rand() < 0.1) putOut(w, j, x, y);
                return BOUNCED;
            }
            needs = 260;
            if (w.rand() >= heat / needs) {
                if (there === TYPE.WOOD_OILED || w.rand() < 0.5) light(w, j, x, y);
                return fade(w, p, type);
            }
            break;
        case TYPE.SAND: // melts into glass
            if (type === TYPE.STEAM) return BOUNCED;
            needs = VAPOR_HEAT * 0.8;
            if (heat < needs) {
                if (heat > MELTS_SAND && w.rand() < heat / MELT_HEAT) { w.set(j, x, y, TYPE.GLASS); w.life[j] = Math.min(MELT_HEAT - 40, 150 + heat); }
                return fade(w, p, type);
            }
            break;
        case TYPE.WET_SAND: case TYPE.SLUDGE:
            if (type === TYPE.STEAM) return BOUNCED;
            needs = 300;
            if (heat < needs) {
                if (w.rand() < heat / 60) dryOut(w, j, x, y);
                return fade(w, p, type);
            }
            break;
        case TYPE.WATER: case TYPE.ACID:
            if (type === TYPE.STEAM) return BOUNCED;
            needs = 60;
            if (w.rand() < heat / needs) { if (there === TYPE.WATER) w.set(j, x, y, TYPE.STEAM); else boilAcid(w, j, x, y); }
            else return type === TYPE.LAVA ? BOUNCED : fade(w, p, type);
            return drain(d, p, needs / heat);
        case TYPE.OIL:
            if (type === TYPE.STEAM) return BOUNCED;
            needs = 40;
            if (w.rand() >= heat / needs) {
                light(w, j, x, y);
                return type === TYPE.LAVA ? BOUNCED : fade(w, p, type);
            }
            w.set(j, x, y, TYPE.FIRE);
            return drain(d, p, needs / heat);
        case TYPE.NANOBOT:
            if (type !== TYPE.STEAM) arm(w, j, x, y);
            return type === TYPE.FIRE ? fade(w, p, type) : BOUNCED;
        default: // ash
            if (type === TYPE.STEAM) return BOUNCED;
            needs = 100;
            if (w.rand() >= heat / needs) return fade(w, p, type);
    }
    w.set(j, x, y, w.rand() < 0.06 ? TYPE.SMOKE : TYPE.EMPTY);
    if (there !== TYPE.ASH && !burns(there)) glowAround(w, j, x, y);
    if (w.rand() < 0.3) spark(w, p, 5);
    return drain(d, p, needs / heat);
}

function glowAround(w, j, x, y) {
    const heat = CUT_EDGE_HEAT * (0.6 + 0.4 * w.rand());
    const glow = (n, nx, ny) => {
        const t = w.cells[n];
        if (t === TYPE.SAND && w.rand() < 0.5) w.set(n, nx, ny, TYPE.GLASS); // a beam through sand leaves a glass tube
        else if (!ROCK[t]) return;
        if (ROCK[w.cells[n]] && w.life[n] < heat) { w.life[n] = heat; w.wake(nx, ny); }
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

// Fire that can't burn through licks at the surface. Other hot things just hit it.
function fade(w, p, type) {
    if (type !== TYPE.FIRE) return BOUNCED;
    return w.rand() < 0.35 ? BOUNCED : GONE;
}

// Water on something hot. Returns true when the water boiled away.
function chill(w, j, x, y, there) {
    if (there === TYPE.LAVA) {
        w.life[j] -= WATER_CHILL * 2;
        if (w.life[j] <= 0) w.set(j, x, y, TYPE.STONE);
    } else if (there === TYPE.GLASS && w.life[j] > GLASS_CRACKS) {
        shatter(w, j, 30);
        return true;
    } else if (ROCK[there] && w.life[j] > WATER_CHILL) {
        w.life[j] -= WATER_CHILL;
    } else if (there === TYPE.OIL && w.life[j] > 0) {
        putOut(w, j, x, y);
        return false;
    } else if (there === TYPE.WOOD_OILED && w.life[j] > 0) {
        dampen(w, j, x, y);
        return w.rand() < 0.5;
    } else return false;
    w.wake(x, y);
    return w.rand() < 0.5;
}

const burns = t => t === TYPE.OIL || t === TYPE.WOOD || t === TYPE.WOOD_OILED;

// Water that hits something thirsty. Returns true when it soaked in.
function soaksIn(w, j, x, y, there) {
    if (there === TYPE.NANOBOT) { if (w.rand() < 0.04) arm(w, j, x, y); return false; }
    if ((there !== TYPE.SAND && there !== TYPE.ASH) || w.rand() >= 0.15) return false;
    w.set(j, x, y, there === TYPE.SAND ? TYPE.WET_SAND : TYPE.SLUDGE);
    return w.rand() < 0.5;
}

// Acid that hits something. Returns true when it was used up.
function corrode(w, d, p, j, x, y, there) {
    if (there === TYPE.LAVA) {
        w.life[j] = Math.max(1, w.life[j] - WATER_CHILL);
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
function strike(w, p, j, x, y, there, type, shot, rate) {
    const d = w.flying.data;
    const chance = punchAt(shot, rate) * d[p + POWER] / HARD[there] - BREAK_FROM;
    if (chance > 0 && w.rand() < chance) {
        if (there === TYPE.GLASS && (type !== TYPE.WATER || rate < CLEAN_CUT)) shatter(w, j, 15 + Math.floor(80 * rate));
        else chip(w, p, j, x, y, there, type);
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
    if (type === TYPE.STEAM && w.rand() < 0.9) return GONE;
    return BOUNCED;
}

// Stone breaks into gravel, sand or dust, and wood into splinters. Fine grains leave
// mostly dust, so sandblasting a wall ends with less material than it began with.
function chip(w, p, j, x, y, there, type) {
    const shade = w.shade[j], temp = w.temp[j], r = w.rand();
    w.set(j, x, y, TYPE.EMPTY);
    const fine = type === TYPE.SAND || type === TYPE.WET_SAND;
    const kind = there !== TYPE.STONE ? there | DUST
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
