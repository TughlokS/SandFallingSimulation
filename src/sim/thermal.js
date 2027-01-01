// Heat. Every particle has a temperature and passes heat on to the ones it touches.
// How much, and what it takes to change them, comes from the heat rows in elements.js.
//
// Only warm chunks are visited, 30 times a second each. Every tick takes a quarter
// of them, so the work is spread out.

import {
    TYPE, STATE, STATE_OF, OPEN, AMBIENT, START, CAP, LOW, HIGH, LOW_DONE, HIGH_DONE, LOW_TO, HIGH_TO,
    HOPS, GAS_STOPS, GAS_MOST, GAS_COST, FLAME_MAX, SPARED, FUEL, AUTO, BURNS, ACTS, CRACKS_AT, CRACKS, POROUS, OILY, IN_WATER, isDamp
} from '../elements.js';
import { CHUNK, CHUNK_BITS, LATE } from './world.js';
import { boilAcid } from './acid.js';
import { arm } from './blast.js';
import { hasAir, breathes, ignite } from './burning.js';
import { shatter } from './glass.js';
import { vent } from './mud.js';
import { store, count } from './soak.js';

const SETTLED = 0.5;       // degrees from room temperature that no longer matter
const REDDENS = 430;       // from here on the picture changes with the temperature
const SAVE_EVERY = 8;      // passes between two copies for the history
const FLAME_COST = 0.2;    // life a flame loses per joule it gives away
const HOP_SHARE = 0.12;    // share of the difference that evens out in a hop
const HOP_FROM = 2;        // degrees; smaller differences spread by touch alone
const GLOW = 500;          // anything this hot lights fuel like a flame does
const FILM = 300;          // water and acid flash to steam on anything this hot, and stay cool themselves
const BURNS_IN = 0.15;     // share of the way burning fuel gets to its flame temperature in a pass
const MOST_LOST = 0.4;     // share of its heat anything can lose to the air in a pass
const DRYING = 12, DRYING_WOOD = 8; // joules it takes to boil off one unit of water
const CRACK = 40;          // cells of glass that break at once
const CHARS = 0.01;        // chances per pass
const SWALLOWS = 0.01;
const SWALLOW_COST = 100;  // joules lava spends on a particle of ash
const CRUMBLES = 0.15;     // share of lava that sets as gravel in water
const BAKES = 0.6;         // share of wet sand that lava bakes into stone

// What the fire brush heats, besides fuel and damp things. Everything else only meets its
// flames, or it would boil whole pools and melt walls.
const TORCHED = new Uint8Array(32);
for (const t of [TYPE.NANOBOT, TYPE.LAVA, TYPE.ICE]) TORCHED[t] = 1;
const isTorched = ({ torch }, x, y) => torch !== null && (x - torch.x) ** 2 + (y - torch.y) ** 2 <= torch.size * torch.size / 4;

const OIL_ACTS = ACTS[TYPE.OIL];
const METALS = []; // materials in which heat hops
HOPS.forEach((far, type) => { if (far !== 0) METALS.push(type); });

// One tick of heat.
export function heatPass(w) {
    const { warm, chunkCount, torch } = w, { every } = w.heatRates;
    const tick = w.heatTick++ / every;
    if (tick % 1 !== 0) return;
    if (torch !== null) markTorched(w, torch);
    if (w.crew !== null) {
        let due = 0;
        for (let c = 0; c < chunkCount; c++) due += warm[c];
        if (w.crew.pays(due / 4)) {
            w.crew.heat(tick);
            return catchUp(w);
        }
    }
    for (let cy = tick >> 1 & 1; cy < w.chunksY; cy += 2) heatRow(w, tick, cy);
}

// The chunks of this tick in a row of chunks. No two rows of a tick touch, so cores can share them out.
export function heatRow(w, tick, cy) {
    const { warm, chunksX } = w, pass = tick >> 2;
    for (let cx = tick & 1; cx < chunksX; cx += 2) {
        const c = cy * chunksX + cx;
        if (warm[c] === 0) continue;
        conduct(w, c, cx, cy, (pass & 1) === 0);
        w.copied[c] = 0;
        if (pass % SAVE_EVERY === 0) w.changed[c] = 1;
    }
}

