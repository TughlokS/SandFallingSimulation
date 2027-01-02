// Undo and redo. Each entry is the whole scene as it was just before an action,
// so clearing, erasing and drawing over things can all be taken back. Entries share the
// chunks that did not change between them, see World.snapshot.

import { OUTSIDE_BYTES } from '../sim/outside.js';

const MAX_ENTRIES = 100;
const MAX_BYTES = 64 * 1024 * 1024;
// The particles an entry holds that the one after it doesn't share: what dropping it frees.
// The bits for where they are come on top, at most 128 bytes a chunk.
function bytes({ chunks, flying, outside }, next) {
    let total = flying?.byteLength ?? 0;
    for (let c = 0; c < chunks.length; c++) if (chunks[c] !== null && chunks[c] !== next?.chunks[c]) total += chunks[c][0] * 6;
    for (const [key, chunk] of outside.chunks) if (next?.outside.chunks.get(key) !== chunk) total += OUTSIDE_BYTES;
    return total;
}

export class UndoHistory {
    constructor(world) {
        this.world = world;
        this.past = [];
        this.future = [];
    }

    // Call this before changing the world.
    record() {
        this.past.push(this.world.snapshot());
        this.future.length = 0;
        let total = this.past.reduce((sum, s, k) => sum + bytes(s, this.past[k + 1]), 0);
        while (this.past.length > 1 && (this.past.length > MAX_ENTRIES || total > MAX_BYTES)) total -= bytes(this.past.shift(), this.past[0]);
    }

    // Both return the scene that is back, or null. The window is where it was then.
    undo() { return this.swap(this.past, this.future); }
    redo() { return this.swap(this.future, this.past); }

    swap(from, to) {
        if (from.length === 0) return null;
        to.push(this.world.snapshot());
        const snap = from.pop();
        this.world.restore(snap);
        return snap;
    }

    get canUndo() { return this.past.length > 0; }
    get canRedo() { return this.future.length > 0; }
}
