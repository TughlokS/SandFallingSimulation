// Heat in stone and gravel. Heat only passes between touching cells, and a cell
// can only be warmed to 90% of its hottest neighbor, so it always fades away
// once the source is gone. No searching is needed.

import { TYPE, MELT_HEAT } from '../elements.js';

export const HOT_LAVA = 450; // lava cooler than this no longer heats stone
const WATER_COOLING = 8;
const LAVA_TO_ROCK = 3; // rock gets up to a third as hot as the lava, so only fresh lava melts it

const isRock = t => t === TYPE.STONE || t === TYPE.GRAVEL;

// Start heating a cold rock cell next to something hot. Cold rock is skipped by
// the main loop, so hot things have to wake it.
export function warm(w, n, nx, ny) {
    if (w.life[n] === 0 && isRock(w.cells[n])) {
        w.life[n] = 1;
        w.wake(nx, ny);
    }
}

export function warmAround(w, i, x, y) {
    if (y > 0) warm(w, i - w.width, x, y - 1);
    if (y < w.height - 1) warm(w, i + w.width, x, y + 1);
    if (x > 0) warm(w, i - 1, x - 1, y);
    if (x < w.width - 1) warm(w, i + 1, x + 1, y);
}

// Runs for rock with heat in it. Returns true if the cell melted.
export function updateHotRock(w, i, x, y, c) {
    const { cells, life, width } = w;
    const heat = life[i];
    let direct = false, cold = false, hottest = 0, water = 0;

    for (let k = 0; k < 4; k++) {
        let n;
        if (k === 0) { if (y === 0) continue; n = i - width; }
        else if (k === 1) { if (y === w.height - 1) continue; n = i + width; }
        else if (k === 2) { if (x === 0) continue; n = i - 1; }
        else { if (x === width - 1) continue; n = i + 1; }
        const t = cells[n], l = life[n];
        if (t === TYPE.STONE || t === TYPE.GRAVEL) {
            if (l > hottest) hottest = l;
            else if (l === 0) cold = true;
        } else if (t === TYPE.LAVA) {
            if (l >= HOT_LAVA && l > (heat + 5) * LAVA_TO_ROCK) direct = true;
        } else if (t === TYPE.WATER) water++;
        else if (t === TYPE.FIRE || (l > 0 && (t === TYPE.OIL || t === TYPE.WOOD_OILED))) direct = true;
    }

    const gravel = cells[i] === TYPE.GRAVEL; // gravel heats 50% faster
    const heating = direct || hottest * 0.9 > heat + 5;
    let next = heat - water * WATER_COOLING;
    if (direct) next += gravel ? 6 : 4;
    else if (heating) { if (w.rand() < (gravel ? 0.75 : 0.5)) next++; }
    else next -= w.rand() < 0.5 ? 1 : 2;

    if (next > MELT_HEAT) {
        w.set(i, x, y, TYPE.LAVA);
        life[i] = 500; // cooler than fresh lava, so melting cannot spread forever
        return true;
    }
    life[i] = next > 0 ? next : 0;
    w.nextAwake[c] = 1;

    if (cold && next > 12) warmAround(w, i, x, y);
    if (heating && next > 100 && y > 0 && cells[i - width] === TYPE.EMPTY && w.rand() < 0.005) {
        w.set(i - width, x, y - 1, TYPE.SMOKE);
    }
    return false;
}
