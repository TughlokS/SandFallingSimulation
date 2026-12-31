// Explosions. Loose things are thrown away from the middle, the rest burns or breaks.

import { TYPE, STATE, STATE_OF, OPEN, CAP, HARD } from '../elements.js';
import { light } from './burning.js';
import { shatter } from './glass.js';

const NO_LIMIT = 1200;  // ticks
const BLAST_HEAT = 300; // joules at the middle
const UNBROKEN = 100;   // things as hard as this only get hot

// Send a particle flying away from a point. Returns false if it has to stay.
export function fling(w, i, x, y, cx, cy, speed) {
    const type = w.cells[i], f = w.flying;
    if (f.full || STATE_OF[type] === STATE.STATIC || OPEN[type]) return false;
    const dx = x - cx + w.rand() - 0.5, dy = y - cy + w.rand() - 0.5, d = Math.hypot(dx, dy) || 1;
    const v = speed * (0.35 + 0.65 * w.rand());
    // Another core may have taken the last place just now.
    if (f.add(x + 0.5, y + 0.5, dx / d * v, dy / d * v - speed * 0.3, type, w.shade[i], w.life[i], NO_LIMIT, w.temp[i]) < 0) return false;
    w.set(i, x, y, TYPE.EMPTY);
    return true;
}

function eachInside(w, cx, cy, radius, visit) {
    const r2 = radius * radius;
    for (let y = Math.max(0, cy - radius); y <= Math.min(w.height - 1, cy + radius); y++) {
        for (let x = Math.max(0, cx - radius); x <= Math.min(w.width - 1, cx + radius); x++) {
            const d2 = (x - cx) ** 2 + (y - cy) ** 2;
            if (d2 <= r2) visit(y * w.width + x, x, y, d2 / (r2 || 1));
        }
    }
}

// A nano bot blowing up. Bots nearby are lit by it, so a swarm goes off in a chain.
export function explode(w, cx, cy, radius) {
    eachInside(w, cx, cy, radius + 2, (i, x, y) => {
        if (w.cells[i] === TYPE.GLASS && w.rand() < 0.4) shatter(w, i, 25);
    });
    eachInside(w, cx, cy, radius, (i, x, y, far) => {
        const t = w.cells[i], r = w.rand();
        if (STATE_OF[t] === STATE.STATIC) { w.temp[i] += BLAST_HEAT * (1 - far) / CAP[t]; w.markWarm(x, y); }
        if (t === TYPE.NANOBOT) arm(w, i, x, y);
        else if (OPEN[t]) { if (r < 0.7) w.set(i, x, y, r < 0.55 ? TYPE.FIRE : TYPE.SMOKE); }
        else if (HARD[t] >= UNBROKEN) return;
        else if (t === TYPE.STONE) { if (far < 0.4 && r < 0.3) w.set(i, x, y, TYPE.GRAVEL); }
        else if (t === TYPE.WOOD || t === TYPE.WOOD_OILED) { if (r < 0.35) w.set(i, x, y, TYPE.FIRE); else light(w, i, x, y); }
        else if (t === TYPE.ICE) { if (r < 0.35) w.set(i, x, y, TYPE.STEAM); }
        else if (r > 0.6 || !fling(w, i, x, y, cx, cy, 1.5 + radius * 0.35)) w.set(i, x, y, r > 0.85 ? TYPE.EMPTY : TYPE.FIRE);
    });
}

// Start a nano bot's fuse: its life counts up to 0, then it explodes.
export function arm(w, i, x, y) {
    if (w.life[i] < 0) return;
    w.life[i] = -1 - Math.floor(w.rand() * 8);
    w.wake(x, y);
}

// Water that hits burning oil flashes to steam and throws the oil around.
export function fireball(w, cx, cy) {
    eachInside(w, cx, cy, 3 + Math.floor(w.rand() * 4), (i, x, y) => {
        const t = w.cells[i], r = w.rand();
        if (t === TYPE.EMPTY || t === TYPE.SMOKE || t === TYPE.STEAM) { if (r < 0.75) w.set(i, x, y, TYPE.FIRE); }
        else if (t === TYPE.WATER) { if (r < 0.5) w.set(i, x, y, TYPE.STEAM); }
        else if (t === TYPE.OIL) {
            light(w, i, x, y);
            if (r < 0.35) fling(w, i, x, y, cx, cy + 3, 3.4);
        }
    });
}
