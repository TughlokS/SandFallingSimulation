// Fire, burning wood and burning oil.

import { TYPE, OPEN, SMOTHER, LAVA_MAX_HEAT } from '../elements.js';
import { warm, warmAround, dryOut, vent } from './heat.js';
import { boilAcid } from './acid.js';
import { arm, fireball } from './blast.js';

export const SOAKED = -1;  // oil that found no dry wood nearby and stopped looking
export const SMOTHERED = -180;    // oil that was put out can't catch fire again for three seconds
const VERY_DAMP = -60;     // wood damper than this puts out burning wood it touches

const woodBurnTime = w => 120 + Math.floor(w.rand() * 80);
const oilBurnTime = w => 60 + Math.floor(w.rand() * 30);

function ignite(w, i, x, y, time) {
    w.life[i] = time;
    w.moved[i] = 1;
    w.wake(x, y);
}

export function igniteOil(w, i, x, y) {
    if (w.life[i] >= SOAKED) ignite(w, i, x, y, oilBurnTime(w));
}

const isWood = t => t === TYPE.WOOD || t === TYPE.WOOD_OILED;

// Set fire to whatever burns in this cell. Damp wood dries a little instead.
// Without air, wood and oil only catch fire when `sure`.
export function light(w, n, nx, ny, sure = false) {
    const t = w.cells[n], l = w.life[n];
    if (t === TYPE.OIL) { if (l <= 0) igniteOil(w, n, nx, ny); return; }
    if (!isWood(t) || l > 0) return;
    if (l < 0) {
        w.life[n] = Math.min(0, l + 8 + Math.floor(w.rand() * 16));
        w.wake(nx, ny);
        if (w.rand() < 0.04) vent(w, n, nx, ny);
    } else if (t === TYPE.WOOD) igniteWood(w, n);
    else if (sure || isExposed(w, n, nx, ny, true)) ignite(w, n, nx, ny, woodBurnTime(w));
}

// Make wood wet. That puts it out, and it has to dry before it burns again.
export function dampen(w, n, nx, ny) {
    w.life[n] = -350 - Math.floor(w.rand() * 350);
    w.wake(nx, ny);
}

// Put out something that burns, without making it wet. Oil goes out together with
// the oil around it. It stays out for longer than oil burns, so a fire that is
// covered all over does not come back. What has burned already is lost: without that,
// hot gravel and the wood in it would light each other forever. Returns true if
// nothing is left to burn.
export function putOut(w, n, nx, ny) {
    const oil = w.cells[n] === TYPE.OIL;
    w.wake(nx, ny);
    if (w.rand() < Math.max(0.05, 1 - w.life[n] / (oil ? 75 : 160))) {
        w.set(n, nx, ny, oil ? TYPE.SMOKE : TYPE.ASH);
        return true;
    }
    if (!oil) { w.life[n] = 0; return false; }
    w.life[n] = SMOTHERED;
    for (let y = Math.max(0, ny - 2); y <= Math.min(w.height - 1, ny + 2); y++) {
        for (let x = Math.max(0, nx - 2); x <= Math.min(w.width - 1, nx + 2); x++) {
            const i = y * w.width + x;
            if (w.cells[i] !== TYPE.OIL || w.rand() < 0.3) continue;
            w.life[i] = SMOTHERED;
            w.wake(x, y);
        }
    }
    return false;
}

// Open to air, fire or gas on any of the four sides?
function isExposed(w, i, x, y, includeBelow) {
    return (y > 0 && OPEN[w.cells[i - w.width]] === 1) ||
        (x > 0 && OPEN[w.cells[i - 1]] === 1) ||
        (x < w.width - 1 && OPEN[w.cells[i + 1]] === 1) ||
        (includeBelow && y < w.height - 1 && OPEN[w.cells[i + w.width]] === 1);
}

// Walk through connected wood, nearest first. visit() returns true to stop.
function searchWood(w, start, depth, through, visit) {
    const { cells, width, visited, queue, queueDepth } = w;
    const mark = ++w.visitMark;
    let head = 0, tail = 0;
    const push = (n, d) => {
        if (visited[n] === mark) return;
        const t = cells[n];
        if (t !== TYPE.WOOD && !(through && t === TYPE.WOOD_OILED)) return;
        visited[n] = mark;
        queue[tail] = n;
        queueDepth[tail++] = d;
    };
    push(start, 0);
    while (head < tail) {
        const i = queue[head], d = queueDepth[head++];
        const x = i % width, y = (i / width) | 0;
        if (d + 1 < depth) {
            if (y > 0) push(i - width, d + 1);
            if (y < w.height - 1) push(i + width, d + 1);
            if (x > 0) push(i - 1, d + 1);
            if (x < width - 1) push(i + 1, d + 1);
        }
        if (visit(i, x, y)) return true;
    }
    return false;
}

