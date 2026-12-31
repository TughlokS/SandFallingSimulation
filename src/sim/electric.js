// Electricity: bolts through the air, and charge that runs through whatever conducts.
//
// A charge is a front that moves out from where it was put in. Every cell it enters
// lights up, takes some heat and passes on a little less than it got. A cell that is lit,
// or was a moment ago, takes no other charge, so a front never turns back and always runs out.

import { TYPE, OPEN, CAP, AMBIENT, MAX_TEMP, GONE_AT, LOSES, WIRE_HEAT } from '../elements.js';
import { MOST_LIT, LIT_COUNT, TURN } from './world.js';
import { BOLT, ARC, BEAM, BURSTS, GROWS, FADES, PX, PY, POWER } from './flying.js';
import { light } from './burning.js';
import { settle } from './thermal.js';
import { arm } from './blast.js';
import { vaporize } from './impact.js';

export const FULL = 1000;  // strength of the strongest bolt
export const LIT = 24;     // ticks a cell stays lit
// Ticks it stays dark after that. A large area that flashes more than three times a second
// can set off seizures, so together these have to be more than 40.
export const RESTS = 24;
const RINGS = 6;           // cells a front moves per tick
const LIGHTS = 0.2;        // chance that a bolt lights fuel, however weak it is

// Put a charge into a cell. Returns false if it takes none.
export function zap(w, i, strength) {
    if (LOSES[w.cells[i]] === 0 || w.charge[i] !== 0) return false;
    // Sparks on two cores may do this at once, so each takes a place of its own.
    const { counts, front } = w, place = Atomics.add(counts, LIT_COUNT, 1);
    if (place >= MOST_LIT) { Atomics.sub(counts, LIT_COUNT, 1); return false; }
    enter(w, i, i % w.width, (i / w.width) | 0, strength, place, front, Atomics.add(counts, front.counter, 1));
    w.hasCharge = true;
    return true;
}

function enter(w, i, x, y, strength, place, front, at) {
    const type = w.cells[i];
    front.cells[at] = i;
    front.strength[at] = strength;
    w.charge[i] = LIT + RESTS;
    w.lit[place] = i;
    w.temp[i] = Math.min(MAX_TEMP, w.temp[i] + WIRE_HEAT[type] * strength / FULL / CAP[type]);
    w.markWarm(x, y);
}

export const isLit = (w, i) => w.charge[i] > RESTS;

// One tick for all the charge there is.
export function runCharge(w) {
    if (w.litCount === 0) return;
    const { cells, charge, lit, width, height } = w;
    for (let ring = 0; ring < RINGS && w.front.count > 0; ring++) {
        const front = w.front, next = w.nextFront;
        w.counts[TURN] ^= 1;
        next.count = 0;
        for (let k = 0, count = front.count; k < count; k++) {
            const i = front.cells[k], strength = front.strength[k], x = i % width, y = (i / width) | 0;
            for (let ny = y > 0 ? y - 1 : y; ny <= y + 1 && ny < height; ny++) {
                for (let nx = x > 0 ? x - 1 : x; nx <= x + 1 && nx < width; nx++) {
                    const n = ny * width + nx, loss = LOSES[cells[n]];
                    if (charge[n] === 0 && loss !== 0 && strength > loss && w.litCount < MOST_LIT) enter(w, n, nx, ny, strength - loss, w.litCount++, next, next.count++);
                }
            }
        }
    }
    let kept = 0;
    for (let k = 0; k < w.litCount; k++) if (--charge[lit[k]] > 0) lit[kept++] = lit[k];
    w.litCount = kept;
}

// --- Bolts ---

const SHOWS = 3;           // ticks an arc can be seen that is there at once
const LOOKS = 8;           // times it looks ahead for something that conducts, before each of its pieces
const LOOKS_WIDE = 0.7, BENDS = 0.75; // radians to each side
const DRIFTS = 0.3, COMES_BACK = 0.85; // how it wanders off its line over many pieces
const PIECE = [2, 7];      // cells
const SEES = [14, 60];     // cells ahead, more for a bolt that reaches further
const EASY = 0.6, HARDER = 1.15; // what a cell costs it on the way to something that conducts, and without
const USUAL = 0.5, SHORTEST = 0.2, LONGEST = 2.2; // how far bolts get, as shares of the reach
const DIMMEST = 0.35, TIP = 0.25; // how bright: the weakest bolt, and the end of any bolt
const FORKS = 2.5;         // forks on the way of one bolt
const SHARE = [0.2, 0.45]; // of its energy that goes into a fork
const THREADS = 0.08;      // chance per piece for a thin thread that leads nowhere
const CRAWLS = 40;         // cells along a surface, at most

