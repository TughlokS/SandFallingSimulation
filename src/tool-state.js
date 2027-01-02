// Which tool is in hand. Nothing in here touches the page, so it can be tested alone.

import { BY_KEY, MATERIALS, SHOWN } from './elements.js';
import { canShoot } from './sim/jet.js';

// The one thing each tool can be set to. The rulers beside the tools, the right click
// panel and the keys all read this table. short is for where there is little room. A curve
// above 1 gives small values more room on the ruler.
const wide = { min: 1, max: 50, step: 1, curve: 1.5, says: v => `${v} wide`, short: v => `${v}` };
export const SETTINGS = {
    brush: { label: 'Brush size', start: 5, ...wide },
    eraser: { label: 'Eraser size', start: 10, ...wide },
    jet: { label: 'Jet spread', min: 0, max: 100, start: 50, step: 5,
        says: v => ({ 0: 'Thin line', 50: 'Normal', 100: 'Wide fan' })[v] ?? `${v}`, short: v => `${v}` }
};
// In pixels, where 4 is called 1x. It belongs to the screen and not to a tool. Its ruler has a
// mark for every pixel, and a long one for every whole number.
export const CELL_SIZE = {
    label: 'Cell size', min: 2, max: 20, start: 4, step: 1, marks: 18, isLong: i => i % 4 === 2, travel: 190,
    says: v => `${v / 4}x cells`, short: v => `${v / 4}x`
};

// The key of what the wheel brings up after this one, or before it with a way of -1. What the
// library hides is passed over.
export function nextMaterial(key, way) {
    let at = MATERIALS.findIndex(m => m.key === key);
    do at = (at + way + MATERIALS.length) % MATERIALS.length; while (!SHOWN.includes(MATERIALS[at]));
    return MATERIALS[at].key;
}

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

// The force of a pull this long, and the pull for a force. full is the one for full force.
export const forceFor = (pull, full) => clamp((pull - NO_FORCE_PX) / (full - NO_FORCE_PX), 0, 1);
export const pullFor = (force, full) => NO_FORCE_PX + force * (full - NO_FORCE_PX);

export class ToolState {
    hand = 'brush';   // the tool chosen last, besides the jet
    jetPicked = false; // a switch of its own: it stays on while solid materials pass by
    jetHeld = false;   // the jet only for as long as Ctrl is down
    shooting = false;  // a shot keeps the jet until it ends, also without Ctrl
    element = 'sand';
    last = null;      // the material before it, which X or a double tap brings back. None at first
    chosenAt = -Infinity;
    told = false;     // that the material in hand can't be shot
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
        if (!this.jetOn) this.told = false;
        this.jetPicked = tool === 'jet';
        if (!this.jetPicked) this.hand = tool;
    }

    change(tool, value) {
        const { min, max } = SETTINGS[tool];
        this.settings[tool] = clamp(value, min, max);
    }

    // What was kept from the last visit. It may come from another version of the game.
    restore({ settings, element }) {
        for (const tool in SETTINGS) if (Number.isFinite(settings?.[tool])) this.change(tool, settings[tool]);
        if (MATERIALS.some(m => m.key === element)) this.element = element;
    }

    // Whoever chooses a material wants to draw it. While the jet is on, it is the one in hand.
    putEraserAway() { if (this.hand === 'eraser' && !this.jetOn) this.hand = 'brush'; }

    choose(element, now) {
        this.putEraserAway();
        if (element === this.element) return;
        this.told = false;
        if (now - this.chosenAt > PASSING_MS) this.last = this.element;
        this.element = element;
        this.chosenAt = now;
    }

    // Back to the last material. Doing it again returns to this one.
    swap(now) {
        if (!this.last) return;
        this.told = false;
        this.putEraserAway();
        [this.element, this.last] = [this.last, this.element];
        this.chosenAt = now;
    }

    holdJet(held) {
        if (!this.jetOn) this.told = false;
        this.jetHeld = held;
    }

    // True when a stroke begins that draws because the material can't be shot, but only the first
    // time: the Shoot button can stay on while solids are drawn.
    tellsSolid() {
        if (!this.jetOn || this.tool !== 'brush' || this.told) return false;
        return this.told = true;
    }

    // A few steps up or down for the tool in hand.
    nudge(steps) {
        const { tool } = this;
        if (SETTINGS[tool]) this.change(tool, this.settings[tool] + steps * SETTINGS[tool].step);
    }
}