export function igniteWood(w, start) {
    searchWood(w, start, 3, false, (i, x, y) => {
        if (w.life[i] < 0) return false; // damp
        w.cells[i] = TYPE.WOOD_OILED;
        ignite(w, i, x, y, woodBurnTime(w));
        return false;
    });
}

// One oil particle soaks into the nearest dry wood it is connected to.
export function soakOil(w, start) {
    return searchWood(w, start, 20, true, (i, x, y) => {
        if (w.cells[i] !== TYPE.WOOD) return false;
        w.set(i, x, y, TYPE.WOOD_OILED);
        return true;
    });
}

export function updateFire(w, i, x, y, c) {
    const { cells, life, width } = w;
    w.nextAwake[c] = 1;
    if (w.reacting) {
        let choked = 0;
        if (y > 0) choked += touchFire(w, i - width, x, y - 1);
        if (y < w.height - 1) choked += touchFire(w, i + width, x, y + 1);
        if (x > 0) choked += touchFire(w, i - 1, x - 1, y);
        if (x < width - 1) choked += touchFire(w, i + 1, x + 1, y);
        life[i] -= choked;

        // Flames age whether or not they move, and last about a second. They burn
        // down quickly at first, then a little slower.
        life[i] -= life[i] > 60 ? 1 + Math.floor(w.rand() * 3) : w.rand() < 0.35 ? 2 : 1;
        if (life[i] <= 0) {
            w.set(i, x, y, w.rand() < 0.05 ? TYPE.SMOKE : TYPE.EMPTY);
            return;
        }
    }

    for (let t = 0; t < w.ticks; t++) {
        const dx = w.rand() < 0.5 ? 1 : -1, nx = x + dx;
        if (y > 0 && cells[i - width] === TYPE.EMPTY && w.rand() < 0.5) {
            w.move(i, x, y, i - width, x, y - 1);
            i -= width; y--;
        } else if (nx >= 0 && nx < width && cells[i + dx] === TYPE.EMPTY && w.rand() < 0.2) {
            w.move(i, x, y, i + dx, nx, y);
            i += dx; x = nx;
        }
    }
}

// What a flame does to its neighbor. Returns how much sooner the flame dies from it.
function touchFire(w, n, nx, ny) {
    const t = w.cells[n];
    if (t === TYPE.EMPTY || t === TYPE.FIRE) return 0;
    if (t === TYPE.STEAM) return 4;
    if (t === TYPE.LAVA) {
        // Reheats cooling lava, but never cools lava that is hotter than the cap.
        if (w.life[n] < LAVA_MAX_HEAT && w.rand() < 0.3) w.life[n] = Math.min(LAVA_MAX_HEAT, w.life[n] + 100);
    } else if (isWood(t) || t === TYPE.OIL) {
        if (w.rand() < 0.8) light(w, n, nx, ny);
    } else if (t === TYPE.NANOBOT) {
        if (w.rand() < 0.35) arm(w, n, nx, ny);
    } else if (t === TYPE.ACID) {
        if (w.rand() < 0.1) { boilAcid(w, n, nx, ny); return 25; }
    } else if (t === TYPE.WET_SAND || t === TYPE.SLUDGE) {
        if (w.rand() < 0.03) dryOut(w, n, nx, ny);
    } else {
        warm(w, n, nx, ny);
    }
    return SMOTHER[t] * 40;
}

// Send a flame upward, or sometimes sideways.
function emitFlame(w, i, x, y) {
    if (w.rand() < 0.7) {
        if (y > 0 && w.cells[i - w.width] === TYPE.EMPTY) w.set(i - w.width, x, y - 1, TYPE.FIRE);
        return;
    }
    const dx = w.rand() < 0.5 ? -1 : 1, nx = x + dx;
    if (nx >= 0 && nx < w.width && w.cells[i + dx] === TYPE.EMPTY) w.set(i + dx, nx, y, TYPE.FIRE);
}

const EMBERS = 0.0012; // chance per reaction for a burning cell

let air = false; // set by goesOut: is there air next to the cell?