// A bolt from the jet. Each one has another amount of energy: most have little, a few a lot.
export function bolt(w, x, y, angle, reach, strength, joules) {
    const energy = reach * Math.max(SHORTEST, Math.min(LONGEST, -Math.log(1 - w.rand()) * USUAL + SHORTEST));
    branch(w, x, y, angle, energy, energy, 0, strength, joules, DIMMEST + (1 - DIMMEST) * strength / FULL);
}

// It gets where it goes at once, only the picture of it takes some ticks. It is made of
// short pieces that point roughly the same way, until it sees something that conducts and
// goes for that. It ends at the first thing that isn't open, or when its energy is used up.
// left is the energy it still has, of all there was when it started, and gone the cells it
// has behind it.
function branch(w, x, y, angle, all, left, gone, strength, joules, shines) {
    const { cells, width, height } = w, sees = Math.min(SEES[1], SEES[0] + all * 0.15);
    const inside = (cx, cy) => cx >= 0 && cx < width && cy >= 0 && cy < height;
    const full = left;
    let cx = Math.floor(x), cy = Math.floor(y), goal = false, goalX = 0, goalY = 0, drift = 0, bright = shines, aim = angle;
    while (left > 0) {
        for (let k = 0; k < LOOKS && !goal; k++) {
            const a = angle + (w.rand() * 2 - 1) * LOOKS_WIDE, far = 3 + w.rand() * sees;
            goalX = Math.floor(x + Math.cos(a) * far);
            goalY = Math.floor(y + Math.sin(a) * far);
            goal = inside(goalX, goalY) && LOSES[cells[goalY * width + goalX]] !== 0;
        }
        drift = drift * COMES_BACK + (w.rand() * 2 - 1) * DRIFTS;
        aim = (goal ? Math.atan2(goalY + 0.5 - y, goalX + 0.5 - x) : angle + drift) + (w.rand() * 2 - 1) * BENDS;
        const length = PIECE[0] + w.rand() * (PIECE[1] - PIECE[0]), steps = Math.ceil(length);
        const dx = Math.cos(aim) * length / steps, dy = Math.sin(aim) * length / steps;
        const fromX = x, fromY = y;
        let hits = -1, off = false;
        for (let s = 0; s < steps && hits < 0 && !off; s++) {
            x += dx;
            y += dy;
            const tx = Math.floor(x), ty = Math.floor(y);
            if (!inside(tx, ty)) off = true;
            else if (!OPEN[cells[ty * width + tx]]) hits = ty * width + tx;
            // Not between two corners either.
            else if (tx !== cx && ty !== cy && inside(cx, cy) && !OPEN[cells[cy * width + tx]] && !OPEN[cells[ty * width + cx]]) hits = cy * width + tx;
            else { cx = tx; cy = ty; }
        }
        const has = left / full;
        bright = shines * (TIP + (1 - TIP) * Math.sqrt(has));
        show(w, fromX, fromY, x, y, bright, gone / all);
        if (hits >= 0) {
            const metal = LOSES[cells[hits]] !== 0;
            strike(w, hits, strength * (0.4 + 0.6 * has), joules);
            if (!metal && inside(cx, cy)) crawl(w, cx, cy, aim, Math.min(CRAWLS, left * 0.5), strength * has, bright, gone / all);
            return;
        }
        if (off) return;
        left -= length * (goal ? EASY : HARDER);
        gone += length;
        if (w.rand() < THREADS) wander(w, x, y, aside(w, aim), 1 + w.rand() * 4 | 0, bright * 0.55, gone / all);
        if (left > PIECE[1] && w.rand() < FORKS * length / all) {
            const share = SHARE[0] + w.rand() * (SHARE[1] - SHARE[0]);
            branch(w, x, y, aside(w, aim), all, left * share, gone, strength * share, joules * share, bright * 0.75);
            left *= 1 - share;
        }
    }
    for (let k = 2 + w.rand() * 3 | 0; k > 0; k--) wander(w, x, y, aim + (w.rand() * 2 - 1) * 0.9, 1 + w.rand() * 3 | 0, bright, gone / all);
}

