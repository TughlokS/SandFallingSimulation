// Moving everything that is in the air. A particle checks every cell on its way,
// so even the fastest one can't skip through a thin wall.

import { TYPE, STATE, STATE_OF, BY_ID, OPEN, DENSITY, MAX_FALL } from '../elements.js';
import { X, Y, VX, VY, PX, PY, KIND, SHADE, LIFE, FUSE, PATH, TEMP, SLOT, DUST, BOLT, SPENT } from './flying.js';
import { UNIT } from './motion.js';
import { shine } from './light.js';
import { hit, passThrough, bounce, THROUGH, BOUNCED } from './impact.js';

const PULL = 1 / UNIT;   // gravity, in cells per tick squared
const DUST_DRAG = 0.04, DUST_PULL = 0.6 * PULL;
export const DRIFTS = 0.7; // slower gas, fire and nano bots go back to moving by themselves

// Speed lost to the air, as a share per tick. A full-force jet keeps going.
export const dragAt = (shot, speed) => shot.drag * Math.max(0, 1 - speed / shot.top);
export const pullOn = shot => PULL * (shot.lift ?? 1);

// One tick for everything in the air.
export function fly(w) {
    const f = w.flying;
    w.clash.tick();
    f.lights = 0;
    f.makeRoom(w.jets.length);
    if (f.n === 0) return;
    f.version++;
    for (let p = (f.n - 1) * SLOT; p >= 0; p -= SLOT) {
        const kind = f.data[p + KIND];
        if (kind >= SPENT) f.remove(p); // was drawn, now gone
        else if (kind === BOLT) { if (--f.data[p + FUSE] <= 0) f.remove(p); } // stands still
        else if (kind === TYPE.LIGHT) { f.lights++; shine(w, p); }
        else fly1(w, p, 1);
    }
}

// Move one particle for part of a tick.
export function fly1(w, p, share) {
    const d = w.flying.data, { cells, width, height } = w;
    const dust = d[p + KIND] >= DUST;
    const type = d[p + KIND] & 31;
    const shot = BY_ID[type].shot;
    d[p + PX] = d[p + X];
    d[p + PY] = d[p + Y];

    const speed = Math.hypot(d[p + VX], d[p + VY]);
    const keep = 1 - (dust ? DUST_DRAG : dragAt(shot, speed)) * share;
    d[p + VX] *= keep;
    d[p + VY] = d[p + VY] * keep + (dust ? DUST_PULL : pullOn(shot)) * share;

    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(d[p + VX]), Math.abs(d[p + VY])) * share));
    let x = d[p + X], y = d[p + Y], cx = Math.floor(x), cy = Math.floor(y);
    let alive = true;
    for (let s = 0; s < steps; s++) {
        const nx = x + d[p + VX] * share / steps, ny = y + d[p + VY] * share / steps;
        const tx = Math.floor(nx), ty = Math.floor(ny);
        if (tx === cx && ty === cy) { x = nx; y = ny; continue; }

        if (tx < 0 || tx >= width || ty >= height) { // the edges of the screen are walls
            if (dust || (OPEN[type] && DENSITY[type] <= 0)) { alive = false; break; } // fire and light gases leave the screen
            d[p + X] = x; d[p + Y] = y;
            if (!bounce(w, p, tx < 0 || tx >= width, ty >= height)) { land(w, p); alive = false; }
            break;
        }
        if (ty < 0) { x = nx; y = ny; cx = tx; cy = ty; continue; } // above the screen, falls back in

        // Moving diagonally between two touching corners would leak through thin walls.
        // It has to get through one of them first.
        const j = ty * width + tx;
        let result = THROUGH;
        d[p + X] = x; d[p + Y] = y;
        if (tx !== cx && ty !== cy && cy >= 0 && !OPEN[cells[cy * width + tx]] && !OPEN[cells[ty * width + cx]]) {
            if (dust) { alive = false; break; }
            result = hit(w, p, cy * width + tx, tx, cy, cells[cy * width + tx], type);
        }
        if (result === THROUGH) {
            const there = cells[j];
            if (OPEN[there]) {
                if (!dust && (there !== TYPE.EMPTY || type === TYPE.OIL)) passThrough(w, p, j, tx, ty, there, type);
            } else {
                if (dust) { alive = false; break; }
                result = hit(w, p, j, tx, ty, there, type);
            }
        }
        if (result === THROUGH) { x = nx; y = ny; cx = tx; cy = ty; continue; }
        if (result === BOUNCED) {
            const side = cy >= 0 && tx !== cx && !OPEN[cells[cy * width + tx]];
            const flat = ty !== cy && !OPEN[cells[ty * width + cx]];
            if (bounce(w, p, side, flat)) break;
            land(w, p);
        }
        alive = false;
        break;
    }
    d[p + X] = x; d[p + Y] = y;
    d[p + PATH] += speed * share;
    if (!alive) { d[p + KIND] |= SPENT; return; }

    d[p + FUSE] -= share;
    if (d[p + FUSE] <= 0 || (!dust && shot.fuse && speed < DRIFTS)) {
        if (!dust) land(w, p);
        d[p + KIND] |= SPENT;
    }
}