// Water, wet wood next to it, or sand without any air all put out burning wood.
function goesOut(w, i, x, y) {
    const { cells, life, width } = w;
    let flames = 0, smother = 0, bubble = false, wet = false;
    air = false;
    for (let k = 0; k < 4; k++) {
        let n, nx = x, ny = y;
        if (k === 0) { if (y === 0) continue; n = i - width; ny--; }
        else if (k === 1) { if (y === w.height - 1) continue; n = i + width; ny++; }
        else if (k === 2) { if (x === 0) continue; n = i - 1; nx--; }
        else { if (x === width - 1) continue; n = i + 1; nx++; }
        const t = cells[n];
        if (OPEN[t]) {
            const past = k === 1 ? n + width : n - width;
            if (past < 0 || past >= w.size || OPEN[cells[past]]) air = true;
            else bubble = true;
        } else if (t === TYPE.WATER) {
            if (w.rand() >= 0.2) continue;
            dampen(w, i, x, y);
            if (w.rand() < 0.5) w.set(n, nx, ny, TYPE.STEAM);
            return true;
        } else if (isWood(t)) {
            if (life[n] > 0) flames++;
            else if (life[n] < 0) wet = true;
            if (life[n] >= VERY_DAMP || w.rand() >= 0.1) continue;
            life[i] = life[n] >> 1; // the water spreads over both
            life[n] -= life[i];
            return true;
        } else smother += SMOTHER[t];
    }
    // In sand or water, a bubble one cell high holds no air to speak of.
    if (bubble && smother === 0 && !wet) air = true;
    // Deep inside, a last ember without air dies too.
    if (air || w.rand() >= smother * 0.5 + (flames === 0 ? 0.05 : 0.001)) return false;
    putOut(w, i, x, y);
    return true;
}

export function updateBurningWood(w, i, x, y, c) {
    const { cells, life, width } = w;
    w.nextAwake[c] = 1;
    if (goesOut(w, i, x, y)) return;
    life[i]--;
    if (w.rand() < 0.3) emitFlame(w, i, x, y);
    if (w.rand() < EMBERS && y > 0 && cells[i - width] === TYPE.EMPTY) {
        // An ember that floats off and may light something else.
        w.flying.add(x + 0.5, y - 0.5, (w.rand() - 0.5) * 1.6, -0.4 - w.rand(), TYPE.FIRE, 0, 90, 25 + 50 * w.rand());
    }
    warmAround(w, i, x, y);
    if (life[i] <= 0) return w.set(i, x, y, w.rand() < 0.5 ? TYPE.ASH : TYPE.EMPTY);
    if (!air) return; // it glows on, but doesn't spread

    for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx, ny = y + dy;
            if ((dx === 0 && dy === 0) || nx < 0 || nx >= width || ny < 0 || ny >= w.height) continue;
            const n = ny * width + nx;
            if (cells[n] !== TYPE.WOOD_OILED || life[n] !== 0) continue;
            const direct = dx === 0 || dy === 0;
            const chance = isExposed(w, n, nx, ny, true) ? (direct ? 0.8 : 0.3) : direct ? 0.03 : 0;
            if (w.rand() < chance) ignite(w, n, nx, ny, woodBurnTime(w));
        }
    }

    // Before going out, light everything it touches so a fire never dies halfway.
    if (life[i] <= 30) {
        if (y > 0) light(w, i - width, x, y - 1);
        if (y < w.height - 1) light(w, i + width, x, y + 1);
        if (x > 0) light(w, i - 1, x - 1, y);
        if (x < width - 1) light(w, i + 1, x + 1, y);
    }
}

// Returns true when the oil burned up or went out. Burning oil still flows otherwise.
export function burnOil(w, i, x, y, c) {
    const { cells, life, width } = w;
    w.nextAwake[c] = 1;
    // Water falling onto burning oil makes it explode. Oil floating on water is safe.
    if (y > 0 && cells[i - width] === TYPE.WATER && w.rand() < 0.3) { fireball(w, x, y); return true; }
    let smother = 0;
    if (y > 0) smother += SMOTHER[cells[i - width]];
    if (y < w.height - 1) smother += SMOTHER[cells[i + width]];
    if (x > 0) smother += SMOTHER[cells[i - 1]];
    if (x < width - 1) smother += SMOTHER[cells[i + 1]];
    if (smother > 0 && w.rand() < smother) return putOut(w, i, x, y);
    life[i]--;
    if (w.rand() < 0.15) emitFlame(w, i, x, y);
    warmAround(w, i, x, y);

    for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || nx >= width || ny < 0 || ny >= w.height) continue;
            const n = ny * width + nx;
            if (cells[n] !== TYPE.OIL || life[n] > 0 || life[n] < SOAKED) continue;
            const chance = Math.abs(dx) + Math.abs(dy) === 1 ? 0.3 : 0.05;
            if (w.rand() < chance && isExposed(w, n, nx, ny, false)) igniteOil(w, n, nx, ny);
        }
    }
    if (life[i] > 0) return false;
    w.set(i, x, y, w.rand() < 0.7 ? TYPE.FIRE : TYPE.SMOKE);
    return true;
}
