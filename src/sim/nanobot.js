// Nano bots eat the most exposed particle they touch and move into its place.
// With nothing to eat they wander, then explode. Fire sets them off at once.

import { TYPE, OPEN, HARD } from '../elements.js';
import { explode, arm } from './blast.js';
import { isLit } from './electric.js';

const DX = [0, 0, -1, 1, -1, 1, -1, 1];
const DY = [-1, 1, 0, 0, -1, -1, 1, 1];
const CHEWS = 225;   // hard things take longer to chew, and this hard would take forever
const CATCHES = 0.3; // chance per step for each flame beside a bot to light its fuse
const edible = t => !OPEN[t] && t !== TYPE.NANOBOT;
// The kinds in World.kinds that a bot does anything about: food and flames.
const MATTERS = OPEN.reduce((all, open, t) => edible(t) ? all | 1 << t : all, 1 << TYPE.FIRE);

export function updateNanobot(w, i, x, y, c) {
    const { cells, life, width, height } = w;
    w.nextAwake[c] = 1;
    if (life[i] < 0) { // the fuse is burning
        if (++life[i] === 0) burst(w, i, x, y);
        return;
    }

    const around = w.kindsAround(x, y, c);
    let best = -1, bx = 0, by = 0, fewest = 99, ties = 0;
    if (around & MATTERS || w.litCount > 0) for (let k = 0; k < 8; k++) {
        const nx = x + DX[k], ny = y + DY[k];
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
        const n = ny * width + nx, t = cells[n];
        if (t === TYPE.FIRE && w.rand() < CATCHES) return arm(w, i, x, y);
        if (isLit(w, n)) return arm(w, i, x, y);
        if (!edible(t)) continue;
        let around = 0;
        for (let m = 0; m < 8; m++) {
            const mx = nx + DX[m], my = ny + DY[m];
            if (mx >= 0 && mx < width && my >= 0 && my < height && edible(cells[my * width + mx])) around++;
        }
        if (around > fewest) continue;
        ties = around < fewest ? 1 : ties + 1;
        fewest = around;
        if (w.rand() * ties < 1) { best = ny * width + nx; bx = nx; by = ny; }
    }
    if (best >= 0) {
        const food = cells[best];
        if (HARD[food] > 8 && w.rand() < Math.max(0.35, HARD[food] / CHEWS)) return;
        if (food === TYPE.LAVA && w.rand() < 0.3) return arm(w, i, x, y);
        if (food === TYPE.WATER && w.rand() < 0.02) return arm(w, i, x, y); // short circuit
        if (food === TYPE.ACID && w.rand() < 0.4) return w.set(i, x, y, TYPE.SMOKE);
        w.set(best, bx, by, TYPE.NANOBOT);
        w.set(i, x, y, TYPE.EMPTY);
        return;
    }

    if (--life[i] <= 0) return burst(w, i, x, y);
    if ((around & 1 << TYPE.EMPTY) === 0) return; // no gap to move into

    // One of the nine cells in and around it. Away from another bot, if there is one.
    const roll = (w.rand() * 9) | 0;
    if (roll === 8) return;
    let nx = x + DX[roll], ny = y + DY[roll];
    if (nx < 0 || nx >= width || ny < 0 || ny >= height) return;
    let to = ny * width + nx;
    if (cells[to] === TYPE.NANOBOT) {
        nx = 2 * x - nx; ny = 2 * y - ny; to = 2 * i - to;
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) return;
    }
    if (cells[to] === TYPE.EMPTY) w.move(i, x, y, to, nx, ny);
}

function burst(w, i, x, y) {
    w.set(i, x, y, TYPE.EMPTY);
    explode(w, x, y, w.rand() < 0.08 ? 9 : 2 + Math.floor(w.rand() * 3));
}