// Glass that cracked and steam that came out while several cores worked on the heat. A crack
// and a puff of steam can get far, so they waited for the end.
function catchUp(w) {
    const { counts, sinking, width } = w;
    for (let k = 0; k < counts[LATE]; k++) {
        const what = sinking[k];
        if (what < 0) shatter(w, ~what, CRACK);
        else vent(w, what, what % width, (what / width) | 0);
    }
    counts[LATE] = 0;
}

function markTorched(w, { x, y, size }) {
    const r = size >> 1, x1 = Math.min(w.width - 1, x + r), y1 = Math.min(w.height - 1, y + r);
    for (let cy = Math.max(0, y - r) >> CHUNK_BITS; cy <= y1 >> CHUNK_BITS; cy++) {
        for (let cx = Math.max(0, x - r) >> CHUNK_BITS; cx <= x1 >> CHUNK_BITS; cx++) w.warm[cy * w.chunksX + cx] = 1;
    }
}

// Something with this chance per pass. Huge worlds make half the passes.
const happens = (w, p) => w.rand() < (w.heatRates.every === 1 ? p : p * (2 - p));

// Passes go left and right in turn, or heat would spread faster to one side.
function conduct(w, c, cx, cy, leftward) {
    const { cells, temp, life, width, height, heatRates, torch } = w;
    const { pair, limit, air, leak, flame, gas, every } = heatRates;
    const x0 = cx * CHUNK, y0 = cy * CHUNK, x1 = Math.min(width, x0 + CHUNK), y1 = Math.min(height, y0 + CHUNK);
    // The next chunk may be at rest. Nothing flows into it until something near it is warm.
    const coldX = cx < w.chunksX - 1 && w.warm[c + 1] === 0 ? x1 - 1 : -1;
    const coldY = cy < w.chunksY - 1 && w.warm[c + w.chunksX] === 0 ? y1 - 1 : -1;
    const catching = every === 1 ? BURNS_IN : BURNS_IN * (2 - BURNS_IN);
    let most = 0, edges = 0, kinds = 0; // a bit for each material that is warm or has a warm neighbor
    for (let y = y0; y < y1; y++) for (let k = x0; k < x1; k++) {
        const x = leftward ? x0 + x1 - 1 - k : k, i = y * width + x;
        const a = cells[i];
        if (a === TYPE.EMPTY) continue;
        const stored = temp[i];
        let off = stored - AMBIENT;
        const cap = CAP[a];
        // Flames, steam and nitrogen are never at room temperature, so nothing happens here.
        if (stored === AMBIENT && temp[i + 1] === AMBIENT && temp[i + width] === AMBIENT && temp[i - 1] === AMBIENT &&
            temp[i - width] === AMBIENT && life[i] <= 0 && torch === null) continue;
        kinds |= 1 << a;
        if (cap !== 0) {
            const low = LOW[a], high = HIGH[a], t = stored < low ? low : stored > high ? high : stored;
            const l = life[i], fuel = FUEL[a] !== 0 || l > OILY || l < -OILY, burning = fuel && l > 0;
            const same = pair[a << 5 | a], sameLimit = limit[a << 5 | a];
            let q = leak[a] * (AMBIENT - t), open = 0, wet = false, chilled = false, lit = false, seared = false, boiled = false;
            for (let side = 0; side < 4; side++) {
                let n;
                if (side === 0) { if (x === width - 1) continue; n = i + 1; }
                else if (side === 1) { if (y === height - 1) continue; n = i + width; }
                else if (side === 2) { if (x === 0) continue; n = i - 1; }
                else { if (y === 0) { open++; continue; } n = i - width; }
                const b = cells[n];
                if (b === a && !fuel) { // most pairs, and nothing special happens in them
                    if (side > 1 || (side === 0 ? x === coldX : y === coldY)) continue;
                    const near = temp[n], tn = near < low ? low : near > high ? high : near;
                    let f = same * (tn - t);
                    if (f > sameLimit) f = sameLimit; else if (f < -sameLimit) f = -sameLimit;
                    q += f;
                    temp[n] = near - f / cap;
                } else if (CAP[b] !== 0) {
                    const near = temp[n], m = life[n], fuelToo = FUEL[b] !== 0 || m > OILY || m < -OILY, burningToo = fuelToo && m > 0;
                    if (b === TYPE.WATER || b === TYPE.ICE) wet = true;
                    if (burningToo) lit = true;
                    else if (fuel && near > GLOW) { lit = true; if (!fuelToo) seared = true; }
                    if (side > 1) continue; // that particle works this pair out
                    if (side === 0 ? x === coldX : y === coldY) continue;
                    const tn = near < LOW[b] ? LOW[b] : near > HIGH[b] ? HIGH[b] : near;
                    if (tn === t) continue;
                    // Some things get only so hot from it.
                    if (t > tn ? tn > (burning ? FLAME_MAX[b] : SPARED[a << 5 | b]) : t > (burningToo ? FLAME_MAX[a] : SPARED[b << 5 | a])) continue;
                    const both = a << 5 | b, most = limit[both];
                    let share = pair[both];
                    if (share < flame && (burning || burningToo || (fuel && tn > GLOW) || (fuelToo && t > GLOW))) share = flame;
                    let f = share * (tn - t);
                    if (f > most) f = most; else if (f < -most) f = -most;
                    if (near > FILM && (a === TYPE.WATER || a === TYPE.ACID)) {
                        temp[n] = near - f / CAP[b];
                        if (!flashes(w, a, t, f)) continue;
                        boil(w, i, x, y);
                        boiled = true;
                        break;
                    }
                    q += f;
                    if (stored > FILM && (b === TYPE.WATER || b === TYPE.ACID)) {
                        if (flashes(w, b, tn, -f)) boil(w, n, side === 0 ? x + 1 : x, side === 0 ? y : y + 1);
                    } else temp[n] = near - f / CAP[b];
                } else if (b === TYPE.FIRE) {
                    lit = true;
                    if (t < FLAME_MAX[a] && t < temp[n]) q += spend(life, n, flame * (temp[n] - t), FLAME_COST);
                } else if (gas[b] !== 0) {
                    const stops = GAS_STOPS[b], cold = temp[n] < stops, gap = cold ? t - temp[n] : temp[n] - t;
                    if (cold && t > AMBIENT) open++; // it takes no less than plain air would
                    if (cold ? t <= stops : t >= stops) continue;
                    const joules = spend(life, n, Math.min(GAS_MOST[b], Math.min(gas[b], cap / 4) * gap), GAS_COST[b]);
                    q += cold ? -joules : joules;
                    if (cold && gap > CRACKS_AT[a]) chilled = true;
                } else open++;
            }
            if (boiled) { edges |= sidesOf(x, y, x0, y0, x1, y1); most = Math.max(most, 1); continue; }
            const torched = torch !== null && (fuel || l < 0 || TORCHED[a] !== 0) && isTorched(w, x, y);
            if (torched) {
                lit = true;
                if (t < START[TYPE.FIRE]) q += flame * (START[TYPE.FIRE] - t);
            }
            if (open > 0) {
                const glow = t > 0 ? t / 600 : 0; // hot things also lose heat as light
                q -= Math.min(open * air[a] * (1 + glow * glow), MOST_LOST * cap) * (t - AMBIENT);
            }
            let now = stored + q / cap;
            let acts = ACTS[a];
            if (l !== 0) {
                if (burning) now += (BURNS[a] - now) * catching;
                else if (now > 100 && l < 0 && l >= -OILY && POROUS[a] !== 0) now = steamOff(w, i, x, y, a, now);
                if (l < -OILY && acts > OIL_ACTS && FUEL[a] === 0) acts = OIL_ACTS;
            }
            temp[i] = now;
            off = now - AMBIENT;
            if (now >= acts || now <= LOW_DONE[a]) {
                if (now >= HIGH_DONE[a] || now <= LOW_DONE[a]) change(w, i, x, y, a, now, wet);
                else react(w, i, x, y, a, now, lit, seared, torched);
            } else if (((wet && now > CRACKS_AT[a]) || chilled) && happens(w, CRACKS[a])) crack(w, i, x, y);
        }
        if (off < 0) off = -off;
        if (off <= SETTLED) continue;
        if (off > most) most = off;
        edges |= sidesOf(x, y, x0, y0, x1, y1);
    }
    for (let m = 0; m < METALS.length; m++) if (kinds >>> METALS[m] & 1) hop(w, METALS[m], c, x0, y0, x1, y1, leftward);
    if (most > REDDENS - AMBIENT || w.glows[c] !== 0) {
        w.redraw[c] = 1;
        w.glows[c] = 0;
    }
    if (edges & 1 && cx > 0) ask(w, c - 1);
    if (edges & 2 && cx < w.chunksX - 1) ask(w, c + 1);
    if (edges & 4 && cy > 0) ask(w, c - w.chunksX);
    if (edges & 8 && cy < w.chunksY - 1) ask(w, c + w.chunksX);
    if (most === 0 && w.asked[c] === 0) {
        for (let y = y0; y < y1; y++) temp.fill(AMBIENT, y * width + x0, y * width + x1);
        w.warm[c] = 0;
    }
    w.asked[c] = 0;
}

