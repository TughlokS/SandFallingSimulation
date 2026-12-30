// Electricity: bolts through the air, and charge that runs through whatever conducts.
//
// A charge is a front that moves out from where it was put in. Every cell it enters
// lights up, takes some heat and passes on a little less than it got. A cell that is lit,
// or was a moment ago, takes no other charge, so a front never turns back and always runs out.

import { TYPE, OPEN, CAP, AMBIENT, MAX_TEMP, GONE_AT, LOSES, WIRE_HEAT } from '../elements.js';
import { MOST_LIT } from './world.js';
import { BOLT, ARC, BEAM, BURSTS, PX, PY, POWER } from './flying.js';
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
    if (LOSES[w.cells[i]] === 0 || w.charge[i] !== 0 || w.litCount === MOST_LIT) return false;
    enter(w, i, i % w.width, (i / w.width) | 0, strength);
    return true;
}

function enter(w, i, x, y, strength) {
    const type = w.cells[i], front = w.front, at = front.count++;
    front.cells[at] = i;
    front.strength[at] = strength;
    w.charge[i] = LIT + RESTS;
    w.lit[w.litCount++] = i;
    w.temp[i] = Math.min(MAX_TEMP, w.temp[i] + WIRE_HEAT[type] * strength / FULL / CAP[type]);
    w.markWarm(x, y);
}

export const isLit = (w, i) => w.charge[i] > RESTS;

// One tick for all the charge there is.
export function runCharge(w) {
    if (w.litCount === 0) return;
    const { cells, charge, lit, width, height } = w;
    for (let ring = 0; ring < RINGS && w.front.count > 0; ring++) {
        const front = w.front;
        w.front = w.nextFront;
        w.nextFront = front;
        w.front.count = 0;
        for (let k = 0; k < front.count; k++) {
            const i = front.cells[k], strength = front.strength[k], x = i % width, y = (i / width) | 0;
            for (let ny = y > 0 ? y - 1 : y; ny <= y + 1 && ny < height; ny++) {
                for (let nx = x > 0 ? x - 1 : x; nx <= x + 1 && nx < width; nx++) {
                    const n = ny * width + nx, loss = LOSES[cells[n]];
                    if (charge[n] === 0 && loss !== 0 && strength > loss && w.litCount < MOST_LIT) enter(w, n, nx, ny, strength - loss);
                }
            }
        }
    }
    let kept = 0;
    for (let k = 0; k < w.litCount; k++) if (--charge[lit[k]] > 0) lit[kept++] = lit[k];
    w.litCount = kept;
}

// --- Bolts ---

const SHOWS = 3;           // ticks a bolt can be seen
const LOOKS = 6;           // times it looks ahead for something that conducts, before each of its pieces
const LOOKS_WIDE = 0.6, BENDS = 0.75; // radians to each side
const PIECE = [2, 7];      // cells
const SEES = [6, 26];      // cells ahead, more for a bolt that reaches further
const DIMMEST = 0.35;
const FORKS = 0.12;        // chance per piece for a side branch

// A bolt gets where it goes at once. It is made of short pieces that point roughly the
// same way, until it sees something that conducts and goes for that. It ends at the first
// thing that isn't open.
export function bolt(w, x, y, angle, reach, strength, joules) {
    const { cells, width, height } = w, sees = Math.min(SEES[1], SEES[0] + reach * 0.15);
    const shines = DIMMEST + (1 - DIMMEST) * strength / FULL;
    const inside = (cx, cy) => cx >= 0 && cx < width && cy >= 0 && cy < height;
    let cx = Math.floor(x), cy = Math.floor(y), goal = false, goalX = 0, goalY = 0;
    while (reach > 0) {
        for (let k = 0; k < LOOKS && !goal; k++) {
            const a = angle + (w.rand() * 2 - 1) * LOOKS_WIDE, far = 3 + w.rand() * sees;
            goalX = Math.floor(x + Math.cos(a) * far);
            goalY = Math.floor(y + Math.sin(a) * far);
            goal = inside(goalX, goalY) && LOSES[cells[goalY * width + goalX]] !== 0;
        }
        const aim = (goal ? Math.atan2(goalY + 0.5 - y, goalX + 0.5 - x) : angle) + (w.rand() * 2 - 1) * BENDS;
        const length = PIECE[0] + w.rand() * (PIECE[1] - PIECE[0]), steps = Math.ceil(length);
        const dx = Math.cos(aim) * length / steps, dy = Math.sin(aim) * length / steps;
        const fromX = x, fromY = y;
        let hits = -1, left = false;
        for (let s = 0; s < steps && hits < 0 && !left; s++) {
            x += dx;
            y += dy;
            const tx = Math.floor(x), ty = Math.floor(y);
            if (!inside(tx, ty)) left = true;
            else if (!OPEN[cells[ty * width + tx]]) hits = ty * width + tx;
            // Not between two corners either.
            else if (tx !== cx && ty !== cy && inside(cx, cy) && !OPEN[cells[cy * width + tx]] && !OPEN[cells[ty * width + cx]]) hits = cy * width + tx;
            else { cx = tx; cy = ty; }
        }
        show(w, fromX, fromY, x, y, shines);
        if (w.rand() < FORKS) wander(w, fromX, fromY, aim + (w.rand() < 0.5 ? -1 : 1) * (0.4 + w.rand() * 0.6), 2 + w.rand() * 4 | 0, shines * 0.55);
        if (hits >= 0) strike(w, hits, strength, joules);
        if (hits >= 0 || left) return;
        reach -= length;
    }
}

