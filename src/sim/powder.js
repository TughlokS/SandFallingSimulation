import { TYPE, STATE, STATE_OF, DENSITY, OPEN } from '../elements.js';
import { updateHotRock } from './heat.js';
import { fall, slideWay, speedBelow, FALLING } from './motion.js';

const DISPLACE_RANGE = 8;
const MAX_SLIDE = 4;     // most cells a landing particle slides in one step
const WATER_DRAG = 0.5;  // chance of not sinking in a tick

export function updatePowder(w, i, x, y, c, type) {
    if (w.reacting) {
        if (type === TYPE.GRAVEL && w.life[i] > 0 && updateHotRock(w, i, x, y, c)) return;
        if (type === TYPE.SAND && hardenWetSand(w, i, x, y, c)) return;
    }
    const { cells, vy, width } = w;
    // Most grains rest deep inside a pile.
    const under = i + width;
    if (vy[i] === 0 && y < w.height - 1 && x > 0 && x < width - 1 &&
        cells[under] === type && cells[under - 1] === type && cells[under + 1] === type) return;
    if (fall(w, i, x, y, c, type) === FALLING) return;

    // Landed. Any speed that is left carries the particle down the slope.
    i = w.landed;
    y = (i / width) | 0;
    let left = Math.max(w.ticks, Math.min(MAX_SLIDE, w.spare)), slid = false;
    while (left-- > 0 && y < w.height - 1) {
        if (OPEN[cells[i + width]]) {
            w.move(i, x, y, i + width, x, y + 1);
            i += width; y++;
            continue;
        }
        const way = slideWay(w, i, x, type);
        if (way === 0) break;
        const wet = !OPEN[cells[i + width + way]];
        if (wet && w.rand() < WATER_DRAG) { w.nextAwake[c] = 1; return; }
        w.move(i, x, y, i + width + way, x + way, y + 1);
        i += width + way; x += way; y++;
        slid = true;
        if (wet) break;
    }
    if (slid) {
        vy[i] = (vy[i] * 3) >> 2;
        return;
    }
    vy[i] = speedBelow(w, i);
    if (y === w.height - 1) return;
    const below = cells[i + width];
    if (STATE_OF[below] !== STATE.LIQUID || DENSITY[below] >= DENSITY[type]) return;
    w.nextAwake[c] = 1;
    if (w.rand() < WATER_DRAG / w.ticks) return;
    sink(w, i, x, y, i + width);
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
