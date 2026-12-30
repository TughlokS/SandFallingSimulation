// Heat. Every particle has a temperature and passes heat on to the ones it touches.
// How much, and what it takes to change them, comes from the heat rows in elements.js.
//
// Only warm chunks are visited, 30 times a second each. Every tick takes a quarter
// of them, so the work is spread out.

import { TYPE, AMBIENT, CAP, LOW, HIGH, FLAME_MAX } from '../elements.js';
import { CHUNK } from './world.js';

const SETTLED = 0.5;       // degrees from room temperature that no longer matter
const GLOWS = 430;         // from here on the picture changes with the temperature
const SAVE_EVERY = 8;      // passes between two copies for the history
const FLAME_COST = 0.2;    // life a flame loses per joule it gives away
const STEAM_COST = 0.35;
const STEAM_STOPS = 95;    // steam gives no heat to anything warmer
const STEAM_MOST = 20;     // joules

// One tick of heat.
export function heatPass(w) {
    const { warm, chunksX, chunkCount } = w, { every } = w.heatRates;
    const tick = w.heatTick++ / every;
    if (tick % 1 !== 0) return;
    const group = tick & 3, pass = tick >> 2;
    for (let c = 0; c < chunkCount; c++) {
        if (warm[c] === 0) continue;
        const cx = c % chunksX, cy = (c / chunksX) | 0;
        if (((cx & 1) | (cy & 1) << 1) !== group) continue;
        conduct(w, c, cx, cy, (pass & 1) === 0);
        if (pass % SAVE_EVERY === 0) w.changed[c] = 1;
    }
}

// Passes go left and right in turn, or heat would spread faster to one side.
function conduct(w, c, cx, cy, leftward) {
    const { cells, temp, life, width, height, heatRates } = w;
    const { pair, limit, air, leak, flame, steam } = heatRates;
    const x0 = cx * CHUNK, y0 = cy * CHUNK, x1 = Math.min(width, x0 + CHUNK), y1 = Math.min(height, y0 + CHUNK);
    // The next chunk may be at rest. Nothing flows into it until something near it is warm.
    const coldX = cx < w.chunksX - 1 && w.warm[c + 1] === 0 ? x1 - 1 : -1;
    const coldY = cy < w.chunksY - 1 && w.warm[c + w.chunksX] === 0 ? y1 - 1 : -1;
    let most = 0, edges = 0;
    for (let y = y0; y < y1; y++) for (let k = x0; k < x1; k++) {
        const x = leftward ? x0 + x1 - 1 - k : k, i = y * width + x;
        const a = cells[i], stored = temp[i];
        let off = stored - AMBIENT;
        if (CAP[a] !== 0) {
            const t = stored < LOW[a] ? LOW[a] : stored > HIGH[a] ? HIGH[a] : stored;
            let q = leak[a] * (AMBIENT - t), open = 0;
            for (let side = 0; side < 4; side++) {
                let n;
                if (side === 0) { if (x === width - 1) continue; n = i + 1; }
                else if (side === 1) { if (y === height - 1) continue; n = i + width; }
                else if (side === 2) { if (x === 0) continue; n = i - 1; }
                else { if (y === 0) { open++; continue; } n = i - width; }
                const b = cells[n];
                if (CAP[b] !== 0) {
                    if (side > 1) continue; // that particle works this pair out
                    if (side === 0 ? x === coldX : y === coldY) continue;
                    const near = temp[n], tn = near < LOW[b] ? LOW[b] : near > HIGH[b] ? HIGH[b] : near;
                    if (tn === t) continue;
                    const both = a << 5 | b, most = limit[both];
                    let f = pair[both] * (tn - t);
                    if (f > most) f = most; else if (f < -most) f = -most;
                    q += f;
                    temp[n] = near - f / CAP[b];
                } else if (b === TYPE.FIRE) {
                    if (t < FLAME_MAX[a]) q += spend(life, n, flame * (temp[n] - t), FLAME_COST);
                } else if (b === TYPE.STEAM) {
                    if (t < STEAM_STOPS) q += spend(life, n, Math.min(STEAM_MOST, steam * (temp[n] - t)), STEAM_COST);
                } else open++;
            }
            if (open > 0) {
                const glow = t > 0 ? t / 600 : 0; // hot things also lose heat as light
                q -= open * air[a] * (t - AMBIENT) * (1 + glow * glow);
            }
            const now = stored + q / CAP[a];
            temp[i] = now;
            off = now - AMBIENT;
        }
        if (off < 0) off = -off;
        if (off <= SETTLED) continue;
        if (off > most) most = off;
        if (x === x0) edges |= 1;
        if (x === x1 - 1) edges |= 2;
        if (y === y0) edges |= 4;
        if (y === y1 - 1) edges |= 8;
    }
    if (most > GLOWS - AMBIENT) w.redraw[c] = 1;
    if (edges & 1 && cx > 0) ask(w, c - 1);
    if (edges & 2 && cx < w.chunksX - 1) ask(w, c + 1);
    if (edges & 4 && cy > 0) ask(w, c - w.chunksX);
    if (edges & 8 && cy < w.chunksY - 1) ask(w, c + w.chunksX);
    if (most === 0 && w.asked[c] === 0) {
        for (let y = y0; y < y1; y++) temp.fill(AMBIENT, y * width + x0, y * width + x1);
        w.warm[c] = 0;
    }
    w.asked[c] = 0;
}

// A flame or a puff of steam that gives heat away gets shorter by it.
function spend(life, n, joules, cost) {
    life[n] = Math.max(1, life[n] - joules * cost);
    return joules;
}

function ask(w, c) { w.warm[c] = w.asked[c] = 1; }