// Put a particle back into the grid, in the nearest free cell.
export function land(w, p) {
    const d = w.flying.data, type = d[p + KIND] & 31;
    const x = Math.floor(d[p + X]), y = Math.floor(d[p + Y]);
    const i = freeCell(w, x, Math.max(0, y), TYPE.EMPTY);
    const to = i >= 0 ? i : freeCell(w, x, Math.max(0, y), -1);
    if (to < 0) return;
    const tx = to % w.width, ty = (to / w.width) | 0;
    w.set(to, tx, ty, type, d[p + TEMP]);
    w.shade[to] = d[p + SHADE];
    if (d[p + LIFE] !== 0) w.life[to] = d[p + LIFE];
    const state = STATE_OF[type];
    if (state !== STATE.POWDER && state !== STATE.LIQUID) return;
    w.vy[to] = Math.max(0, Math.min(MAX_FALL[type], d[p + VY] * UNIT));
    if (state === STATE.LIQUID && type !== TYPE.SLUDGE) w.vx[to] = Math.max(-64, Math.min(64, d[p + VX] * UNIT));
}

// Can something get from one cell to the other in a straight line, without passing
// through a wall or between two of its corners?
function noWallBetween(w, x0, y0, x1, y1) {
    const wall = (x, y) => x < 0 || x >= w.width || STATE_OF[w.cells[y * w.width + x]] === STATE.STATIC;
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    let px = x0, py = y0;
    for (let s = 1; s <= steps; s++) {
        const x = Math.round(x0 + (x1 - x0) * s / steps), y = Math.round(y0 + (y1 - y0) * s / steps);
        if (s < steps && wall(x, y)) return false;
        if (x !== px && y !== py && wall(x, py) && wall(px, y)) return false;
        px = x; py = y;
    }
    return true;
}

// The closest empty cell, higher ones first. With -1, cells holding gas or fire count too.
const REACH = 5;
function freeCell(w, x, y, wanted) {
    const { cells, width, height } = w;
    for (let r = 0; r <= REACH; r++) {
        for (let dy = -r; dy <= r; dy++) {
            const ny = y + dy;
            if (ny < 0 || ny >= height) continue;
            const step = Math.abs(dy) === r ? 1 : 2 * r || 1;
            for (let dx = -r; dx <= r; dx += step) {
                const nx = x + dx;
                if (nx < 0 || nx >= width) continue;
                const t = cells[ny * width + nx];
                if ((t === wanted || (wanted < 0 && OPEN[t])) && noWallBetween(w, x, y, nx, ny)) return ny * width + nx;
            }
        }
    }
    return -1;
}
