// Electricity: bolts through the air, and charge that runs through whatever conducts.
//
// A charge is a front that moves out from where it was put in. Every cell it enters
// lights up, takes some heat and passes on a little less than it got. A cell that is lit,
// or was a moment ago, takes no other charge, so a front never turns back and always runs out.

import { TYPE, STATE, STATE_OF, OPEN, CAP, AMBIENT, MAX_TEMP, GONE_AT, LOSES, WIRE_HEAT } from '../elements.js';
import { MOST_LIT, LIT_COUNT, TURN, CHUNK, CHUNK_BITS } from './world.js';
import { BOLT, ARC, BEAM, BURSTS, GROWS, FADES, PX, PY, POWER, PATH } from './flying.js';
import { light } from './burning.js';
import { settle } from './thermal.js';
import { arm, embers, crater, splinter, isWood } from './blast.js';
import { vaporize } from './impact.js';
import { tube } from './glass.js';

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
const ZIGZAGS = 0.75;      // radians to each side
const DRIFTS = 0.3, COMES_BACK = 0.85; // how it wanders off its line over many pieces
const PIECE = [2, 7];      // cells
const EASY = 0.6, HARDER = 1.15; // what a cell costs it on the way to something that conducts, and without
const USUAL = 0.5, SHORTEST = 0.2, LONGEST = 2.2; // how far bolts get, as shares of the reach
const DIMMEST = 0.35, TIP = 0.25; // how bright: the weakest bolt, and the end of any bolt
const FORKS = 2.5;         // forks on the way of one bolt
const SHARE = [0.2, 0.45]; // of its energy that goes into a fork
const THREADS = 0.08;      // chance per piece for a thin thread that leads nowhere
const CRAWLS = 40;         // cells along a surface, at most

// --- What a bolt bends toward ---

const NOTICES = 120;       // cells from which it sees a perfect conductor, and poor ones only from closer
const AROUND = 1.9;        // radians to each side in which it looks, when it bends the most
const LOOKS_EVERY = 40;    // cells on its way
const MINDS = 0.7;         // chance that it cares about what it sees, or all would go the same way
const TURNS = 0.06;        // radians per cell, toward the best conductor
const CLOSE = 20;          // cells from which it goes straight for it
const PROBES = 4, SCANS = 6; // single cells it tries in a chunk, and chunks it searches for thin wires
const PULLS = LOSES.map(loss => loss === 0 ? 0 : 1 / (1 + loss / 20)); // the better it conducts, the closer to 1
const CONDUCTS = LOSES.reduce((all, loss, type) => loss !== 0 ? all | 1 << type : all, 0); // kinds, see World.kinds
const goal = { x: 0, y: 0, pull: 0 };

// Looks for the conductor that pulls the most, and puts it in goal. Good and close ones pull
// more, and luck decides too, so that not all bolts go the same way. World.kinds says which
// chunks are worth a look.
function lookAround(w, x, y, angle, bend) {
    const { cells, kinds, width, height, chunksX, chunksY } = w, ux = Math.cos(angle), uy = Math.sin(angle), edge = Math.cos(AROUND * bend);
    const left = Math.max(0, Math.floor(x - NOTICES) >> CHUNK_BITS), right = Math.min(chunksX - 1, Math.floor(x + NOTICES) >> CHUNK_BITS);
    const top = Math.max(0, Math.floor(y - NOTICES) >> CHUNK_BITS), bottom = Math.min(chunksY - 1, Math.floor(y + NOTICES) >> CHUNK_BITS);
    let best = 0, scans = SCANS;
    for (let cy = top; cy <= bottom; cy++) for (let cx = left; cx <= right; cx++) {
        if ((kinds[cy * chunksX + cx] & CONDUCTS) === 0) continue;
        const x0 = cx << CHUNK_BITS, y0 = cy << CHUNK_BITS, wide = Math.min(CHUNK, width - x0), high = Math.min(CHUNK, height - y0);
        let at = -1;
        for (let k = 0; k < PROBES && at < 0; k++) {
            const i = (y0 + (w.rand() * high | 0)) * width + x0 + (w.rand() * wide | 0);
            if (LOSES[cells[i]] !== 0) at = i;
        }
        if (at < 0 && scans > 0) {
            scans--;
            const row = (y0 + (w.rand() * high | 0)) * width + x0, column = y0 * width + x0 + (w.rand() * wide | 0);
            for (let k = 0; k < wide && at < 0; k++) if (LOSES[cells[row + k]] !== 0) at = row + k;
            for (let k = 0; k < high && at < 0; k++) if (LOSES[cells[column + k * width]] !== 0) at = column + k * width;
        }
        if (at < 0) continue;
        const toX = at % width + 0.5, toY = ((at / width) | 0) + 0.5, dx = toX - x, dy = toY - y, far = Math.hypot(dx, dy) || 1;
        const ahead = (dx * ux + dy * uy) / far; // 1 straight ahead, -1 behind it
        const pull = PULLS[cells[at]], sees = NOTICES * Math.sqrt(pull);
        if (far > sees || ahead < edge) continue;
        const much = pull * (1.1 - far / sees) * (1.5 + ahead) * (0.5 + w.rand());
        if (much <= best || !reaches(w, x, y, dx, dy, far)) continue;
        best = much;
        goal.x = toX;
        goal.y = toY;
        goal.pull = pull;
    }
    return best > 0;
}