// Which edges of its chunk a cell is on.
const sidesOf = (x, y, x0, y0, x1, y1) => (x === x0 ? 1 : 0) | (x === x1 - 1 ? 2 : 0) | (y === y0 ? 4 : 0) | (y === y1 - 1 ? 8 : 0);

// Metal carries heat much further than touch alone would in this time. Every cell also
// trades with those HOPS cells to its right and below, when all between them is the same metal.
function hop(w, type, c, x0, y0, x1, y1, leftward) {
    const { width, height, chunksX, warm } = w, far = HOPS[type];
    const right = x1 < width && warm[c + 1] !== 0 ? Math.min(width, x1 + far) : x1;
    const bottom = y1 < height && warm[c + chunksX] !== 0 ? Math.min(height, y1 + far) : y1;
    for (let y = y0; y < y1; y++) evenOut(w, type, far, y * width + (leftward ? right - 1 : x0), leftward ? -1 : 1, right - x0);
    for (let x = x0; x < x1; x++) evenOut(w, type, far, (leftward ? bottom - 1 : y0) * width + x, leftward ? -width : width, bottom - y0);
}

// One line of cells, starting at i. All of one material, so they give and take the same degrees.
function evenOut(w, type, far, i, next, count) {
    const { cells, temp } = w, high = HIGH[type], back = far * next;
    const share = w.heatRates.every === 1 ? HOP_SHARE : HOP_SHARE * (2 - HOP_SHARE);
    for (let run = 0; count > 0; count--, i += next) {
        if (cells[i] !== type) { run = 0; continue; }
        if (++run <= far) continue;
        const here = temp[i], there = temp[i - back];
        const gap = (there > high ? high : there) - (here > high ? high : here);
        if (gap < HOP_FROM && gap > -HOP_FROM) continue;
        temp[i] = here + share * gap;
        temp[i - back] = there - share * gap;
    }
}

