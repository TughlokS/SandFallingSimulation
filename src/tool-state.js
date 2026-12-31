// Which tool is in hand. Nothing in here touches the page, so it can be tested alone.

import { BY_KEY } from './elements.js';
import { canShoot } from './sim/jet.js';

// The one thing each tool can be set to. The sliders beside the tools, the right click
// panel and the keys all read this table.
const wide = v => `${v} wide`;
export const SETTINGS = {
    brush: { label: 'Brush size', min: 1, max: 50, start: 5, step: 1, says: wide },
    eraser: { label: 'Eraser size', min: 1, max: 50, start: 10, step: 1, says: wide },
    jet: { label: 'Jet spread', min: 0, max: 100, start: 50, step: 5,
        says: v => ({ 0: 'Thin line', 50: 'Normal', 100: 'Wide fan' })[v] ?? `${v}` }
};

// Materials that were only passed by, with the wheel for example, are not the last one used.
const PASSING_MS = 1000;

// How far the band has to be pulled for full force, in pixels.
export const NO_FORCE_PX = 8; // up to here the force is 0
const FULL_PULL = [72, 180];  // on the smallest and the largest screens
const MIN_PULL = 40;          // however little room there is
const EDGE = 6;               // the cursor doesn't have to touch the edge of the screen

const clamp = (v, low, high) => Math.max(low, Math.min(high, v));

// ux, uy is the way it is pulled, with length 1. Toward an edge that is close, the room
// that is left is enough.
export function fullPull(width, height, fromX, fromY, ux, uy) {
    const toEdge = (from, size, u) => u > 0 ? (size - from) / u : u < 0 ? from / -u : Infinity;
    const room = Math.min(toEdge(fromX, width, ux), toEdge(fromY, height, uy));
    return Math.min(clamp(Math.min(width, height) / 7, ...FULL_PULL), Math.max(MIN_PULL, room - EDGE));
}

export class ToolState {
    hand = 'brush';   // the tool chosen last, besides the jet
    jetPicked = false; // a switch of its own: it stays on while solid materials pass by
    jetHeld = false;   // the jet only for as long as Ctrl is down
    shooting = false;  // a shot keeps the jet until it ends, also without Ctrl
    element = 'sand';
    last = 'water';   // the material before it, which a double tap brings back
    chosenAt = -Infinity;
    stroke = null;    // what is being drawn right now; it keeps the tool it began with
    settings = Object.fromEntries(Object.entries(SETTINGS).map(([tool, { start }]) => [tool, start]));

    get jetOn() { return this.jetPicked || this.jetHeld || this.shooting; }

    // Worked out every time and never stored, so the jet can't end up holding something
    // that can't be shot. Solid materials are drawn with the brush meanwhile.
    get tool() {
        if (this.stroke) return this.stroke.tool;
        if (!this.jetOn) return this.hand;
        return canShoot(BY_KEY[this.element].id) ? 'jet' : 'brush';
    }

    // In cells. Undefined for the tools that have none.
    get size() { return this.tool === 'jet' ? undefined : this.settings[this.tool]; }

    setTool(tool) {
        this.jetPicked = tool === 'jet';
        if (!this.jetPicked) this.hand = tool;
    }

    change(tool, value) {
        const { min, max } = SETTINGS[tool];
        this.settings[tool] = clamp(value, min, max);
    }

    choose(element, now) {
        if (element === this.element) return;
        if (now - this.chosenAt > PASSING_MS) this.last = this.element;
        this.element = element;
        this.chosenAt = now;
    }

    // Back to the last material. Doing it again returns to this one.
    swap(now) {
        [this.element, this.last] = [this.last, this.element];
        this.chosenAt = now;
    }

    // A few steps up or down for the tool in hand.
    nudge(steps) {
        const { tool } = this;
        if (SETTINGS[tool]) this.change(tool, this.settings[tool] + steps * SETTINGS[tool].step);
    }
}
