// Fire, burning wood and burning oil.

import { TYPE, STATE, STATE_OF, LAVA_MAX_HEAT } from '../elements.js';
import { warm, warmAround } from './heat.js';

const woodBurnTime = w => 180 + Math.floor(w.rand() * 120);
const oilBurnTime = w => 60 + Math.floor(w.rand() * 30);

function ignite(w, i, x, y, time) {
    w.life[i] = time;
    w.moved[i] = 1;
    w.wake(x, y);
}

export function igniteOil(w, i, x, y) {
    ignite(w, i, x, y, oilBurnTime(w));
}

// Open to air, fire or gas on any of the four sides?
function isExposed(w, i, x, y, includeBelow) {
    const open = t => t === TYPE.EMPTY || t === TYPE.FIRE || STATE_OF[t] === STATE.GAS;
    return (y > 0 && open(w.cells[i - w.width])) ||
        (x > 0 && open(w.cells[i - 1])) ||
        (x < w.width - 1 && open(w.cells[i + 1])) ||
        (includeBelow && y < w.height - 1 && open(w.cells[i + w.width]));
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
        w.cells[i] = TYPE.WOOD_OILED;
        ignite(w, i, x, y, woodBurnTime(w));
        return false;
    });
}

export function lightOiledWood(w, i, x, y) {
    if (w.life[i] === 0 && isExposed(w, i, x, y, true)) ignite(w, i, x, y, woodBurnTime(w));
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
        if (y > 0) touchFire(w, i - width, x, y - 1);
        if (y < w.height - 1) touchFire(w, i + width, x, y + 1);
        if (x > 0) touchFire(w, i - 1, x - 1, y);
        if (x < width - 1) touchFire(w, i + 1, x + 1, y);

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

function touchFire(w, n, nx, ny) {
    const t = w.cells[n];
    if (t === TYPE.EMPTY || t === TYPE.FIRE) return;
    if (t === TYPE.LAVA) {
        // Reheats cooling lava, but never cools lava that is hotter than the cap.
        if (w.life[n] < LAVA_MAX_HEAT && w.rand() < 0.3) w.life[n] = Math.min(LAVA_MAX_HEAT, w.life[n] + 100);
    } else if (t === TYPE.WOOD) {
        if (w.rand() < 0.7) igniteWood(w, n);
    } else if (t === TYPE.WOOD_OILED) {
        if (w.life[n] === 0 && isExposed(w, n, nx, ny, true) && w.rand() < 0.8) ignite(w, n, nx, ny, woodBurnTime(w));
    } else if (t === TYPE.OIL) {
        if (w.life[n] <= 0 && w.rand() < 0.9) igniteOil(w, n, nx, ny);
    } else {
        warm(w, n, nx, ny);
    }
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

export function updateBurningWood(w, i, x, y, c) {
    const { cells, life, width } = w;
    w.nextAwake[c] = 1;
    life[i]--;
    if (w.rand() < 0.3) emitFlame(w, i, x, y);
    warmAround(w, i, x, y);

    for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx, ny = y + dy;
            if ((dx === 0 && dy === 0) || nx < 0 || nx >= width || ny < 0 || ny >= w.height) continue;
            const n = ny * width + nx;
            if (cells[n] !== TYPE.WOOD_OILED || life[n] !== 0) continue;
            const direct = dx === 0 || dy === 0;
            const chance = isExposed(w, n, nx, ny, true) ? (direct ? 0.8 : 0.3) : direct ? 0.01 : 0;
            if (w.rand() < chance) ignite(w, n, nx, ny, woodBurnTime(w));
        }
    }

    // Before going out, light everything it touches so a fire never dies halfway.
    if (life[i] <= 30) {
        if (y > 0) passOn(w, i - width, x, y - 1);
        if (y < w.height - 1) passOn(w, i + width, x, y + 1);
        if (x > 0) passOn(w, i - 1, x - 1, y);
        if (x < width - 1) passOn(w, i + 1, x + 1, y);
    }
    if (life[i] <= 0) w.set(i, x, y, w.rand() < 0.5 ? TYPE.ASH : TYPE.EMPTY);
}

function passOn(w, n, nx, ny) {
    const t = w.cells[n];
    if (t === TYPE.WOOD) igniteWood(w, n);
    else if (t === TYPE.WOOD_OILED && w.life[n] === 0 && isExposed(w, n, nx, ny, true)) ignite(w, n, nx, ny, woodBurnTime(w));
    else if (t === TYPE.OIL && w.life[n] <= 0) igniteOil(w, n, nx, ny);
}

// Returns true when the oil burned up. Burning oil still flows otherwise.
export function burnOil(w, i, x, y, c) {
    const { cells, life, width } = w;
    w.nextAwake[c] = 1;
    life[i]--;
    if (w.rand() < 0.15) emitFlame(w, i, x, y);
    warmAround(w, i, x, y);

    for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || nx >= width || ny < 0 || ny >= w.height) continue;
            const n = ny * width + nx;
            if (cells[n] !== TYPE.OIL || life[n] > 0) continue;
            const chance = Math.abs(dx) + Math.abs(dy) === 1 ? 0.3 : 0.05;
            if (w.rand() < chance && isExposed(w, n, nx, ny, false)) igniteOil(w, n, nx, ny);
        }
    }
    if (life[i] > 0) return false;
    w.set(i, x, y, w.rand() < 0.7 ? TYPE.FIRE : TYPE.SMOKE);
    return true;
}
