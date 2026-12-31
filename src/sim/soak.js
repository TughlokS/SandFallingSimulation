// Soaking. Loose and porous things drink water and oil and pass it on: down, sideways and
// a little up. What a cell holds is in World.life, see OILY in elements.js. How much, how
// far and how fast is in the soak entry of every material there.
//
// Only chunks where something can still change are visited, 15 times a second each.

import {
    TYPE, STATE, STATE_OF, OPEN, CAP, OILY, DROP, IN_WATER, IN_OIL, isDamp,
    POROUS, DRY_AS, FULL_AS, HOLDS, KEEPS, CLINGS, LEAKS, SOAK_SPEED, DRINKS, STEP_DOWN, STEP_SIDE, STEP_UP
} from '../elements.js';
import { CHUNK, CHUNK_BITS } from './world.js';
import { burnGrain } from './burning.js';

const GROUPS = 8;          // every tick visits an eighth of the chunks
const TURNS_WET = 4;       // units over half full before a dry grain counts as wet, so it doesn't flicker
const LEAKS_FROM = 0.7;    // fuller than this it leaks
const LEAK = 0.3;          // chances per visit
const FLOATS_OUT = 0.06;
const DRIES = 10 * GROUPS / 120; // units per visit, 10 a second
const DRIES_THROUGH = 6;   // dry grains
const FED = 255;           // World.fed beside water. One less for every grain on the way from there.
const FORGETS = 40;        // how much of it is gone per visit when the water is
const EVEN = 0.1;          // how much wetter than the grain that feeds it a grain can be
const SHARE = Float32Array.from(HOLDS, holds => holds && 1 / holds);

const LIQUID = new Int8Array(32).fill(-1);
LIQUID[TYPE.WATER] = IN_WATER;
LIQUID[TYPE.OIL] = IN_OIL;
const countOf = liquid => liquid === IN_WATER ? 0 : 1; // in World.taken and World.given

const unitsIn = life => life >= 0 ? 0 : life < -OILY ? -life - OILY : -life;
const happens = (w, p, every) => w.rand() < (every === 1 ? p : p * (2 - p));

// One tick of soaking. Huge worlds make half the visits, and do twice as much in each.
export function seep(w) {
    const { seeping, chunkCount } = w, { every } = w.heatRates;
    const tick = w.soakTick++ / every;
    if (tick % 1 !== 0) return;
    const group = tick % GROUPS;
    if (w.crew !== null) {
        let due = 0;
        for (let c = 0; c < chunkCount; c++) due += seeping[c];
        if (w.crew.pays(due / GROUPS)) return w.crew.seep(group);
    }
    for (let cy = group >> 2; cy < w.chunksY; cy += 2) seepRow(w, group, cy);
}

// The chunks of one group in a row of chunks. No two rows of a group touch, so cores can share them out.
export function seepRow(w, group, cy) {
    const { seeping, chunksX } = w, { every } = w.heatRates;
    for (let cx = group & 3; cx < chunksX; cx += 4) {
        const c = cy * chunksX + cx;
        if (seeping[c] !== 0 && !visit(w, cx, cy, every)) seeping[c] = 0;
    }
}

// Returns true while anything in the chunk can still soak, burn or dry.
function visit(w, cx, cy, every) {
    const { cells, life, width, height } = w;
    const x0 = cx * CHUNK, y0 = cy * CHUNK, x1 = Math.min(width, x0 + CHUNK), y1 = Math.min(height, y0 + CHUNK);
    const leftward = w.rand() < 0.5, first = leftward ? x1 - 1 : x0, way = leftward ? -1 : 1, across = x1 - x0;
    let busy = false;
    for (let y = y1 - 1; y >= y0; y--) for (let k = 0, i = y * width + first; k < across; k++, i += way) {
        const type = cells[i];
        if (POROUS[type] === 0) continue;
        const x = first + k * way;
        if (life[i] > 0) { // burning
            if (life[i] > OILY) { burnGrain(w, i, x, y, every); busy = true; }
            continue;
        }
        if (drink(w, i, x, y, type, every)) busy = true;
        if (life[i] === 0) continue;
        if (passOn(w, i, x, y, type, leftward, every)) busy = true;
        if (LEAKS[type] !== 0 && leak(w, i, x, y, type, every)) busy = true;
        if (isDamp(life[i])) {
            if (feed(w, i, x, y, type)) busy = true;
            if (w.fed[i] === 0 && dry(w, i, x, y, type, every)) busy = true;
        }
    }
    return busy;
}