const aside = (w, angle) => angle + (w.rand() < 0.5 ? -1 : 1) * (0.35 + w.rand() * 0.65);

// Along the surface of what it hit, through open cells beside it. Ends in the first thing
// there that conducts.
function crawl(w, x, y, angle, far, strength, shines, when) {
    const { cells, width, height } = w;
    const solid = (cx, cy) => cx >= 0 && cx < width && cy >= 0 && cy < height && !OPEN[cells[cy * width + cx]];
    const turn = w.rand() < 0.5 ? 1 : -1;
    let dx = Math.cos(angle) * 0.5 - Math.sin(angle) * turn, dy = Math.sin(angle) * 0.5 + Math.cos(angle) * turn;
    let fromX = x, fromY = y;
    for (let gone = 1; gone <= far; gone++) {
        let best = 0.1, toX = -1, toY = -1;
        for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
            const n = ny * width + nx, type = cells[n];
            if (LOSES[type] !== 0) { show(w, fromX + 0.5, fromY + 0.5, nx + 0.5, ny + 0.5, shines, when); return strike(w, n, strength, 0); }
            if (!OPEN[type] || (nx !== x && ny !== y && solid(nx, y) && solid(x, ny))) continue;
            if (!solid(nx - 1, ny) && !solid(nx + 1, ny) && !solid(nx, ny - 1) && !solid(nx, ny + 1)) continue;
            const fits = ((nx - x) * dx + (ny - y) * dy) / Math.hypot(nx - x || 0.01, ny - y);
            if (fits > best) { best = fits; toX = nx; toY = ny; }
        }
        if (toX < 0) break;
        dx = dx * 0.6 + (toX - x) * 0.4;
        dy = dy * 0.6 + (toY - y) * 0.4;
        x = toX;
        y = toY;
        if (gone % 3 !== 0 && gone + 1 <= far) continue;
        show(w, fromX + 0.5, fromY + 0.5, x + 0.5, y + 0.5, shines * (1 - 0.8 * gone / far), when);
        fromX = x;
        fromY = y;
    }
}

// Only for show, see fly in flight.js. when is how far along its bolt a piece is, see
// brightness in streaks.js.
function show(w, x0, y0, x1, y1, shines, when, look = ARC, ticks = GROWS + FADES) {
    const p = w.flying.add(x1, y1, x1 - x0, y1 - y0, BOLT, look, Math.min(1, when), ticks), d = w.flying.data;
    if (p < 0) return;
    d[p + PX] = x0;
    d[p + PY] = y0;
    d[p + POWER] = shines;
}

// Can something that is only for show go there in a straight line? Not through two corners either.
function isClear(w, x0, y0, x1, y1) {
    const open = (x, y) => x >= 0 && x < w.width && y >= 0 && y < w.height && OPEN[w.cells[y * w.width + x]] === 1;
    const steps = Math.ceil(2 * Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 0.5));
    let cx = Math.floor(x0), cy = Math.floor(y0);
    for (let s = 1; s <= steps; s++) {
        const x = Math.floor(x0 + (x1 - x0) * s / steps), y = Math.floor(y0 + (y1 - y0) * s / steps);
        if (!open(x, y) || (x !== cx && y !== cy && !open(x, cy) && !open(cx, y))) return false;
        cx = x;
        cy = y;
    }
    return true;
}

// A side branch that leads nowhere.
function wander(w, x, y, angle, pieces, shines, when, ticks) {
    for (; pieces > 0; pieces--) {
        const a = angle + (w.rand() * 2 - 1) * BENDS, length = 2 + w.rand() * 4;
        const toX = x + Math.cos(a) * length, toY = y + Math.sin(a) * length;
        if (!isClear(w, x, y, toX, toY)) return;
        show(w, x, y, toX, toY, shines, when, ARC, ticks);
        x = toX;
        y = toY;
        shines *= 0.8;
    }
}

// --- The beam that bolts join into at high force ---

