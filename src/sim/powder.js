import { TYPE, STATE, STATE_OF, DENSITY, OPEN } from '../elements.js';
import { updateHotRock } from './heat.js';

const DISPLACE_RANGE = 8;

export function updatePowder(w, i, x, y, c, type) {
    const { cells, width } = w;
    if (type === TYPE.GRAVEL && w.life[i] > 0 && updateHotRock(w, i, x, y, c)) return;
    if (type === TYPE.SAND && hardenWetSand(w, i, x, y, c)) return;
    if (y === w.height - 1) return;

    const below = i + width;
    const under = cells[below];
    if (OPEN[under]) {
        w.move(i, x, y, below, x, y + 1);
        return;
    }

    const density = DENSITY[type];
    const canSlip = t => OPEN[t] === 1 || (STATE_OF[t] === STATE.LIQUID && DENSITY[t] < density);
    const left = x > 0 && canSlip(cells[below - 1]);
    const right = x < width - 1 && canSlip(cells[below + 1]);
    if (left || right) {
        const dx = left && right ? (w.rand() < 0.5 ? -1 : 1) : left ? -1 : 1;
        w.move(i, x, y, below + dx, x + dx, y + 1);
        return;
    }

    if (STATE_OF[under] === STATE.LIQUID && DENSITY[under] < density) sink(w, i, x, y, below);
}

// Sink into a lighter liquid. The liquid goes to the nearest gap beside it, then
// beside the particle, and only trades places when there is no gap. That stops
// sand from carrying a column of water upward.
function sink(w, i, x, y, below) {
    const first = w.rand() < 0.5 ? 1 : -1;
    const gap = gapBeside(w, below, x, first) || gapBeside(w, below, x, -first);
    if (gap) {
        w.move(below, x, y + 1, below + gap, x + gap, y + 1);
    } else {
        for (const dx of first === 1 ? RIGHT_FIRST : LEFT_FIRST) {
            const nx = x + dx;
            if (nx < 0 || nx >= w.width || !OPEN[w.cells[i + dx]]) continue;
            w.move(below, x, y + 1, i + dx, nx, y);
            break;
        }
    }
    w.move(i, x, y, below, x, y + 1);
}
const RIGHT_FIRST = [1, -1], LEFT_FIRST = [-1, 1];

function gapBeside(w, i, x, dir) {
    for (let d = 1; d <= DISPLACE_RANGE; d++) {
        const nx = x + d * dir;
        if (nx < 0 || nx >= w.width) return 0;
        const t = w.cells[i + d * dir];
        if (OPEN[t]) return d * dir;
        if (STATE_OF[t] !== STATE.LIQUID) return 0;
    }
    return 0;
}

// Sand touching water slowly turns to stone and uses up the water.
function hardenWetSand(w, i, x, y, c) {
    const { cells, width } = w;
    let n = -1, nx = 0, ny = 0, count = 0;
    if (y > 0 && cells[i - width] === TYPE.WATER) { count++; n = i - width; nx = x; ny = y - 1; }
    if (y < w.height - 1 && cells[i + width] === TYPE.WATER) { count++; n = i + width; nx = x; ny = y + 1; }
    if (x > 0 && cells[i - 1] === TYPE.WATER) { count++; n = i - 1; nx = x - 1; ny = y; }
    if (x < width - 1 && cells[i + 1] === TYPE.WATER) { count++; n = i + 1; nx = x + 1; ny = y; }
    if (count === 0) return false;
    w.nextAwake[c] = 1;
    if (w.rand() >= 0.001 * count) return false;
    w.set(i, x, y, TYPE.STONE);
    w.set(n, nx, ny, TYPE.EMPTY);
    return true;
}