// Only for show, see fly in flight.js.
function show(w, x0, y0, x1, y1, shines, look = ARC, ticks = SHOWS) {
    const p = w.flying.add(x1, y1, x1 - x0, y1 - y0, BOLT, look, 0, ticks), d = w.flying.data;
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
function wander(w, x, y, angle, pieces, shines) {
    for (; pieces > 0; pieces--) {
        const a = angle + (w.rand() * 2 - 1) * BENDS, length = 2 + w.rand() * 4;
        const toX = x + Math.cos(a) * length, toY = y + Math.sin(a) * length;
        if (!isClear(w, x, y, toX, toY)) return;
        show(w, x, y, toX, toY, shines);
        x = toX;
        y = toY;
        shines *= 0.8;
    }
}

// --- The beam that bolts join into at high force ---

const SPOTS = 3;           // cells a tick it heats
const RUNS_OFF = 0.5;      // share of its heat that a conductor carries away
const ARC_EVERY = 45;      // cells of beam for each arc around it that starts in a tick
const ARC_LONG = [12, 50], ARC_OUT = [3, 9]; // cells

// A straight line to the first thing in the way. It turns what it can to vapor and goes on
// behind it, until its heat is used up. focus says how much of a beam it is yet.
export function beam(w, x, y, dx, dy, reach, strength, focus, joules, degrees) {
    const { cells, width, height } = w;
    let far = 0, hits = -1;
    let cx = Math.max(0, Math.min(width - 1, Math.floor(x))), cy = Math.max(0, Math.min(height - 1, Math.floor(y)));
    while (far < reach) {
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
    if (far > 0) show(w, x, y, x + dx * far, y + dy * far, focus, hits >= 0 ? BURSTS : BEAM, w.ticks + 1); // until the next one is there
    arcs(w, x, y, dx, dy, far, focus);
    if (hits < 0) return;
    const hx = hits % width, hy = (hits / width) | 0;
    for (let k = 0; k < SPOTS; k++) {
        const nx = k === 0 ? hx : hx + (w.rand() * 3 | 0) - 1, ny = k === 0 ? hy : hy + (w.rand() * 3 | 0) - 1;
        if (nx < 0 || nx >= width || ny < 0 || ny >= height || OPEN[cells[ny * width + nx]]) continue;
        burn(w, ny * width + nx, nx, ny, strength, joules / SPOTS, degrees);
    }
    // Sparks fly back from where it lands.
    if (w.rand() < 0.5 * focus) wander(w, x + dx * (far - 1), y + dy * (far - 1), Math.atan2(-dy, -dx) + (w.rand() * 2 - 1) * 1.3, 2 + w.rand() * 3 | 0, 0.8 * focus);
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
            show(w, px, py, nx, ny, (0.45 + 0.4 * w.rand()) * focus);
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
    w.nextAwake[c] = 1;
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
    show(w, x + 0.5, y + 0.5, toX + 0.5, toY + 0.5, DIMMEST);
    w.move(i, x, y, toY * width + toX, toX, toY);
}