// The only place that writes how much a cell holds. Half full, sand becomes wet sand,
// ash sludge and wood oiled wood.
export function store(w, i, x, y, liquid, units) {
    const type = w.cells[i], at = type | liquid, half = HOLDS[at] >> 1;
    const to = units >= (type === DRY_AS[type] ? half + TURNS_WET : half) ? FULL_AS[at] : DRY_AS[type];
    if (to !== type) {
        const speed = w.vy[i];
        w.set(i, x, y, to);
        w.vy[i] = speed;
    }
    w.life[i] = units <= 0 ? 0 : liquid === IN_WATER ? -units : -OILY - units;
    const c = markSeeping(w, x, y);
    w.redraw[c] = w.changed[c] = 1;
}

// Have a cell looked at again, and its neighbors too. Returns its chunk.
function markSeeping(w, x, y) {
    const { seeping, chunksX } = w, cx = x >> CHUNK_BITS, cy = y >> CHUNK_BITS, c = cy * chunksX + cx;
    const ex = x & (CHUNK - 1), ey = y & (CHUNK - 1);
    seeping[c] = 1;
    if (ex === 0 && cx > 0) seeping[c - 1] = 1;
    if (ex === CHUNK - 1 && cx < chunksX - 1) seeping[c + 1] = 1;
    if (ey === 0 && cy > 0) seeping[c - chunksX] = 1;
    if (ey === CHUNK - 1 && cy < w.chunksY - 1) seeping[c + chunksX] = 1;
    return c;
}

// Units that still fit in, or 0 when it holds the other liquid or burns.
export function roomFor(w, i, liquid) {
    const type = w.cells[i], l = w.life[i];
    if (POROUS[type] === 0 || l > 0 || (l !== 0 && isDamp(l) !== (liquid === IN_WATER))) return 0;
    return HOLDS[type | liquid] - unitsIn(l);
}

// Units that a cell took from a particle. Returns true when that particle is used up.
export const take = (w, liquid, units) => count(w.taken, countOf(liquid), units);

// Units that came out of a cell. Returns true when they make a particle.
const giveBack = (w, liquid, units) => count(w.given, countOf(liquid), units);

// Adds units up until they make a particle. Several cores may do this at once.
export function count(total, k, units) {
    for (;;) {
        const had = Atomics.load(total, k), full = had + units >= DROP;
        if (Atomics.compareExchange(total, k, had, full ? had + units - DROP : had + units) === had) return full;
    }
}

// Take up liquid that lies on or beside it, from above first.
function drink(w, i, x, y, type, every) {
    const { cells, life, width, height } = w, l = life[i];
    for (let side = 0; side < 4; side++) {
        let n, nx = x, ny = y;
        if (side === 0) { if (y === 0) continue; n = i - width; ny--; }
        else if (side === 1) { if (x === 0) continue; n = i - 1; nx--; }
        else if (side === 2) { if (x === width - 1) continue; n = i + 1; nx++; }
        else { if (y === height - 1) continue; n = i + width; ny++; }
        const liquid = LIQUID[cells[n]];
        if (liquid < 0 || life[n] > 0) continue; // burning oil stays where it is
        if (l !== 0 && isDamp(l) !== (liquid === IN_WATER)) {
            if (side !== 0 || liquid !== IN_WATER || STATE_OF[type] === STATE.STATIC) continue;
            if (happens(w, FLOATS_OUT, every)) floatOut(w, i, x, y, n);
            return true;
        }
        const units = unitsIn(l), room = HOLDS[type | liquid] - units;
        if (room <= 0) return false;
        const sip = Math.min(room, DRINKS[type | liquid] * every + w.rand() | 0);
        if (sip > 0) {
            carry(w, n, nx, ny, i, x, y, sip, liquid);
            store(w, i, x, y, liquid, units + sip);
            if (take(w, liquid, sip)) w.set(n, nx, ny, TYPE.EMPTY);
        }
        return true;
    }
    return false;
}

