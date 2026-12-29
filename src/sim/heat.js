// Heat in stone, gravel and glass. Heat only passes between touching cells, and a
// cell can only be warmed to 90% of its hottest neighbor, so it always fades away
// once the source is gone. No searching is needed.
//
// Rock that glows sets fire to wood and oil, and boils water.

import { TYPE, ROCK, MELT_HEAT } from '../elements.js';
import { light } from './burning.js';
import { boilAcid } from './acid.js';
import { shatter } from './glass.js';

export const HOT_LAVA = 450; // lava cooler than this no longer heats stone
const LAVA_TO_ROCK = 3; // rock gets up to a third as hot as the lava, so only fresh lava melts it
// A flame on one side makes rock glow. It takes fire on three sides to melt it.
const FLAME_LIMIT = [0, 310, 370, 1e4, 1e4];
const BOILS = 90;       // rock hotter than this boils water
const LIGHTS = 190;     // and hotter than this it sets fire to things
const CRACKS = 250;     // stone this hot can crack when water hits it
export const GLASS_CRACKS = 100; // hot glass shatters when water hits it
const MELTS_SAND = 170; // glass this hot melts the sand next to it

// Start heating a cold rock cell next to something hot. Cold rock is skipped by
// the main loop, so hot things have to wake it.
export function warm(w, n, nx, ny) {
    if (w.life[n] === 0 && ROCK[w.cells[n]]) {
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

// Runs for rock with heat in it. Returns true if the cell melted or broke.
export function updateHotRock(w, i, x, y, c) {
    const { cells, life, width } = w;
    const heat = life[i], type = cells[i];
    let lava = false, cold = false, hottest = 0, water = 0, flames = 0, spent = 0;

    for (let k = 0; k < 4; k++) {
        let n, nx = x, ny = y;
        if (k === 0) { if (y === 0) continue; n = i - width; ny--; }
        else if (k === 1) { if (y === w.height - 1) continue; n = i + width; ny++; }
        else if (k === 2) { if (x === 0) continue; n = i - 1; nx--; }
        else { if (x === width - 1) continue; n = i + 1; nx++; }
        const t = cells[n], l = life[n];
        if (ROCK[t]) {
            if (l > hottest) hottest = l;
            else if (l === 0) cold = true;
        } else if (t === TYPE.LAVA) {
            if (l >= HOT_LAVA && l > (heat + 5) * LAVA_TO_ROCK) lava = true;
        } else if (t === TYPE.WATER || t === TYPE.ACID) {
            water++;
            if (heat > BOILS && w.rand() < heat * 0.0006) {
                if (t === TYPE.WATER) w.set(n, nx, ny, TYPE.STEAM);
                else boilAcid(w, n, nx, ny);
                spent += 35;
            }
        } else if (t === TYPE.FIRE) flames++;
        else if (t === TYPE.OIL || t === TYPE.WOOD || t === TYPE.WOOD_OILED) {
            if (l > 0) flames++;
            else if (heat > LIGHTS && w.rand() < heat * 0.00008) light(w, n, nx, ny, true);
        } else if ((t === TYPE.WET_SAND || t === TYPE.SLUDGE) && heat > BOILS && w.rand() < 0.03) {
            dryOut(w, n, nx, ny);
            spent += 25;
        } else if (t === TYPE.SAND && type === TYPE.GLASS && heat > MELTS_SAND && w.rand() < 0.015) {
            w.set(n, nx, ny, TYPE.GLASS);
            life[n] = heat * 0.7;
            spent += 50;
        }
    }

    if (spent > 0 && water > 0) {
        if (type === TYPE.GLASS && heat > GLASS_CRACKS && w.rand() < 0.3) { shatter(w, i, 40); return true; }
        if (type === TYPE.STONE && heat > CRACKS && w.rand() < 0.08) {
            w.set(i, x, y, TYPE.GRAVEL);
            life[i] = heat - spent;
            return true;
        }
    }

    const gravel = type === TYPE.GRAVEL; // gravel heats 50% faster
    const heating = lava || (flames > 0 && heat < FLAME_LIMIT[flames]);
    const warming = !heating && hottest * 0.9 > heat + 5;
    let next = heat - spent;
    if (water > 0 && (heat > BOILS || w.rand() < 0.4)) next -= heat > BOILS ? water * 2 : 1;
    if (heating) next += gravel ? 6 : 4;
    else if (warming) { if (w.rand() < (gravel ? 0.75 : 0.5)) next++; }
    else if (flames === 0) next -= w.rand() < 0.5 ? 1 : 2;

    if (next > MELT_HEAT) {
        w.set(i, x, y, TYPE.LAVA);
        life[i] = 500; // cooler than fresh lava, so melting cannot spread forever
        return true;
    }
    life[i] = next > 0 ? next : 0;
    w.nextAwake[c] = 1;

    if (cold && next > 12) warmAround(w, i, x, y);
    if ((heating || warming) && next > 100 && y > 0 && cells[i - width] === TYPE.EMPTY && w.rand() < 0.003) {
        w.set(i - width, x, y - 1, TYPE.SMOKE);
    }
    return false;
}

// Heat drives the water out of wet sand and sludge.
export function dryOut(w, n, x, y) {
    w.set(n, x, y, w.cells[n] === TYPE.SLUDGE ? TYPE.ASH : TYPE.SAND);
    vent(w, n, x, y);
}

// A puff of steam next to a cell, if there is room.
export function vent(w, n, x, y) {
    const { cells, width } = w;
    if (y > 0 && cells[n - width] === TYPE.EMPTY) w.set(n - width, x, y - 1, TYPE.STEAM);
    else if (x > 0 && cells[n - 1] === TYPE.EMPTY) w.set(n - 1, x - 1, y, TYPE.STEAM);
    else if (x < width - 1 && cells[n + 1] === TYPE.EMPTY) w.set(n + 1, x + 1, y, TYPE.STEAM);
}
