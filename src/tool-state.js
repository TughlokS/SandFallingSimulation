// Which tool is in hand. Nothing in here touches the page, so it can be tested alone.

import { BY_KEY } from './elements.js';
import { canShoot } from './sim/jet.js';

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
