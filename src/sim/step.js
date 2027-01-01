import { TYPE, STATE, STATE_OF, OPEN, DENSITY } from '../elements.js';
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
    w.hasCharge = w.litCount > 0;
    const awake = w.nextAwake;
    w.nextAwake = w.awake;
    w.awake = awake;
    w.nextAwake.fill(0);
    w.moved.fill(0);

    let crew = null;
    if (w.crew !== null) {
        let busy = 0;
        for (let c = 0; c < w.chunkCount; c++) if (awake[c]) busy++;
        if (w.crew.pays(busy)) crew = w.crew;
    }
    if (crew !== null) crew.sweep();
    else {
        prepare(w, 0, w.chunkCount);
        sweep(w, w.height - 1, 0, 0, w.width);
        if (w.sinkAt > 0) sinkOn(w, 0, w.sinkAt);
        w.sinkAt = 0;
    }
    if (++w.steps % 16 === 0 && w.liquidFlowed) {
        w.liquidFlowed = false;
        if (crew !== null) crew.wakePoolEdges(); else wakePoolEdges(w);
    }
    for (let t = 0; t < ticks; t++) { heatPass(w); seep(w); }
    for (let c = 0; c < w.chunkCount; c++) {
        if (awake[c] === 1 || w.nextAwake[c]) w.redraw[c] = w.changed[c] = w.seeping[c] = 1;
        // Reactions were skipped, so nothing may fall asleep yet.
        if (awake[c] === 1 && !w.reacting) w.nextAwake[c] = 1;
        if (awake[c] === DOZES) w.redraw[c] = 1; // it still shimmers
    }
}

// The chunks from c0 up to c1, before anything in them moves.
export function prepare(w, c0, c1) {
    const { awake, kinds } = w, counted = w.reacting ? REACTING : GASES;
    for (let c = c0; c < c1; c++) {
        if (awake[c]) { if (kinds[c] & counted) w.takeStock(c); }
        else if (kinds[c] & POOLS) awake[c] = DOZES;
    }
}

// Move everything in the rows from `bottom` up to `top`, and there in the columns from `from` up to
// `to`. way: 1 goes to the right, -1 to the left, and 0 lets chance decide for every row. All rows
// in one call are a tenth faster than a call for each.
export function sweep(w, bottom, top, from, to, way = 0) {
    const { cells, life, moved, awake, nextAwake, width, chunksX, reacting } = w;
    const first = from >>> CHUNK_BITS, last = (to - 1) >>> CHUNK_BITS;
    for (let y = bottom; y >= top; y--) {
        const forward = way === 0 ? w.rand() < 0.5 : way > 0;
        const rowChunk = (y >> CHUNK_BITS) * chunksX, row = y * width;
        for (let k = first; k <= last; k++) {
            const cx = forward ? k : first + last - k;
            const c = rowChunk + cx;
            if (awake[c] === 0 || (awake[c] === DOZES && nextAwake[c] === 0)) continue;
            const x0 = cx === first ? from : cx * CHUNK, x1 = cx === last ? to : cx * CHUNK + CHUNK;
            const end = forward ? x1 : x0 - 1, dx = forward ? 1 : -1;
            for (let x = forward ? x0 : x1 - 1; x !== end; x += dx) {
                const i = row + x;
                const type = cells[i];
                if (type === TYPE.EMPTY || moved[i]) continue;
                switch (STATE_OF[type]) {
                    case STATE.STATIC:
                        if (life[i] > 0 && reacting) updateBurningWood(w, i, x, y, c);
                        break;
                    case STATE.POWDER: updatePowder(w, i, x, y, c, type); break;
                    case STATE.LIQUID:
                        if (type === TYPE.LAVA || type === TYPE.MOLTEN_METAL) updateLava(w, i, x, y, c, type);
                        else if (type === TYPE.NANOBOT) { if (reacting) updateNanobot(w, i, x, y, c); }
                        else if (type === TYPE.SLUDGE) updateSludge(w, i, x, y, c);
                        else updateLiquid(w, i, x, y, c, type);
                        break;
                    case STATE.GAS: updateGas(w, i, x, y, c, type); break;
                    case STATE.FIRE: updateFire(w, i, x, y, c); break;
                    case STATE.LIGHT: w.set(i, x, y, TYPE.EMPTY); break; // it never stays, see light.js
                    case STATE.SPARK: updateSpark(w, i, x, y, c); break;
                }
            }
        }
    }
}

// Can the row be cut here, before column x? Its two parts are then moved by two cores, one after the
// other. In one go, everything goes left to right or right to left, and that matters wherever two
// grains want the same gap: the one straight above it never gets it first. So a row is only cut
// where nobody competes, and not between liquid that pushes liquid.
export function canCut(w, x, y) {
    const { cells, vx, width } = w, i = y * width + x;
    if (STATE_OF[cells[i]] === STATE.LIQUID && STATE_OF[cells[i - 1]] === STATE.LIQUID && (vx[i] !== 0 || vx[i - 1] !== 0)) return false;
    return y === w.height - 1 || (!isWanted(w, x - 1, i - 1) && !isWanted(w, x, i));
}

// Do two of the three cells above this one want to go there?
function isWanted(w, x, i) {
    const { cells, width } = w, under = cells[i + width];
    if (!OPEN[under] && STATE_OF[under] !== STATE.LIQUID) return false;
    let want = 0;
    for (let n = x > 0 ? i - 1 : i, end = x < width - 1 ? i + 1 : i; n <= end; n++) {
        const type = cells[n], state = STATE_OF[type];
        if ((state === STATE.POWDER || state === STATE.LIQUID) && w.moved[n] === 0 && DENSITY[type] > DENSITY[under]) want++;
    }
    return want > 1;
}

// The second tick for everything that is sinking, from the bottom up again. See sinksOn in motion.js.
// They are in World.sinking, in the places from first up to end.
export function sinkOn(w, first, end) {
    const { cells, sinking, width, reacting } = w;
    w.ticks = 1;
    w.reacting = false;
    for (let k = first; k < end; k++) {
        const i = sinking[k] >> 5, type = sinking[k] & 31;
        if (cells[i] !== type) continue; // something else pushed it away
        const x = i % width, y = (i / width) | 0, c = (y >> CHUNK_BITS) * w.chunksX + (x >> CHUNK_BITS);
        if (STATE_OF[type] === STATE.POWDER) updatePowder(w, i, x, y, c, type);
        else if (type === TYPE.LAVA || type === TYPE.MOLTEN_METAL) updateLava(w, i, x, y, c, type);
        else if (type === TYPE.SLUDGE) updateSludge(w, i, x, y, c);
        else flow(w, i, x, y, c, type);
    }
    w.ticks = 2;
    w.reacting = reacting;
}
