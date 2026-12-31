// Drawing on the world: brush, eraser, lines, fill and picking.

import {
    TYPE, STATE, STATE_OF, OPEN, START, BURNS, LOW, HIGH, LOW_TO, HIGH_TO, LIFE_MIN, LIFE_RANGE, POROUS, DRY_AS, isDamp
} from '../elements.js';

const DRIES_FROM = 99; // degrees; water in it holds it at 100
const POUR_SPEED = 16; // particles leave the brush already falling, like from a jug
const LOOSE_GAPS = 0.1; // share of cells left out so poured particles look natural

// If a cell belongs to a circle of n cells wide. dx and dy count from the cell under the cursor.
export function inDab(n, dx, dy) {
    const offset = n % 2 === 0 ? 0.5 : 0;
    const ox = dx - offset, oy = dy - offset;
    return ox * ox + oy * oy <= n * n / 4 - 0.25;
}

// Paint a circle exactly `size` cells wide.
export function stamp(w, cx, cy, size, type) {
    const n = Math.max(1, Math.round(size));
    const low = -((n - 1) >> 1), high = n >> 1;
    const state = STATE_OF[type];
    // Walls and the eraser never leave holes.
    const gaps = n > 1 && state !== STATE.STATIC && state !== STATE.AIR ? LOOSE_GAPS : 0;

    const falls = state === STATE.POWDER || state === STATE.LIQUID;

    for (let dy = low; dy <= high; dy++) {
        const y = cy + dy;
        if (y < 0 || y >= w.height) continue;
        for (let dx = low; dx <= high; dx++) {
            const x = cx + dx;
            if (x < 0 || x >= w.width) continue;
            if (!inDab(n, dx, dy) || (gaps && w.rand() < gaps)) continue;
            const i = y * w.width + x;
            const now = w.cells[i], tone = w.shade[i], same = now === type && LIFE_RANGE[type] === 0;
            // Leave a particle alone that is as good as new.
            if (same && w.life[i] === LIFE_MIN[type] && Math.abs(w.temp[i] - START[type]) <= 0.5) continue;
            // Fire heats it instead, see World.torch, and sparks go into it.
            if ((state === STATE.FIRE || state === STATE.SPARK) && !OPEN[now]) continue;
            w.paint(i, x, y, type);
            if (same) w.shade[i] = tone; // or it would flicker under a brush that is held still
            if (falls) w.vy[i] = POUR_SPEED;
        }
    }
    w.markEdits();
}

// A line whose width changes smoothly from size0 to size1.
export function line(w, x0, y0, size0, x1, y1, size1, type) {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    if (steps === 0) return stamp(w, x1, y1, size1, type);
    for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        stamp(w, Math.round(x0 + (x1 - x0) * t), Math.round(y0 + (y1 - y0) * t), size0 + (size1 - size0) * t, type);
    }
}

export const canFill = (w, x, y, type) =>
    x >= 0 && x < w.width && y >= 0 && y < w.height && w.cells[y * w.width + x] !== type;

export function fill(w, x, y, type) {
    if (!canFill(w, x, y, type)) return;
    const { cells, width, height, visited, queue } = w;
    const target = cells[y * width + x];
    const mark = ++w.visitMark;
    let head = 0, tail = 0;
    const push = n => {
        if (cells[n] !== target || visited[n] === mark) return;
        visited[n] = mark;
        queue[tail++] = n;
    };
    push(y * width + x);
    while (head < tail) {
        const i = queue[head++];
        const cx = i % width, cy = (i / width) | 0;
        if (cy > 0) push(i - width);
        if (cy < height - 1) push(i + width);
        if (cx > 0) push(i - 1);
        if (cx < width - 1) push(i + 1);
        w.paint(i, cx, cy, type);
    }
    w.markEdits();
}

export function pick(w, x, y) {
    if (x < 0 || x >= w.width || y < 0 || y >= w.height) return null;
    return w.cells[y * w.width + x];
}

// What a cell is, how hot, and what the heat is doing to it. celsius is a whole number.
export function thermometer(w, x, y) {
    const type = pick(w, x, y);
    if (type === null) return null;
    const i = y * w.width + x, stored = w.temp[i], l = w.life[i];
    const state = BURNS[type] !== 0 && l > 0 ? 'burning'
        : POROUS[type] && isDamp(l) && stored >= DRIES_FROM ? 'drying'
        : stored > HIGH[type] ? (HIGH_TO[type] === TYPE.STEAM ? 'boiling' : 'melting')
        : stored < LOW[type] ? (LOW_TO[type] === TYPE.ICE ? 'freezing' : 'hardening')
        : POROUS[type] && l < 0 && type === DRY_AS[type] ? (isDamp(l) ? 'damp' : 'oily') // wet sand says so already
        : '';
    return { type, celsius: Math.round(w.seen(i)), state };
}