const CORE = 0.7, SWAYS = 0.03; // share of the reach that is one line, and how much its end moves to each side
const SOLID = 0.55, THINS = 6; // share of that line before it gets thinner, and the steps in which it does
const SPOTS = 3;           // cells a tick it heats
const RUNS_OFF = 0.5;      // share of its heat that a conductor carries away
const ARC_EVERY = 45;      // cells of beam for each arc around it that starts in a tick
const ARC_LONG = [12, 50], ARC_OUT = [3, 9]; // cells

// A straight line to the first thing in the way. It turns what it can to vapor and goes on
// behind it, until its heat is used up. focus says how much of a beam it is yet.
export function beam(w, x, y, dx, dy, reach, strength, focus, joules, degrees, frays) {
    const { cells, width, height } = w;
    const core = focus < 1 ? reach * (CORE + SWAYS * (Math.sin(w.steps * 0.13) + Math.sin(w.steps * 0.047 + 1))) : Infinity;
    let far = 0, hits = -1;
    let cx = Math.max(0, Math.min(width - 1, Math.floor(x))), cy = Math.max(0, Math.min(height - 1, Math.floor(y)));
    while (far < core) {
        const tx = Math.floor(x + dx * (far + 0.5)), ty = Math.floor(y + dy * (far + 0.5));
        if (tx < 0 || tx >= width || ty < 0 || ty >= height) break;
        if (!OPEN[cells[ty * width + tx]]) hits = ty * width + tx;
        else if (tx !== cx && ty !== cy && !OPEN[cells[cy * width + tx]] && !OPEN[cells[ty * width + cx]]) hits = cy * width + tx;
        if (hits >= 0) {
            const type = cells[hits], conducts = LOSES[type] !== 0;
            const needs = Math.max(0, GONE_AT[type] - Math.max(0, w.temp[hits] - AMBIENT) * CAP[type]) / (conducts ? 1 - RUNS_OFF : 1);
            if (!(needs <= joules)) break; // always so for nano bots
            joules -= needs;
            vaporize(w, hits, hits % width, (hits / width) | 0, type);
            hits = -1;
            continue; // the same step again, the way may be free now
        }
        cx = tx;
        cy = ty;
        far += 0.5;
    }
    const thins = Math.min(far, core * SOLID); // from here on
    if (far > 0) show(w, x, y, x + dx * thins, y + dy * thins, focus, 1, hits >= 0 && thins === far ? BURSTS : BEAM, w.ticks + 1); // until the next one is there
    if (far > thins) for (let k = 0; k < THINS; k++) {
        const a = thins + (far - thins) * k / THINS, b = thins + (far - thins) * (k + 1) / THINS;
        const shines = focus * (1 - 0.75 * (b - thins) / (core - thins));
        show(w, x + dx * a, y + dy * a, x + dx * b, y + dy * b, shines, 1, hits >= 0 && k === THINS - 1 ? BURSTS : BEAM, w.ticks + 1);
    }
    if (far >= core) {
        const angle = Math.atan2(dy, dx), from = core * (SOLID + (1 - SOLID) * w.rand());
        for (let k = 1 + 2 * w.rand() | 0; k > 0; k--) bolt(w, x + dx * from, y + dy * from, angle + (w.rand() * 2 - 1) * 0.25, (reach - core) * 1.5, strength, frays);
    }
    arcs(w, x, y, dx, dy, far, focus);
    if (hits < 0) return;
    const hx = hits % width, hy = (hits / width) | 0;
    for (let k = 0; k < SPOTS; k++) {
        const nx = k === 0 ? hx : hx + (w.rand() * 3 | 0) - 1, ny = k === 0 ? hy : hy + (w.rand() * 3 | 0) - 1;
        if (nx < 0 || nx >= width || ny < 0 || ny >= height || OPEN[cells[ny * width + nx]]) continue;
        burn(w, ny * width + nx, nx, ny, strength, joules / SPOTS, degrees);
    }
    // Sparks fly back from where it lands.
    if (w.rand() < 0.5 * focus) wander(w, x + dx * (far - 1), y + dy * (far - 1), Math.atan2(-dy, -dx) + (w.rand() * 2 - 1) * 1.3, 2 + w.rand() * 3 | 0, 0.8 * focus, 1, SHOWS);
}

