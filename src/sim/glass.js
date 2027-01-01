// Glass breaks in one go: a crack runs through the pane and leaves sand behind.
// Lightning that strikes sand does the opposite, and leaves a tube of glass in it.

import { TYPE, OPEN, FLAME_MAX, STATE, STATE_OF } from '../elements.js';
import { DUST } from './flying.js';

const RUNS_ON = 0.82; // chance that a crack reaches the next cell

// Break the glass around a cell, at most `most` cells of it.
export function shatter(w, start, most) {
    const { cells, width, height, visited, queue } = w;
    if (cells[start] !== TYPE.GLASS) return;
    const mark = w.nextMark();
    let head = 0, tail = 0;
    const crack = n => {
        if (cells[n] !== TYPE.GLASS || visited[n] === mark || tail >= most) return;
        visited[n] = mark;
        if (n === start || w.rand() < RUNS_ON) queue[tail++] = n;
    };
    crack(start);
    while (head < tail) {
        const i = queue[head++], x = i % width, y = (i / width) | 0;
        if (y > 0) crack(i - width);
        if (y < height - 1) crack(i + width);
        if (x > 0) crack(i - 1);
        if (x < width - 1) crack(i + 1);
        const shade = w.shade[i];
        // Any hotter and the sand would melt back into glass.
        w.set(i, x, y, w.rand() < 0.65 ? TYPE.SAND : TYPE.EMPTY, Math.min(FLAME_MAX[TYPE.SAND], w.seen(i)));
        if (w.rand() < 0.35) {
            const angle = w.rand() * Math.PI * 2, speed = 0.5 + 1.5 * w.rand();
            w.flying.add(x + 0.5, y + 0.5, Math.cos(angle) * speed, Math.sin(angle) * speed, TYPE.GLASS | DUST, shade, 0, 12 + 20 * w.rand());
        }
    }
}

const LONG = [5, 11];      // cells of a tube down from where it starts
const BENDS = 0.45;        // chance per cell to go a little to one side
const FORKS = 0.16;        // chance per cell, and how long the fork is at most
const FORK_LONG = 5;
const MOST = 15;           // cells of all of it
const APART = 9;           // cells. Close to other glass there is no new tube, or a beach would turn into it.
const HOT = 300;           // degrees: still warm, but sand around it doesn't melt

// Only dry sand turns to glass, cell by cell, so nothing is made or lost. It goes on the way the
// lightning came, along ux, uy, but straight: fx, fy is a step on.
export function tube(w, i, ux = 0, uy = 1) {
    const { cells, life, width, height } = w, x = i % width, y = (i / width) | 0;
    const dry = (cx, cy) => cx >= 0 && cx < width && cy >= 0 && cy < height && cells[cy * width + cx] === TYPE.SAND && life[cy * width + cx] === 0 && w.vy[cy * width + cx] === 0;
    // Glass stays where it is, so in sand that still falls it would hang in the air.
    if (!dry(x, y)) return;
    for (let n = i + width; n < cells.length && STATE_OF[cells[n]] !== STATE.STATIC; n += width) if (OPEN[cells[n]] || w.vy[n] !== 0) return;
    for (let ny = Math.max(0, y - APART); ny <= Math.min(height - 1, y + APART); ny++) {
        for (let nx = Math.max(0, x - APART); nx <= Math.min(width - 1, x + APART); nx++) if (cells[ny * width + nx] === TYPE.GLASS) return;
    }
    let most = MOST;
    const fx = Math.abs(ux) > Math.abs(uy) ? Math.sign(ux) : 0, fy = fx === 0 ? Math.sign(uy) || 1 : 0, across = Math.abs(fy), along = Math.abs(fx);
    const grow = (cx, cy, side, left, forks) => {
        for (; left > 0 && most > 0; left--) {
            const n = cy * width + cx, sand = dry(cx, cy);
            if (!sand && (cx < 0 || cx >= width || cy < 0 || cy >= height || cells[n] !== TYPE.GLASS)) return; // it may cross its own fork
            if (sand) most--;
            if (sand) w.set(n, cx, cy, TYPE.GLASS, Math.max(HOT, Math.min(w.seen(n), FLAME_MAX[TYPE.SAND])));
            if (forks && w.rand() < FORKS) { const to = w.rand() < 0.5 ? -1 : 1; grow(cx + to * across + fx, cy + to * along + fy, to, 2 + w.rand() * (FORK_LONG - 1) | 0, false); }
            if (w.rand() < BENDS) {
                const to = side || (w.rand() < 0.5 ? -1 : 1);
                cx = Math.max(0, Math.min(width - 1, cx + to * across));
                cy = Math.max(0, Math.min(height - 1, cy + to * along));
            }
            cx += fx;
            cy += fy;
        }
    };
    grow(x, y, 0, LONG[0] + w.rand() * (LONG[1] - LONG[0] + 1) | 0, true);
}
