// Which tool is in hand. Nothing in here touches the page, so it can be tested alone.

import { BY_KEY } from './elements.js';
import { canShoot } from './sim/jet.js';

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
    jetOn = false;    // a switch of its own: it stays on while solid materials pass by
    element = 'sand';
    stroke = null;    // what is being drawn right now; it keeps the tool it began with
    sizes = { brush: 5, eraser: 10 };

    // Worked out every time and never stored, so the jet can't end up holding something
    // that can't be shot. Solid materials are drawn with the brush meanwhile.
    get tool() {
        if (this.stroke) return this.stroke.tool;
        if (!this.jetOn) return this.hand;
        return canShoot(BY_KEY[this.element].id) ? 'jet' : 'brush';
    }

    get size() { return this.sizes[this.tool]; } // undefined for fill, picker and jet

    setTool(tool) {
        this.jetOn = tool === 'jet';
        if (!this.jetOn) this.hand = tool;
    }

    toggleJet() { this.jetOn = !this.jetOn; }
}
