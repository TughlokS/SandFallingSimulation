import { TYPE, STATE, STATE_OF, DENSITY, OPEN, LAVA_MAX_HEAT } from '../elements.js';
import { warm, HOT_LAVA } from './heat.js';
import { burnOil, igniteOil, soakOil } from './burning.js';

const FLOW_SPEED = 8; // most cells a surface particle moves toward a lower spot per step
export const SOAKED = -1; // oil that found no dry wood nearby and stopped looking

// Water, oil and acid.
export function updateLiquid(w, i, x, y, c, type) {
    if (type === TYPE.WATER) {
        if (reactWater(w, i, x, y, c)) return;
    } else if (type === TYPE.OIL) {
        if (w.life[i] > 0) { if (burnOil(w, i, x, y, c)) return; }
        else if (w.life[i] === 0 && soakIntoWood(w, i, x, y, c)) return;
        if (w.life[i] === SOAKED && !touchesWood(w, i, x, y)) w.life[i] = 0;
    } else if (dissolve(w, i, x, y, c)) return;

    flow(w, i, x, y, type);
}

function flow(w, i, x, y, type) {
    const { cells, width, height } = w;
    const density = DENSITY[type];
    const lastRow = height - 1;

    if (y < lastRow) {
        const below = i + width, under = cells[below];
        if (OPEN[under]) {
            w.move(i, x, y, below, x, y + 1);
            // Liquids fall two cells a step, faster than powders.
            if (y + 1 < lastRow) {
                const next = below + width, t = cells[next];
                if (!w.moved[next] && (OPEN[t] || (STATE_OF[t] === STATE.LIQUID && DENSITY[t] < density))) {
                    w.move(below, x, y + 1, next, x, y + 2);
                }
            }
            return;
        }
        // Sink through lighter liquids and lighter powders, so ash floats.
        if (STATE_OF[under] !== STATE.STATIC && DENSITY[under] < density) {
            w.move(i, x, y, below, x, y + 1);
            return;
        }

        const canSlip = t => OPEN[t] === 1 || (STATE_OF[t] === STATE.LIQUID && DENSITY[t] < density);
        const left = x > 0 && canSlip(cells[below - 1]);
        const right = x < width - 1 && canSlip(cells[below + 1]);
        if (left || right) {
            const dx = left && right ? (w.rand() < 0.5 ? -1 : 1) : left ? -1 : 1;
            w.move(i, x, y, below + dx, x + dx, y + 1);
            w.liquidFlowed = true;
            return;
        }

        // Only move sideways when that leads to a lower spot. A level surface has
        // none, so it comes to rest instead of shimmering forever.
        const dl = dropDistance(w, i, x, -1), dr = dropDistance(w, i, x, 1);
        if (dl || dr) {
            const goLeft = dl && dr ? (dl === dr ? w.rand() < 0.5 : dl < dr) : dl > 0;
            const dx = goLeft ? -Math.min(dl, FLOW_SPEED) : Math.min(dr, FLOW_SPEED);
            w.move(i, x, y, i + dx, x + dx, y);
            w.liquidFlowed = true;
            return;
        }
    }
}

// A lower spot can open up far from water that is already asleep, so while any
// liquid is still flowing, the edges of every pool are checked now and then.
export function wakePoolEdges(w) {
    const { cells, width, height } = w;
    for (let y = 0; y < height - 1; y++) {
        for (let x = 0, i = y * width; x < width; x++, i++) {
            const t = cells[i];
            if (t !== TYPE.WATER && t !== TYPE.OIL && t !== TYPE.ACID) continue;
            if ((x > 0 && OPEN[cells[i - 1]]) || (x < width - 1 && OPEN[cells[i + 1]])) w.wake(x, y);
        }
    }
}

// How far to the nearest lower spot along the surface, or 0. Liquid that already
// flowed this step counts as well, so a whole layer streams off together and not
// one particle at a time.
function dropDistance(w, i, x, dir) {
    const { cells, moved, width } = w;
    const reach = dir < 0 ? x : width - 1 - x;
    for (let d = 1; d <= reach; d++) {
        const n = i + d * dir;
        if (!OPEN[cells[n]]) return moved[n] && STATE_OF[cells[n]] === STATE.LIQUID ? d - 1 : 0;
        if (OPEN[cells[n + width]]) return d;
    }
    return 0;
}

function reactWater(w, i, x, y, c) {
    const { cells, width, height } = w;
    if (y > 0 && douse(w, i, x, y, i - width, x, y - 1)) return true;
    if (y < height - 1 && douse(w, i, x, y, i + width, x, y + 1)) return true;
    if (x > 0 && douse(w, i, x, y, i - 1, x - 1, y)) return true;
    if (x < width - 1 && douse(w, i, x, y, i + 1, x + 1, y)) return true;

    // Water also seeps through a few layers of stone and hardens the sand below.
    if (y === height - 1) return false;
    const under = cells[i + width];
    if (under !== TYPE.STONE && under !== TYPE.SAND) return false;
    const bottom = Math.min(height - 1, y + 5 + Math.floor(w.rand() * 3));
    for (let ny = y + 1, n = i + width; ny <= bottom; ny++, n += width) {
        if (cells[n] === TYPE.STONE) continue;
        if (cells[n] !== TYPE.SAND) return false;
        w.nextAwake[c] = 1;
        if (w.rand() >= 0.009) return false;
        w.set(n, x, ny, TYPE.STONE);
        w.set(i, x, y, TYPE.EMPTY);
        return true;
    }
    return false;
}

function douse(w, i, x, y, n, nx, ny) {
    if (w.cells[n] !== TYPE.FIRE) return false;
    w.set(i, x, y, TYPE.EMPTY);
    w.set(n, nx, ny, TYPE.STEAM);
    return true;
}

