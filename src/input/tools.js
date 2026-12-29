// Drawing on the world: brush, eraser, lines, fill and picking.

import { TYPE, BY_ID, STATE, STATE_OF, LAVA_MAX_HEAT } from '../elements.js';

const POUR_SPEED = 16; // particles leave the brush already falling, like from a jug
const LOOSE_GAPS = 0.1; // share of cells left out so poured particles look natural

// Paint a circle exactly `size` cells wide.
export function stamp(w, cx, cy, size, type) {
    const n = Math.max(1, Math.round(size));
    const low = -((n - 1) >> 1), high = n >> 1;
    const offset = n % 2 === 0 ? 0.5 : 0;
    const r2 = n * n / 4 - 0.25;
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
            const ox = dx - offset, oy = dy - offset;
            if (ox * ox + oy * oy > r2 || (gaps && w.rand() < gaps)) continue;
            const i = y * w.width + x;
            const now = w.cells[i];
            if (now === type && !BY_ID[type].life && w.life[i] === 0) continue;
            if (type === TYPE.FIRE) {
                if (now === TYPE.STONE || now === TYPE.GRAVEL) continue; // fireproof
                if (now === TYPE.LAVA) {
                    w.life[i] = Math.max(w.life[i], Math.min(LAVA_MAX_HEAT, w.life[i] + 200));
                    w.wake(x, y);
                    continue;
                }
            }
            w.paint(i, x, y, type);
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