// Is a conductor the first thing in the way?
function reaches(w, x, y, dx, dy, far) {
    const { cells, width, height } = w, steps = Math.ceil(far);
    for (let s = 1; s <= steps; s++) {
        const cx = Math.floor(x + dx * s / steps), cy = Math.floor(y + dy * s / steps);
        if (cx < 0 || cx >= width || cy < 0 || cy >= height) return false;
        const type = cells[cy * width + cx];
        if (!OPEN[type]) return LOSES[type] !== 0;
    }
    return true;
}

// --- Their way ---

// What happens where a bolt ends: only what it heats and charges, a blast as well if there wasn't
// one just now, or all that a strike from the brush does.
const QUIETLY = 0, BLASTS = 1, FALLS = 2;
let endX = 0, endY = 0; // where the last bolt ended
let broke;              // and where it went into wood before that

// A bolt from the jet. Each one has another amount of energy: most have little, a few a lot.
// bend says how much it turns toward what conducts, and calm how straight it is, from 0 to 1.
export function bolt(w, x, y, angle, reach, strength, joules, bend, calm = 0) {
    const energy = reach * Math.max(SHORTEST, Math.min(LONGEST, -Math.log(1 - w.rand()) * USUAL + SHORTEST));
    branch(w, x, y, angle, energy, energy, 0, strength, joules, DIMMEST + (1 - DIMMEST) * strength / FULL, bend, calm, BLASTS);
}

