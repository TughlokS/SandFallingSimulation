// Undo and redo. Each entry is the whole scene as it was just before an action,
// so clearing, erasing and drawing over things can all be taken back.

const MAX_ENTRIES = 100;
const MAX_BYTES = 64 * 1024 * 1024;
const bytes = s => s.data.byteLength + s.temps.byteLength + s.runs.byteLength + (s.flying?.byteLength ?? 0);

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
        let total = this.past.reduce((sum, s) => sum + bytes(s), 0);
        while (this.past.length > 1 && (this.past.length > MAX_ENTRIES || total > MAX_BYTES)) total -= bytes(this.past.shift());
    }

    undo() { return this.swap(this.past, this.future); }
    redo() { return this.swap(this.future, this.past); }

    swap(from, to) {
        if (from.length === 0) return false;
        to.push(this.world.snapshot());
        const snap = from.pop(), w = this.world;
        // Saved on a bigger screen: make room first, so nothing is cut off.
        if (snap.width > w.width || snap.height > w.height) {
            w.resize(Math.max(w.width, snap.width), Math.max(w.height, snap.height));
        }
        w.restore(snap);
        return true;
    }

    get canUndo() { return this.past.length > 0; }
    get canRedo() { return this.future.length > 0; }
}
