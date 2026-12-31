import { TYPE, STATE, STATE_OF } from '../elements.js';
import { CHUNK, CHUNK_BITS } from './world.js';
import { updatePowder } from './powder.js';
import { updateLiquid, updateLava, flow, wakePoolEdges } from './liquid.js';
import { updateGas } from './gas.js';
import { updateFire, updateBurningWood } from './burning.js';
import { updateNanobot } from './nanobot.js';
import { updateSludge } from './mud.js';
import { fly } from './flight.js';
import { runCharge, updateSpark } from './electric.js';
import { heatPass } from './thermal.js';
import { seep } from './soak.js';

// Chunks with these forget what is gone before every step, because it matters there.
const POOLS = 1 << TYPE.LAVA | 1 << TYPE.MOLTEN_METAL;
const GASES = STATE_OF.reduce((all, state, type) => state === STATE.GAS ? all | 1 << type : all, 0);
const REACTING = POOLS | GASES | 1 << TYPE.NANOBOT; // the others are only looked at in steps with reactions

// In World.awake, for a pool with nothing to do. When something wakes it, it goes on in that
// same step, so a deep pool doesn't start to flow one chunk after the other.
const DOZES = 2;

// Advance the world by one step. Rows run bottom to top so falling particles
// leave room for the ones above, and each row picks a random direction so
// nothing drifts to one side.
//
// A step covers one tick (1/120 s) or, on slow devices, two at once. Reactions
// such as burning and melting always run 60 times a second.
export function step(w, ticks = 1) {
    w.ticks = ticks;
    w.reacting = ticks === 2 || (w.steps & 1) === 0;
    for (let t = 0; t < ticks; t++) { fly(w); runCharge(w); }
    const awake = w.nextAwake;
    w.nextAwake = w.awake;
    w.awake = awake;
    w.nextAwake.fill(0);
    w.moved.fill(0);

    const { cells, life, moved, kinds, nextAwake, width, height, chunksX } = w;
    const counted = w.reacting ? REACTING : GASES;
    for (let c = 0; c < w.chunkCount; c++) {
        if (awake[c]) { if (kinds[c] & counted) w.takeStock(c); }
        else if (kinds[c] & POOLS) awake[c] = DOZES;
    }
    for (let y = height - 1; y >= 0; y--) {
        const rowChunk = (y >> CHUNK_BITS) * chunksX;
        const row = y * width;
        const forward = w.rand() < 0.5;
        for (let k = 0; k < chunksX; k++) {
            const cx = forward ? k : chunksX - 1 - k;
            const c = rowChunk + cx;
            if (awake[c] === 0 || (awake[c] === DOZES && nextAwake[c] === 0)) continue;
            const x0 = cx * CHUNK, x1 = Math.min(width, x0 + CHUNK);
            const end = forward ? x1 : x0 - 1, dx = forward ? 1 : -1;
            for (let x = forward ? x0 : x1 - 1; x !== end; x += dx) {
                const i = row + x;
                const type = cells[i];
                if (type === TYPE.EMPTY || moved[i]) continue;
                switch (STATE_OF[type]) {
                    case STATE.STATIC:
                        if (life[i] > 0 && w.reacting) updateBurningWood(w, i, x, y, c);
                        break;
                    case STATE.POWDER: updatePowder(w, i, x, y, c, type); break;
                    case STATE.LIQUID:
                        if (type === TYPE.LAVA || type === TYPE.MOLTEN_METAL) updateLava(w, i, x, y, c, type);
                        else if (type === TYPE.NANOBOT) { if (w.reacting) updateNanobot(w, i, x, y, c); }
                        else if (type === TYPE.SLUDGE) updateSludge(w, i, x, y, c);
                        else updateLiquid(w, i, x, y, c, type);
                        break;
                    case STATE.GAS: updateGas(w, i, x, y, c, type); break;
                    case STATE.FIRE: updateFire(w, i, x, y, c); break;
                    case STATE.SPARK: updateSpark(w, i, x, y, c); break;
                }
            }
        }
    }
    if (w.sinking.length > 0) sinkOn(w);
    if (++w.steps % 16 === 0 && w.liquidFlowed) {
        w.liquidFlowed = false;
        wakePoolEdges(w);
    }
    for (let t = 0; t < ticks; t++) { heatPass(w); seep(w); }
    for (let c = 0; c < w.chunkCount; c++) {
        if (awake[c] === 1 || w.nextAwake[c]) w.redraw[c] = w.changed[c] = w.seeping[c] = 1;
        // Reactions were skipped, so nothing may fall asleep yet.
        if (awake[c] === 1 && !w.reacting) w.nextAwake[c] = 1;
        if (awake[c] === DOZES) w.redraw[c] = 1; // it still shimmers
    }
}

// The second tick for everything that is sinking, from the bottom up again. See sinksOn in motion.js.
function sinkOn(w) {
    const { cells, sinking, width, reacting } = w;
    w.ticks = 1;
    w.reacting = false;
    for (let k = 0; k < sinking.length; k++) {
        const i = sinking[k] >> 5, type = sinking[k] & 31;
        if (cells[i] !== type) continue; // something else pushed it away
        const x = i % width, y = (i / width) | 0, c = (y >> CHUNK_BITS) * w.chunksX + (x >> CHUNK_BITS);
        if (STATE_OF[type] === STATE.POWDER) updatePowder(w, i, x, y, c, type);
        else if (type === TYPE.LAVA || type === TYPE.MOLTEN_METAL) updateLava(w, i, x, y, c, type);
        else if (type === TYPE.SLUDGE) updateSludge(w, i, x, y, c);
        else flow(w, i, x, y, c, type);
    }
    sinking.length = 0;
    w.ticks = 2;
    w.reacting = reacting;
}
