// Electricity: bolts through the air, and charge that runs through whatever conducts.
//
// A charge is a front that moves out from where it was put in. Every cell it enters
// lights up, takes some heat and passes on a little less than it got. A cell that is lit,
// or was a moment ago, takes no other charge, so a front never turns back and always runs out.

import { TYPE, OPEN, CAP, MAX_TEMP, LOSES, WIRE_HEAT } from '../elements.js';
import { MOST_LIT } from './world.js';
import { BOLT, PX, PY, POWER } from './flying.js';
import { light } from './burning.js';
import { settle } from './thermal.js';
import { arm } from './blast.js';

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
        if (hits >= 0) strike(w, hits, strength, joules);
        if (hits >= 0 || left) return;
        reach -= length;
    }
}

// Only for show, see fly in flight.js.
function show(w, x0, y0, x1, y1, shines) {
    const p = w.flying.add(x1, y1, x1 - x0, y1 - y0, BOLT, 0, 0, SHOWS), d = w.flying.data;
    if (p < 0) return;
    d[p + PX] = x0;
    d[p + PY] = y0;
    d[p + POWER] = shines;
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
