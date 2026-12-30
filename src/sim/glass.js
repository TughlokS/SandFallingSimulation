// Glass breaks in one go: a crack runs through the pane and leaves sand behind.

import { TYPE, FLAME_MAX } from '../elements.js';
import { DUST } from './flying.js';

const RUNS_ON = 0.82; // chance that a crack reaches the next cell

// Break the glass around a cell, at most `most` cells of it.
export function shatter(w, start, most) {
    const { cells, width, height, visited, queue } = w;
    if (cells[start] !== TYPE.GLASS) return;
    const mark = ++w.visitMark;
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