const isWood = t => t === TYPE.WOOD || t === TYPE.WOOD_OILED;

// The index of a wood cell next to this one, or -1.
function woodBeside(w, i, x, y) {
    const { cells, width } = w;
    return y > 0 && isWood(cells[i - width]) ? i - width
        : y < w.height - 1 && isWood(cells[i + width]) ? i + width
        : x > 0 && isWood(cells[i - 1]) ? i - 1
        : x < width - 1 && isWood(cells[i + 1]) ? i + 1 : -1;
}
const touchesWood = (w, i, x, y) => woodBeside(w, i, x, y) >= 0;

function soakIntoWood(w, i, x, y, c) {
    const wood = woodBeside(w, i, x, y);
    if (wood < 0) return false;
    w.nextAwake[c] = 1;
    if (w.rand() >= 0.05) return false;
    if (soakOil(w, wood)) {
        w.set(i, x, y, TYPE.EMPTY);
        return true;
    }
    w.life[i] = SOAKED;
    return false;
}

function dissolve(w, i, x, y, c) {
    const { cells, width } = w;
    return (y < w.height - 1 && eat(w, i, x, y, c, i + width, x, y + 1, cells)) ||
        (x > 0 && eat(w, i, x, y, c, i - 1, x - 1, y, cells)) ||
        (x < width - 1 && eat(w, i, x, y, c, i + 1, x + 1, y, cells));
}

function eat(w, i, x, y, c, n, nx, ny, cells) {
    const t = cells[n];
    if (t === TYPE.EMPTY || t === TYPE.ACID || t === TYPE.SMOKE || t === TYPE.FIRE) return false;
    w.nextAwake[c] = 1;
    if (w.rand() >= 0.05) return false;
    w.set(n, nx, ny, w.rand() < 0.5 ? TYPE.SMOKE : TYPE.EMPTY);
    w.set(i, x, y, w.rand() < 0.5 ? TYPE.SMOKE : TYPE.EMPTY);
    return true;
}

// --- Lava: life is heat. It flows more slowly as it cools, then turns to stone. ---

const WATER_CHILL = 100;
const COLD_ROCK_CHILL = 6; // rock kept cold, usually by water behind it
const WARM_ROCK_CHILL = 1;

export function updateLava(w, i, x, y, c) {
    const { cells, life, width, height } = w;
    w.nextAwake[c] = 1;
    const heat = Math.min(1, life[i] / LAVA_MAX_HEAT);
    let loss = 1, rockChill = 0, coolest = -1;

    for (let k = 0; k < 6; k++) {
        const dx = k === 2 || k === 4 ? -1 : k === 3 || k === 5 ? 1 : 0;
        const dy = k === 0 ? -1 : k === 1 || k > 3 ? 1 : 0;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
        const n = ny * width + nx, t = cells[n];
        if (t === TYPE.EMPTY || t === TYPE.FIRE) continue;
        if (t === TYPE.LAVA) {
            if (life[n] < life[i] - 100 && (coolest < 0 || life[n] < life[coolest])) coolest = n;
        } else if (t === TYPE.WATER) {
            if (k < 4) loss += WATER_CHILL;
            if (w.rand() < 0.1 * heat) w.set(n, nx, ny, TYPE.STEAM);
        } else if (t === TYPE.STONE || t === TYPE.GRAVEL) {
            if (life[n] < 30) rockChill = COLD_ROCK_CHILL;
            else if (life[n] < 200 && rockChill === 0) rockChill = WARM_ROCK_CHILL;
            if (k < 4 && life[i] >= HOT_LAVA) warm(w, n, nx, ny);
        } else if (t === TYPE.WOOD || t === TYPE.WOOD_OILED || (t === TYPE.OIL && life[n] <= 0)) {
            const chance = (t === TYPE.OIL ? 0.08 : 0.05) * (heat > 0.3 ? 1 : heat);
            if (w.rand() < chance) {
                if (t === TYPE.OIL) igniteOil(w, n, nx, ny);
                else w.set(n, nx, ny, TYPE.FIRE);
            }
        }
    }

    if (heat > 0.2 && y > 0 && cells[i - width] === TYPE.EMPTY && w.rand() < 0.005 * heat) {
        w.set(i - width, x, y - 1, TYPE.FIRE);
    }

    loss += rockChill;
    if (coolest >= 0) {
        // Heat evens out inside a pool, so a chilled surface cools what is under it.
        const shared = Math.min(80, (life[i] - life[coolest]) >> 2);
        life[coolest] += shared;
        loss += shared;
    }
    life[i] = Math.max(0, life[i] - loss);
    if (life[i] === 0) {
        w.set(i, x, y, TYPE.STONE);
        return;
    }

    const canEnter = t => OPEN[t] === 1 || (STATE_OF[t] === STATE.LIQUID && DENSITY[t] < DENSITY[TYPE.LAVA]);
    if (y < height - 1 && canEnter(cells[i + width])) {
        w.move(i, x, y, i + width, x, y + 1);
        return;
    }
    if (w.rand() < 0.9 - 0.7 * heat) return; // hot lava moves 80% of the time, cold 10%
    const dir = w.rand() < 0.5 ? 1 : -1;
    for (let k = 0; k < 4; k++) {
        const dx = k & 1 ? -dir : dir, nx = x + dx;
        if (nx < 0 || nx >= width) continue;
        if (k < 2) {
            if (y === height - 1 || !canEnter(cells[i + width + dx])) continue;
            w.move(i, x, y, i + width + dx, nx, y + 1);
        } else {
            if (!OPEN[cells[i + dx]]) continue;
            w.move(i, x, y, i + dx, nx, y);
        }
        return;
    }
}