function ask(w, c) { w.warm[c] = w.asked[c] = 1; }

// A flame or a puff of gas that heats or cools something gets shorter by it.
function spend(life, n, joules, cost) {
    life[n] = Math.max(1, life[n] - joules * cost);
    return joules;
}

// Does a drop of water or acid that takes up this much heat boil away in one go?
const flashes = (w, type, t, joules) => w.rand() < joules / ((HIGH_DONE[type] - t) * CAP[type]);

function boil(w, i, x, y) {
    if (w.cells[i] === TYPE.ACID) boilAcid(w, i, x, y);
    else w.set(i, x, y, TYPE.STEAM);
}

// --- What heat and cold do ---

// For a hit from the air: finish a change that this cell has just earned.
export function settle(w, i, x, y, lit = false) {
    const a = w.cells[i];
    if (w.temp[i] > 100 && isDamp(w.life[i]) && POROUS[a] !== 0) w.temp[i] = steamOff(w, i, x, y, a, w.temp[i]);
    const now = w.temp[i];
    if (now >= HIGH_DONE[a] || now <= LOW_DONE[a]) change(w, i, x, y, a, now, false);
    else if (now >= ACTS[a] || (w.life[i] < -OILY && now >= OIL_ACTS && FUEL[a] === 0)) react(w, i, x, y, a, now, lit, false, false);
}