// Water on top of an oily grain gets in, and the oil floats up through it.
function floatOut(w, i, x, y, above) {
    const units = unitsIn(w.life[i]);
    Atomics.add(w.taken, 0, units);
    if (giveBack(w, IN_OIL, units)) {
        Atomics.sub(w.taken, 0, DROP);
        w.set(above, x, y - 1, TYPE.OIL);
    }
    store(w, i, x, y, IN_WATER, units);
}

// Pass some on to what lies around it, down first. Nothing moves until this cell is
// fuller than the next by one part in as many levels as the liquid spreads.
function passOn(w, i, x, y, type, leftward, every) {
    const { cells, life, width, height } = w;
    const liquid = isDamp(life[i]) ? IN_WATER : IN_OIL, at = type | liquid;
    const holds = HOLDS[at], keeps = KEEPS[at], endless = STEP_DOWN[at] === 0;
    let units = unitsIn(life[i]), busy = false;
    for (let side = 0; side < 4 && units > keeps; side++) {
        let n, nx = x, ny = y, least = STEP_SIDE[at];
        if (side === 0) { if (y === height - 1) continue; n = i + width; ny++; least = STEP_DOWN[at]; }
        else if (side === 3) { if (y === 0) continue; n = i - width; ny--; least = Math.max(STEP_UP[at], STEP_UP[cells[n] | liquid]); }
        else if ((side === 1) === leftward) { if (x === 0) continue; n = i - 1; nx--; }
        else { if (x === width - 1) continue; n = i + 1; nx++; }
        const to = cells[n], l = life[n];
        if (POROUS[to] === 0 || l > 0 || (l !== 0 && isDamp(l) !== (liquid === IN_WATER))) continue;
        const has = unitsIn(l), room = HOLDS[to | liquid] - has;
        if (room <= 0) continue;
        let give = units - keeps;
        if (side !== 0 || !endless) {
            give = Math.min(give, (units / holds - has / HOLDS[to | liquid] - least) * Math.min(holds, HOLDS[to | liquid]) / 2);
        }
        if (DRY_AS[to] !== DRY_AS[type]) give = Math.min(give, units - CLINGS[type] * holds);
        if (give < (endless && side !== 0 ? 1 : 0.5)) continue;
        busy = true;
        give = Math.min(room, give * Math.min(1, every * Math.min(SOAK_SPEED[at], SOAK_SPEED[to | liquid])) + w.rand() | 0);
        if (give <= 0) continue;
        carry(w, i, x, y, n, nx, ny, give, liquid);
        units -= give;
        store(w, i, x, y, liquid, units);
        store(w, n, nx, ny, liquid, has + give);
    }
    return busy;
}

// Liquid brings some of its warmth along.
function carry(w, from, x, y, to, nx, ny, units, liquid) {
    const { cells, temp } = w;
    if (temp[from] === temp[to]) return;
    const a = CAP[cells[from]], b = CAP[cells[to]];
    const joules = (w.seen(from) - w.seen(to)) * Math.min(a, b, units / DROP * CAP[liquid === IN_WATER ? TYPE.WATER : TYPE.OIL]) / 2;
    temp[from] -= joules / a;
    temp[to] += joules / b;
    w.markWarm(x, y);
    w.markWarm(nx, ny);
}