// Like strike, but it also heats what conducts, and nothing gets hotter than the beam.
function burn(w, i, x, y, strength, joules, degrees) {
    const type = w.cells[i];
    if (type === TYPE.NANOBOT) return arm(w, i, x, y);
    if (LOSES[type] !== 0) { zap(w, i, strength); joules *= 1 - RUNS_OFF; }
    if (w.temp[i] < degrees) w.temp[i] = Math.min(degrees, MAX_TEMP, w.temp[i] + joules / CAP[type]);
    w.markWarm(x, y);
    w.wake(x, y);
    if (w.rand() < LIGHTS) light(w, i, x, y);
    settle(w, i, x, y, true);
}

// Thin lightning that leaves the beam, swings around it and comes back.
function arcs(w, x, y, dx, dy, far, focus) {
    for (let n = Math.floor(far / ARC_EVERY + w.rand()); n > 0; n--) {
        const length = Math.min(far, ARC_LONG[0] + w.rand() * (ARC_LONG[1] - ARC_LONG[0]));
        const from = w.rand() * (far - length), out = (ARC_OUT[0] + w.rand() * (ARC_OUT[1] - ARC_OUT[0])) * (w.rand() < 0.5 ? -1 : 1);
        const pieces = Math.max(2, Math.round(length / 4));
        let px = x + dx * from, py = y + dy * from;
        for (let k = 1; k <= pieces; k++) {
            const along = from + length * k / pieces;
            const side = k === pieces ? 0 : out * Math.sin(Math.PI * k / pieces) + (w.rand() * 2 - 1) * 1.8;
            const nx = x + dx * along - dy * side, ny = y + dy * along + dx * side;
            if (!isClear(w, px, py, nx, ny)) break;
            show(w, px, py, nx, ny, (0.45 + 0.4 * w.rand()) * focus, 1, ARC, SHOWS);
            px = nx;
            py = ny;
        }
    }
}

function strike(w, i, strength, joules) {
    const type = w.cells[i], x = i % w.width, y = (i / w.width) | 0;
    if (type === TYPE.NANOBOT) return arm(w, i, x, y);
    if (LOSES[type] !== 0) return zap(w, i, strength); // or it takes none yet
    w.temp[i] = Math.min(MAX_TEMP, w.temp[i] + joules / CAP[type]);
    w.markWarm(x, y);
    w.wake(x, y);
    if (w.rand() < LIGHTS) light(w, i, x, y);
    settle(w, i, x, y, true);
}

// --- Sparks, which the brush draws ---

const SPARK = 300, SPARK_JOULES = 10;
const TOUCHES = 0.05;      // chance per reaction for each thing beside it that doesn't conduct
const JUMPS = 0.35;        // chance per reaction
const JUMP = [2, 8];       // cells

// A spark jumps about until it finds something to go into, or is used up.
export function updateSpark(w, i, x, y, c) {
    const { cells, width, height } = w;
    w.stayAwake(c);
    if (!w.reacting) return;
    if (--w.life[i] <= 0) return w.set(i, x, y, TYPE.EMPTY);
    for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
            const n = ny * width + nx, type = cells[n];
            if (OPEN[type]) continue;
            if (LOSES[type] !== 0) { if (zap(w, n, SPARK)) return w.set(i, x, y, TYPE.EMPTY); }
            else if (w.rand() < TOUCHES) strike(w, n, SPARK, SPARK_JOULES);
        }
    }
    if (w.rand() >= JUMPS) return;
    const angle = w.rand() * Math.PI * 2, far = JUMP[0] + w.rand() * (JUMP[1] - JUMP[0]);
    let toX = x, toY = y;
    for (let s = 1; s <= far; s++) {
        const nx = Math.round(x + Math.cos(angle) * s), ny = Math.round(y + Math.sin(angle) * s);
        if (nx < 0 || nx >= width || ny < 0 || ny >= height || cells[ny * width + nx] !== TYPE.EMPTY) break;
        toX = nx;
        toY = ny;
    }
    if (toX === x && toY === y) return;
    show(w, x + 0.5, y + 0.5, toX + 0.5, toY + 0.5, DIMMEST, 1, ARC, SHOWS);
    w.move(i, x, y, toY * width + toX, toX, toY);
}
