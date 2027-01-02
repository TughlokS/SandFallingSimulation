// Which part of the world the window shows. Nothing in here touches the page, so it can be tested alone.
//
// The floor is always at the bottom. Sideways the view starts World.left cells from the left edge,
// with fractions, so that zooming in and out many times ends where it began.

// Pixels of the world that don't fit beside what the window shows. Cells are whole pixels, so the
// last one is often cut off a little, and that doesn't count.
export function hiddenPixels(columns, cellSize, pixels) {
    const over = columns * cellSize - pixels;
    return over < cellSize ? 0 : over;
}

// The closest place at which the view doesn't leave the world.
export const keepInside = (left, columns, cellSize, pixels) => Math.max(0, Math.min(hiddenPixels(columns, cellSize, pixels) / cellSize, left));

// Where the view has to start so that what is x pixels from the side of the window stays there.
export const zoomedAt = (left, x, from, to) => left + x / from - x / to;

const NOTCH = 30;      // pixels; whatever scrolls more at once is one turn of a wheel
const FULL_TURN = 100; // pixels that a fine wheel sends for one, in small pieces
const PINCH = 20;      // pixels of a pinch for one step
const PAUSE_MS = 300;  // after this, what was left over is forgotten

// Turns the events of a wheel into steps of the zoom: 1, -1 or 0. A touchpad sends many small ones.
export class ZoomSteps {
    sum = 0;
    at = -Infinity;

    take(pixels, pinch, now) {
        if (now - this.at > PAUSE_MS || pixels * this.sum < 0) this.sum = 0;
        this.at = now;
        this.sum += pixels;
        if (Math.abs(pixels) < NOTCH && Math.abs(this.sum) < (pinch ? PINCH : FULL_TURN)) return 0;
        this.sum = 0;
        return pixels < 0 ? 1 : -1;
    }
}