// Gravel that is nearly full lets go of its liquid where its side is open.
function leak(w, i, x, y, type, every) {
    const { cells, life } = w, liquid = isDamp(life[i]) ? IN_WATER : IN_OIL, at = type | liquid;
    const units = unitsIn(life[i]);
    if (units <= HOLDS[at] * LEAKS_FROM) return false;
    const to = x > 0 && OPEN[cells[i - 1]] ? -1 : x < w.width - 1 && OPEN[cells[i + 1]] ? 1 : 0;
    if (to === 0) return false;
    if (!happens(w, LEAK, every)) return true;
    if (giveBack(w, liquid, units - KEEPS[at])) w.set(i + to, x + to, y, liquid === IN_WATER ? TYPE.WATER : TYPE.OIL, w.seen(i));
    store(w, i, x, y, liquid, KEEPS[at]);
    return true;
}

// Damp things dry in the air, also through some dry grains on top.
function dry(w, i, x, y, type, every) {
    if (!isAired(w, i, x, y)) return false;
    const units = DRIES * every * (type === TYPE.SLUDGE ? 0.5 : 1) + w.rand() | 0;
    if (units > 0) store(w, i, x, y, IN_WATER, unitsIn(w.life[i]) - units);
    return true;
}

function isAired(w, i, x, y) {
    const { cells, life, width } = w;
    if ((x > 0 && OPEN[cells[i - 1]] === 1) || (x < width - 1 && OPEN[cells[i + 1]] === 1)) return true;
    let up = i - width;
    for (let k = 0; k < DRIES_THROUGH && up >= 0 && POROUS[cells[up]] === 1 && life[up] === 0; k++) up -= width;
    return up < 0 || OPEN[cells[up]] === 1;
}

// Water feeds the damp grains around it, and those the next ones, as long as they don't get
// wetter on the way. Nothing dries that is fed. Returns true when this one changed.
function feed(w, i, x, y, type) {
    const { cells, life, fed, width, height } = w;
    const least = -life[i] * SHARE[type] - EVEN, had = fed[i];
    let most = 0;
    for (let side = 0; side < 4; side++) {
        let n;
        if (side === 0) { if (y === 0) continue; n = i - width; }
        else if (side === 1) { if (x === 0) continue; n = i - 1; }
        else if (side === 2) { if (x === width - 1) continue; n = i + 1; }
        else { if (y === height - 1) continue; n = i + width; }
        const next = cells[n], l = life[n];
        if (next === TYPE.WATER) { most = FED + 1; break; }
        if (fed[n] > most && l < 0 && l >= -OILY && POROUS[next] !== 0 && -l * SHARE[next] >= least) most = fed[n];
    }
    const now = most > had ? most - 1 : Math.max(0, had - FORGETS);
    if (now === had) return false;
    fed[i] = now;
    markSeeping(w, x, y);
    return true;
}

// --- Fine grains trickle into the gaps between coarse ones, only so deep ---

// Not mud: gravel sinks in it, so the two would trade places forever.
const TRICKLES = 0.05; // chance per tick
const SIFTS = new Uint8Array(1024); // levels, at fine << 5 | coarse
for (const [fine, coarse, levels] of [
    [TYPE.SAND, TYPE.GRAVEL, 3], [TYPE.ASH, TYPE.GRAVEL, 4], [TYPE.LAVA, TYPE.GRAVEL, 2], [TYPE.SAND, TYPE.ASH, 2]
]) SIFTS[fine << 5 | coarse] = levels;

// Returns true when it sank by a level. A grain only sinks where the bed goes on below,
// or single stones would climb up through sand.
export function sift(w, i, x, y, c, type) {
    if (y >= w.height - 2) return false;
    const { cells, width } = w, coarse = cells[i + width], levels = SIFTS[type << 5 | coarse];
    if (levels === 0 || cells[i + 2 * width] !== coarse) return false;
    for (let n = i - width, k = 2 * levels, passed = 0; k > 0 && n >= 0 && (cells[n] === coarse || cells[n] === type); k--, n -= width) {
        if (cells[n] === coarse && ++passed === levels) return false;
    }
    w.stayAwake(c);
    if (w.rand() >= TRICKLES * w.ticks) return false;
    w.move(i, x, y, i + width, x, y + 1);
    return true;
}