// Melt, freeze, set or boil. The particle has taken up or lost all the heat that takes,
// and what is left over goes into what it becomes. That never makes it hotter than it was.
function change(w, i, x, y, a, now, wet) {
    const melts = now >= HIGH_DONE[a], over = now - (melts ? HIGH_DONE[a] : LOW_DONE[a]);
    let to = melts ? HIGH_TO[a] : LOW_TO[a];
    if (to === TYPE.STEAM) return boil(w, i, x, y);
    if (STATE_OF[to] === STATE.STATIC && STATE_OF[a] !== STATE.STATIC && !rests(w, i, x, y)) {
        if (a !== TYPE.LAVA || !isLoose(w, i, y)) { w.temp[i] = now - over; return; } // waits
        to = TYPE.GRAVEL;
    } else if (a === TYPE.LAVA && wet && w.rand() < CRUMBLES) to = TYPE.GRAVEL;
    const from = !melts ? LOW[a] : LOW[to] > -Infinity ? LOW[to] : HIGH[a];
    w.set(i, x, y, to, from + over * Math.min(1, CAP[a] / CAP[to]));
}

// The water in a damp cell keeps it from getting any hotter than this until it has all
// boiled off. Returns the new temperature.
function steamOff(w, i, x, y, a, now) {
    const { life } = w;
    const units = Math.min(-life[i], (now - 100) * CAP[a] / (FUEL[a] ? DRYING_WOOD : DRYING) + w.rand() | 0);
    if (units === 0) return 100;
    store(w, i, x, y, IN_WATER, -life[i] - units);
    if (count(w.steamed, 0, units)) { if (w.putsOff) w.putOff(i); else vent(w, i, x, y); }
    if (a === TYPE.WET_SAND && w.cells[i] === TYPE.SAND && lavaBeside(w, i, x, y) >= 0 && w.rand() < BAKES) w.set(i, x, y, TYPE.STONE);
    return 100;
}

// Solid things need something to hold on to, or stone and ice would hang in the air. Ice also floats on still water.
function rests(w, i, x, y) {
    if (w.vy[i] !== 0) return false;
    if (y === w.height - 1) return true;
    const { cells, width } = w, below = STATE_OF[cells[i + width]];
    return below === STATE.STATIC || (below === STATE.POWDER && w.vy[i + width] === 0) ||
        (cells[i] === TYPE.WATER && cells[i + width] === TYPE.WATER && w.vy[i + width] === 0) ||
        (y > 0 && STATE_OF[cells[i - width]] === STATE.STATIC) ||
        (x > 0 && STATE_OF[cells[i - 1]] === STATE.STATIC) ||
        (x < width - 1 && STATE_OF[cells[i + 1]] === STATE.STATIC);
}

// Lava in the air or sinking through something thin. On other lava it is not loose, or a
// pool would fill up with gravel.
function isLoose(w, i, y) {
    const below = w.cells[i + w.width];
    return w.vy[i] !== 0 || OPEN[below] === 1 || below === TYPE.WATER || below === TYPE.ACID || below === TYPE.OIL;
}

function lavaBeside(w, i, x, y) {
    const { cells, width } = w;
    if (y > 0 && cells[i - width] === TYPE.LAVA) return i - width;
    if (x > 0 && cells[i - 1] === TYPE.LAVA) return i - 1;
    if (x < width - 1 && cells[i + 1] === TYPE.LAVA) return i + 1;
    return y < w.height - 1 && cells[i + width] === TYPE.LAVA ? i + width : -1;
}

// Hot enough to burn, explode or sink into lava.
function react(w, i, x, y, a, now, lit, seared, torched) {
    if (a === TYPE.NANOBOT) return arm(w, i, x, y);
    if (a === TYPE.ASH && now >= ACTS[a]) {
        const lava = lavaBeside(w, i, x, y);
        if (lava >= 0 && happens(w, SWALLOWS)) {
            w.temp[lava] -= SWALLOW_COST / CAP[TYPE.LAVA];
            return w.set(i, x, y, w.rand() < 0.3 ? TYPE.FIRE : TYPE.EMPTY);
        }
    }
    // Burns already, is damp, was just put out, or has no oil in it.
    const l = w.life[i];
    if (l > 0 || isDamp(l) || (l === 0 && !FUEL[a])) return;
    if ((lit && (torched || hasAir(w, i, x, y))) || (now >= AUTO[a] && breathes(w, i, x, y))) ignite(w, i, x, y);
    else if (seared && now >= AUTO[a] && FUEL[a] && a !== TYPE.OIL && happens(w, CHARS)) w.set(i, x, y, TYPE.ASH); // no air
}

export function crack(w, i, x, y) {
    if (w.cells[i] === TYPE.GLASS) { if (w.putsOff) w.putOff(~i); else shatter(w, i, CRACK); }
    else w.set(i, x, y, TYPE.GRAVEL);
}
