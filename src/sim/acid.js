// Acid. Its life is its strength: 8 when pure. Dissolving something uses strength
// up, and touching water shares it out, so a lot of water makes acid harmless.

import { TYPE, OPEN, ACID_COST, ACID_RATE } from '../elements.js';

const MIXES = 0.05;     // chance per reaction to share strength with a neighbor
const NEUTRALIZES = 0.1;
const ASH_TAKES = 3;    // strength one ash particle neutralizes

// Returns true when this acid is gone.
export function reactAcid(w, i, x, y, c) {
    const { cells, life, width, height } = w;
    for (let k = 0; k < 4; k++) {
        let n, nx = x, ny = y;
        if (k === 0) { if (y === height - 1) continue; n = i + width; ny++; }
        else if (k === 1) { if (x === 0) continue; n = i - 1; nx--; }
        else if (k === 2) { if (x === width - 1) continue; n = i + 1; nx++; }
        else { if (y === 0) continue; n = i - width; ny--; }
        const t = cells[n];
        if (OPEN[t]) continue;
        if (t === TYPE.ACID) {
            const more = life[i] - life[n];
            if (more < 2) continue;
            w.nextAwake[c] = 1;
            if (w.rand() < MIXES) { life[i] -= more >> 1; life[n] += more >> 1; w.wake(nx, ny); }
        } else if (t === TYPE.WATER) {
            w.nextAwake[c] = 1;
            if (w.rand() >= MIXES) continue;
            const half = life[i] >> 1;
            if (half === 0) { thin(w, i, x, y); return true; }
            thin(w, n, nx, ny, TYPE.ACID);
            life[n] = half;
            life[i] -= half;
        } else if (t === TYPE.ASH || t === TYPE.SLUDGE) {
            w.nextAwake[c] = 1;
            if (w.rand() >= NEUTRALIZES) continue;
            w.set(n, nx, ny, t === TYPE.SLUDGE ? TYPE.WATER : w.rand() < 0.3 ? TYPE.STEAM : TYPE.EMPTY); // it fizzes
            if (life[i] <= ASH_TAKES) { thin(w, i, x, y); return true; }
            life[i] -= ASH_TAKES;
        } else if (k < 3 && ACID_COST[t] > 0) {
            w.nextAwake[c] = 1;
            if (w.rand() < ACID_RATE[t] && dissolve(w, i, x, y, n, nx, ny, t)) return true;
        }
    }
    return false;
}

// Acid and water trade places without losing their speed.
function thin(w, i, x, y, type = TYPE.WATER) {
    const { vx, vy } = w, sx = vx[i], sy = vy[i];
    w.set(i, x, y, type);
    vx[i] = sx; vy[i] = sy;
}

function dissolve(w, i, x, y, n, nx, ny, t) {
    const { life } = w, cost = ACID_COST[t], strength = life[i];
    if (strength >= cost || w.rand() * cost < strength) eatAway(w, n, nx, ny, t);
    if (strength > cost) { life[i] -= cost; return false; }
    // Used up. Acid that was mostly water leaves it behind.
    w.set(i, x, y, strength <= 4 && w.rand() < 0.5 ? TYPE.WATER : w.rand() < 0.4 ? TYPE.SMOKE : TYPE.EMPTY);
    return true;
}

// What acid leaves of a particle: nothing, fumes, or now and then a crumb.
export function eatAway(w, n, x, y, t) {
    const r = w.rand();
    w.set(n, x, y, r < 0.08 && t === TYPE.STONE ? TYPE.GRAVEL
        : r < 0.06 && t === TYPE.WOOD ? TYPE.ASH
        : r < 0.4 ? TYPE.SMOKE : TYPE.EMPTY);
}

// Heat turns acid into fumes, or into steam when it was mostly water.
export function boilAcid(w, n, x, y) {
    w.set(n, x, y, w.life[n] <= 3 || w.rand() < 0.3 ? TYPE.STEAM : TYPE.SMOKE);
}
