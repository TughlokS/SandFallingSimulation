import { TYPE, STATE, STATE_OF } from '../elements.js';
import { CHUNK, CHUNK_BITS } from './world.js';
import { updatePowder } from './powder.js';
import { updateLiquid, updateLava, wakePoolEdges } from './liquid.js';
import { updateGas } from './gas.js';
import { updateFire, updateBurningWood } from './burning.js';
import { updateHotRock } from './heat.js';
import { updateNanobot } from './nanobot.js';

// Advance the world by one step. Rows run bottom to top so falling particles
// leave room for the ones above, and each row picks a random direction so
// nothing drifts to one side.
export function step(w) {
    const awake = w.nextAwake;
    w.nextAwake = w.awake;
    w.awake = awake;
    w.nextAwake.fill(0);
    w.moved.fill(0);

    const { cells, life, moved, width, height, chunksX } = w;
    for (let y = height - 1; y >= 0; y--) {
        const rowChunk = (y >> CHUNK_BITS) * chunksX;
        const row = y * width;
        const forward = w.rand() < 0.5;
        for (let k = 0; k < chunksX; k++) {
            const cx = forward ? k : chunksX - 1 - k;
            const c = rowChunk + cx;
            if (!awake[c]) continue;
            const x0 = cx * CHUNK, x1 = Math.min(width, x0 + CHUNK);
            const end = forward ? x1 : x0 - 1, dx = forward ? 1 : -1;
            for (let x = forward ? x0 : x1 - 1; x !== end; x += dx) {
                const i = row + x;
                const type = cells[i];
                if (type === TYPE.EMPTY || moved[i]) continue;
                switch (STATE_OF[type]) {
                    case STATE.STATIC:
                        if (life[i] > 0) {
                            if (type === TYPE.STONE) updateHotRock(w, i, x, y, c);
                            else if (type === TYPE.WOOD_OILED) updateBurningWood(w, i, x, y, c);
                        }
                        break;
                    case STATE.POWDER: updatePowder(w, i, x, y, c, type); break;
                    case STATE.LIQUID:
                        if (type === TYPE.LAVA) updateLava(w, i, x, y, c);
                        else if (type === TYPE.NANOBOT) updateNanobot(w, i, x, y, c);
                        else updateLiquid(w, i, x, y, c, type);
                        break;
                    case STATE.GAS: updateGas(w, i, x, y, c, type); break;
                    case STATE.FIRE: updateFire(w, i, x, y, c); break;
                }
            }
        }
    }
    if (++w.steps % 16 === 0 && w.liquidFlowed) {
        w.liquidFlowed = false;
        wakePoolEdges(w);
    }
    for (let c = 0; c < w.chunkCount; c++) {
        if (awake[c] || w.nextAwake[c]) w.redraw[c] = w.changed[c] = 1;
    }
}