// It gets where it goes at once, only the picture of it takes some ticks. It is made of
// short pieces that point roughly the same way. Once it sees something that conducts, each of
// them turns a little more toward that. It ends at the first thing that isn't open, or when its energy is used up.
// left is the energy it still has, of all there was when it started, and gone the cells it
// has behind it. One that falls from the brush doesn't end in the air or leave at the sides. Returns false if that
// one must not strike yet.
function branch(w, x, y, angle, all, left, gone, strength, joules, shines, bend, calm, lands = QUIETLY) {
    const falls = lands === FALLS;
    const { cells, width, height } = w;
    const inside = (cx, cy) => cx >= 0 && cx < width && cy >= 0 && cy < height;
    const full = left;
    let cx = Math.floor(x), cy = Math.floor(y), drift = 0, bright = shines, aim = angle;
    let pull = 0, goalX = 0, goalY = 0, looksIn = 0, bores = lands === QUIETLY ? 0 : Math.round(BORES * strength / FULL), boring = false, isIn = false; // pull is 0 while it has no goal
    while (left > 0) {
        if (bend > 0 && pull === 0 && looksIn <= 0) {
            looksIn = LOOKS_EVERY * (0.7 + 0.6 * w.rand());
            if (w.rand() < MINDS && lookAround(w, x, y, angle, bend)) ({ x: goalX, y: goalY, pull } = goal);
        }
        drift = drift * COMES_BACK + (w.rand() * 2 - 1) * DRIFTS * (1 - calm);
        const length = (PIECE[0] + w.rand() * (PIECE[1] - PIECE[0])) * (1 + 0.8 * calm), steps = Math.ceil(length);
        aim = angle + drift;
        if (pull > 0) {
            const toX = goalX - x, toY = goalY - y, way = Math.atan2(toY, toX);
            const turn = Math.atan2(Math.sin(way - angle), Math.cos(way - angle)), most = TURNS * bend * (0.2 + 0.8 * pull) * length;
            if (toX * toX + toY * toY < CLOSE * CLOSE) aim = way;
            else angle += Math.max(-most, Math.min(most, turn));
        }
        aim = boring ? angle : aim + (w.rand() * 2 - 1) * ZIGZAGS * (1 - 0.6 * calm); // straight on through wood
        const dx = Math.cos(aim) * length / steps, dy = Math.sin(aim) * length / steps;
        const fromX = x, fromY = y;
        let hits = -1, off = false;
        for (let s = 0; s < steps; s++) {
            x += dx;
            y += dy;
            if (falls) { x = Math.max(0.5, Math.min(width - 0.5, x)); y = Math.max(0.5, y); }
            const tx = Math.floor(x), ty = Math.floor(y);
            if (!inside(tx, ty)) { off = true; break; }
            let at = ty * width + tx;
            // Not between two corners either.
            if (OPEN[cells[at]] && tx !== cx && ty !== cy && inside(cx, cy) && !OPEN[cells[cy * width + tx]] && !OPEN[cells[ty * width + cx]]) at = cy * width + tx;
            boring = false;
            if (!OPEN[cells[at]]) {
                const bored = bores > 0 && isWood(cells[at]) && (isIn ||= breaksIn(w, tx, ty, Math.cos(aim), Math.sin(aim), sizeOf(strength), falls));
                if (!bored) { hits = at; break; }
                bores--;
                boring = true;
                splinter(w, tx, (at / width) | 0);
            }
            cx = tx;
            cy = ty;
        }
        const has = left / full;
        bright = shines * (TIP + (1 - TIP) * Math.sqrt(has));
        show(w, fromX, fromY, x, y, bright, gone / all);
        if (hits >= 0) {
            const metal = LOSES[cells[hits]] !== 0;
            const ux = Math.cos(aim), uy = Math.sin(aim), lasts = falls ? FULL : strength * (0.4 + 0.6 * has);
            if (falls) { if (!isIn && isTooSoon(w, x, y)) return false; hits = land(w, hits, cx, cy, 0, 1, 1); }
            else if (lands === BLASTS && mayBlast(w, x, y)) hits = land(w, hits, cx, cy, ux, uy, sizeOf(lasts), !isMetal(cells[hits]));
            if (hits >= 0) strike(w, hits, lasts, joules, falls ? 1 : LIGHTS);
            if (!metal && inside(cx, cy)) crawl(w, cx, cy, aim, Math.min(CRAWLS, left * 0.5), strength * has, bright, gone / all);
            break;
        }
        if (off) break;
        left -= length * (pull > 0 ? EASY : HARDER);
        gone += length;
        looksIn -= length;
        if (w.rand() < THREADS) wander(w, x, y, aside(w, aim), 1 + w.rand() * 4 | 0, bright * 0.55, gone / all);
        if (left > PIECE[1] && w.rand() < FORKS * (1 - 0.3 * calm) * length / all) {
            const share = SHARE[0] + w.rand() * (SHARE[1] - SHARE[0]);
            branch(w, x, y, aside(w, aim), all, (falls ? all : left) * share, gone, strength * share, joules * share, bright * 0.75, bend, calm, falls ? QUIETLY : lands);
            if (!falls) left *= 1 - share;
        }
    }
    if (left <= 0) for (let k = 2 + w.rand() * 3 | 0; k > 0; k--) wander(w, x, y, aim + (w.rand() * 2 - 1) * 0.9, 1 + w.rand() * 3 | 0, bright, gone / all);
    endX = x;
    endY = y;
    return true;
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
// brightness in streaks.js. along is
// how many cells of its line are behind it, for a beam in pieces.
function show(w, x0, y0, x1, y1, shines, when, look = ARC, ticks = GROWS + FADES, along = 0) {
    const p = w.flying.add(x1, y1, x1 - x0, y1 - y0, BOLT, look, Math.min(1, when), ticks), d = w.flying.data;
    if (p < 0) return;
    d[p + PX] = x0;
    d[p + PY] = y0;
    d[p + POWER] = shines;
    d[p + PATH] = along;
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
        const a = angle + (w.rand() * 2 - 1) * ZIGZAGS, length = 2 + w.rand() * 4;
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
const SOLID = 0.55;        // share of that line before it gets thinner
const GRINDS = 0.3;        // chance per tick for a few glowing bits where it lands
const SPOTS = 3;           // cells a tick it heats
const RUNS_OFF = 0.5;      // share of its heat that a conductor carries away
// The picture of it, while bolts join: strands that swing around the line, less and less.
const STRANDS = 2;         // thin ones, besides the thick one
const SWINGS = 24, SWING_LONG = 70; // cells to each side before they join, and from one side to the other
const JAGS = 0.3;          // share of that which is small and jagged
const STRAND_PIECE = 9, MOST_PIECES = 110; // cells, and more where the way is so long that it takes too many
const TURNS_INTO = 10;     // steps in which a strand goes over into its next shape
const ENDS_IN = 45;        // cells in which it gets to the line, at both ends
const ARC_EVERY = 90;      // cells of beam for each arc around it that starts in a tick
const ARC_LONG = [12, 50], ARC_OUT = [3, 9]; // cells
const SHOOT_EVERY = 360, MOST_SHOOT = 3; // cells of beam for each branch that leaves it for good in a tick, and how many at most
const SHOOT_OUT = [0.25, 0.8], SHOOT_LONG = [25, 110]; // radians, and cells

// A straight line to the first thing in the way. It turns what it can to vapor and goes on
// behind it, until its heat is used up. focus says how much of a beam it is yet, and
// straight the same for its picture.
export function beam(w, x, y, dx, dy, reach, strength, focus, straight, joules, degrees, frays) {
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
    const lands = hits >= 0;
    if (straight === 1) { if (far > 0) show(w, x, y, x + dx * far, y + dy * far, 1, 1, lands ? BURSTS : BEAM, w.ticks + 1); } // until the next one is there
    else {
        strand(w, x, y, dx, dy, far, core, focus, straight, 0, BEAM, lands);
        for (let k = 1; k <= STRANDS; k++) strand(w, x, y, dx, dy, far, core, focus, straight, k, ARC, lands);
    }
    if (far >= core) {
        const angle = Math.atan2(dy, dx), from = core * (SOLID + (1 - SOLID) * w.rand());
        for (let k = 1 + 2 * w.rand() | 0; k > 0; k--) bolt(w, x + dx * from, y + dy * from, angle + (w.rand() * 2 - 1) * 0.25, (reach - core) * 1.5, strength, frays, 0, focus);
    }
    arcs(w, x, y, dx, dy, far, focus);
    shootOff(w, x, y, dx, dy, far, focus);
    if (hits < 0) return;
    if (mayBlast(w, x + dx * far, y + dy * far)) hits = land(w, hits, cx, cy, dx, dy, LEAST + (1 - LEAST) * focus, !isMetal(w.cells[hits]));
    else if (w.rand() < GRINDS * focus) embers(w, cx, cy, dx, dy, 0.3);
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

// From 0 to 1, always the same for the same numbers.
function noise(a, b) {
    let n = Math.imul(a, 374761393) + Math.imul(b, 668265263) | 0;
    n = Math.imul(n ^ n >>> 13, 1274126177);
    return ((n ^ n >>> 16) >>> 0) / 2 ** 32;
}

// One of the lines that bolts join into. It swings around the straight one and is jagged, and
// both fade as straight gets to 1. Its shape changes all the
// time, but never at once, or the light would flicker.
function strand(w, x, y, dx, dy, far, core, focus, straight, which, look, lands) {
    const swings = SWINGS * (1 - straight) * (which === 0 ? 0.6 : 1);
    const time = w.steps / TURNS_INTO + which / (STRANDS + 1), shape = Math.floor(time), next = time - shape;
    const long = Math.max(STRAND_PIECE, far / MOST_PIECES), pieces = Math.max(1, Math.ceil(far / long)), shines = look === BEAM ? focus : 0.8 * Math.sqrt(focus) * (1 - straight ** 3); // the thin ones become part of it
    const sideOf = (n, k, salt) => noise((n * (STRANDS + 1) + which) * 8 + salt, k) * 2 - 1;
    const wide = (k, salt) => sideOf(shape, k, salt) * (1 - next) + sideOf(shape + 1, k, salt) * next;
    let px = x, py = y, before = 0;
    for (let k = 1; k <= pieces; k++) {
        const along = Math.min(far, long * k), at = along / SWING_LONG, n = Math.floor(at), t = at - n, soft = t * t * (3 - 2 * t);
        const swing = wide(n, 1) * (1 - soft) + wide(n + 1, 1) * soft;
        const ends = Math.min(1, along / ENDS_IN, lands ? (far - along) / ENDS_IN : 1);
        let side = swings * ends * (swing * (1 - JAGS) + wide(k, 2) * JAGS);
        let nx = x + dx * along - dy * side, ny = y + dy * along + dx * side;
        const thins = Math.max(0, along - core * SOLID) / (core * (1 - SOLID)), bright = shines * (1 - 0.75 * thins);
        // Where there is no room for it, it goes back to the line itself, which is free, and along that.
        if (!isClear(w, px, py, nx, ny)) {
            const backX = x + dx * before, backY = y + dy * before;
            if (Math.hypot(backX - px, backY - py) > 0.5 && isClear(w, px, py, backX, backY)) show(w, px, py, backX, backY, bright, 1, look, w.ticks + 1, before);
            px = backX; py = backY;
            nx = x + dx * along; ny = y + dy * along;
        }
        const last = k === pieces && lands && look === BEAM;
        show(w, px, py, nx, ny, bright, 1, last ? BURSTS : look, w.ticks + 1, before);
        px = nx;
        py = ny;
        before = along;
    }
}

// Branches that leave the beam to the sides and don't come back. Only for show.
function shootOff(w, x, y, dx, dy, far, focus) {
    const angle = Math.atan2(dy, dx);
    for (let n = Math.floor(Math.min(MOST_SHOOT, far / SHOOT_EVERY) + w.rand()); n > 0; n--) {
        const from = far * w.rand(), turn = SHOOT_OUT[0] + w.rand() * (SHOOT_OUT[1] - SHOOT_OUT[0]);
        const length = (SHOOT_LONG[0] + w.rand() ** 2 * (SHOOT_LONG[1] - SHOOT_LONG[0])) * focus;
        branch(w, x + dx * from, y + dy * from, angle + (w.rand() < 0.5 ? -turn : turn), length, length, 0, 0, 0, 0.75 * focus, 0, 0.5);
    }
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

// A bolt without strength is only for show.
function strike(w, i, strength, joules, lights = LIGHTS) {
    if (strength === 0) return;
    const type = w.cells[i], x = i % w.width, y = (i / w.width) | 0;
    if (type === TYPE.NANOBOT) return arm(w, i, x, y);
    if (LOSES[type] !== 0) return zap(w, i, strength); // or it takes none yet
    w.temp[i] = Math.min(MAX_TEMP, w.temp[i] + joules / CAP[type]);
    w.markWarm(x, y);
    w.wake(x, y);
    if (w.rand() < lights) light(w, i, x, y);
    settle(w, i, x, y, true);
}

// --- Strikes, which come down from the brush ---

const WIDER = 10;          // cells more for each further bolt
const MOST_STRIKES = 6;
const WAITS = [48, 84];    // ticks from one strike to the next in the same part of the brush: at most 2.5 a second, see RESTS
const FOLLOWS = [5, 13];   // ticks from one part to the next, in the order they start in
const STRIKE_JOULES = 600;
const WINDS = 1.3;         // about how much longer its way is than a straight line
const FAR = 8;             // and at most, before it gives up
const ABOVE = 25;          // cells above a material that the brush is inside of
const CRATER_DEEP = 4;     // cells
const BORES = 7;           // cells of wood it gets through
const FLASH = 0.75, FLASH_TICKS = 5; // how bright it is where it lands

export const strikesOf = size => Math.min(MOST_STRIKES, 1 + Math.floor(size / WIDER));

// However fast somebody taps, and even if all bolts bend to one pole, no place may flash more
// than three times in any second, see RESTS. World.struck has the strikes of the last second:
// step, end, start, and where it broke into wood.
const SECOND = 120, MOST_FLASHES = 3;
const NEAR_END = 12, NEAR_START = 5; // cells
const AGAIN = [10, 20];    // ticks until a part that wasn't allowed to strike tries once more
const isRecent = (w, since) => (w.steps - since) * w.ticks < SECOND;
const forget = w => { if (w.struck.length > 0 && !isRecent(w, w.struck[0][0])) w.struck = w.struck.filter(([since]) => isRecent(w, since)); };
const isNear = (ax, ay, x, y, cells) => (ax - x) ** 2 + (ay - y) ** 2 < cells * cells;
const hasFlashed = (w, near) => { let n = 0; for (const one of w.struck) if (near(one)) n++; return n >= MOST_FLASHES; };
const isTooSoon = (w, x, y) => hasFlashed(w, ([, ex, ey, , , wood]) => isNear(ex, ey, x, y, NEAR_END) || (wood !== undefined && isNear(wood[0], wood[1], x, y, NEAR_END)));

// Is part k of the brush inside of the world, from left to right?
function isPartIn(w, x, size, many, k) {
    const middle = x + 0.5 - size / 2 + (k + 0.5) * size / many;
    return middle > 0 && middle < w.width;
}
// Somewhere in part k of the brush, or null above and below the world.
function placeIn(w, x, y, size, many, k) {
    const side = (k + 0.15 + 0.7 * w.rand()) * size / many - size / 2, high = Math.sqrt(Math.max(0, size * size / 4 - side * side));
    const from = y + 0.5 + (w.rand() - 0.5) * high;
    return y + high < 0 || y - high >= w.height ? null : { x: x + 0.5 + side, y: from };
}

// Where a tap with the brush strikes from, and a strike from one such place. See sparks.js.
export function partsOf(w, x, y, size) {
    const many = strikesOf(size);
    return Array.from({ length: many }, (_, k) => isPartIn(w, x, size, many, k) && placeIn(w, x, y, size, many, k)).filter(Boolean);
}
export function strikeAt(w, x, y) {
    forget(w);
    return strikeFrom(w, x, y, NEAR_START);
}

// For some ticks of a brush that is held: every part of it has a bolt of its own, and its own
// time. waits has the ticks that are left for each part, and is empty at first, which makes
// one of them strike at once. done says which parts have struck, and with once those are
// through: that is how a tap ends. Like paint, nothing comes from parts outside of the world.
export function strikeDown(w, x, y, size, waits, ticks, done = [], once = false) {
    const many = strikesOf(size), isIn = k => isPartIn(w, x, size, many, k);
    if (waits.length === 0) {
        const order = Array.from({ length: many }, (_, k) => k).sort(() => w.rand() - 0.5).sort((a, b) => isIn(b) - isIn(a));
        let at = 0;
        for (const k of order) { waits[k] = at; at += FOLLOWS[0] + w.rand() * (FOLLOWS[1] - FOLLOWS[0]); }
    }
    waits.length = Math.min(waits.length, many); // the brush may get smaller or larger meanwhile
    forget(w);
    for (let k = 0; k < many; k++) {
        waits[k] = (waits[k] ?? FOLLOWS[1]) - ticks;
        if (waits[k] > 0 || !isIn(k) || (once && done[k])) continue;
        const from = placeIn(w, x, y, size, many, k);
        if (!from) continue;
        const struck = strikeFrom(w, from.x, from.y, many === 1 ? size + 1 : NEAR_START), [least, most] = struck ? WAITS : AGAIN;
        waits[k] = least + w.rand() * (most - least);
        if (struck) done[k] = true;
    }
}

// Returns false if it has to wait.
function strikeFrom(w, x, y, apart) {
    const { cells, width, height } = w, n = w.flying.n;
    x = Math.max(0.5, Math.min(width - 0.5, x));
    y = Math.max(0.5, Math.min(height - 0.5, y));
    if (hasFlashed(w, ([, , , sx, sy]) => isNear(sx, sy, x, y, apart))) return false;
    broke = undefined;
    const startY = y, isOpen = cy => cy >= 0 && cy < height && OPEN[cells[cy * width + Math.floor(x)]] === 1;
    let top = Math.floor(y);
    if (!isOpen(top)) {
        // The brush is inside of something, so the bolt comes down on that from above.
        while (top >= 0 && !isOpen(top)) top--;
        if (top < 0) {
            const i = Math.floor(y) * width + Math.floor(x);
            if (isTooSoon(w, x, y)) return false;
            burst(w, x, y);
            const on = land(w, i, Math.floor(x), Math.floor(y), 0, 1, 1);
            if (on >= 0) strike(w, on, FULL, STRIKE_JOULES, 1);
            w.struck.push([w.steps, x, y, x, startY]);
            return true;
        }
        for (let k = ABOVE; k > 0 && isOpen(top - 1); k--) top--;
        y = top + 0.5;
    }
    let down = 1;
    while (isOpen(top + down)) down++;
    for (let k = 2; k > 0; k--) wander(w, x, y, w.rand() * Math.PI * 2, 2, 0.7, 0);
    if (!branch(w, x, y, Math.PI / 2, Math.max(PIECE[1], down * WINDS), down * FAR + 2 * NOTICES, 0, FULL, STRIKE_JOULES, 1, 1, 0, FALLS)) {
        w.flying.n = n; // nobody has seen it yet
        return false;
    }
    w.struck.push([w.steps, endX, endY, x, startY, broke]);
    return true;
}

// Where there is no air at all.
function burst(w, x, y) {
    for (let k = 0; k < 6; k++) {
        const angle = (k + w.rand()) * Math.PI / 3, far = 2 + 3 * w.rand();
        show(w, x, y, x + Math.cos(angle) * far, y + Math.sin(angle) * far, 1, 0);
    }
}

// --- Blasts where lightning lands ---

const TUBES_FROM = 0.45;   // size of the smallest blast that leaves a tube
const LEAST = 0.25;        // size of the blast of the weakest bolt
const sizeOf = strength => LEAST + (1 - LEAST) * strength / FULL;

// The jet's charge already makes a whole piece of metal flash as often as is safe, so its blasts
// there have no flash of their own.
const isMetal = type => type === TYPE.STEEL || type === TYPE.MOLTEN_METAL;

// Keeps the jet to the same limit as the brush. Most of its bolts land without a blast.
function mayBlast(w, x, y) {
    forget(w);
    if (isTooSoon(w, x, y)) return false;
    w.struck.push([w.steps, x, y, NaN, NaN]);
    return true;
}

// A flash with glowing bits. It is over before the next strike may come.
function blast(w, x, y, ux, uy, scale) {
    show(w, x + 0.5 - ux, y + 0.5 - uy, x + 0.5, y + 0.5, FLASH * scale, 1, BURSTS, FLASH_TICKS);
    embers(w, x, y, ux, uy, scale);
}

// Where it goes into wood. Returns false if it has to wait.
function breaksIn(w, x, y, ux, uy, scale, falls) {
    if (isTooSoon(w, x, y)) return false;
    broke = [x, y];
    if (!falls) w.struck.push([w.steps, x, y, NaN, NaN]); // the brush adds its strike itself
    blast(w, x, y, ux, uy, scale);
    splinter(w, x, y, scale > 0.5 ? 2 : 1);
    return true;
}

// i is what it hits, and x, y the open cell it comes from. Returns the cell that is there after
// that, or -1.
function land(w, i, x, y, ux, uy, scale, flashes = true) {
    flashes ? blast(w, x, y, ux, uy, scale) : embers(w, x, y, ux, uy, scale);
    const { cells, width, height } = w, state = STATE_OF[cells[i]];
    if ((state === STATE.POWDER || state === STATE.LIQUID) && cells[i] !== TYPE.NANOBOT) {
        const hx = i % width, hy = (i / width) | 0;
        crater(w, hx, hy, ux, uy, scale);
        for (let deep = 1; OPEN[cells[i]]; deep++) { // the bottom of it
            const nx = Math.round(hx + ux * deep), ny = Math.round(hy + uy * deep);
            if (deep > CRATER_DEEP || nx < 0 || nx >= width || ny < 0 || ny >= height) return -1;
            i = ny * width + nx;
        }
    }
    if (cells[i] === TYPE.SAND && scale > TUBES_FROM) tube(w, i, ux, uy);
    return i;
}

// --- Sparks, which the fill draws ---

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
