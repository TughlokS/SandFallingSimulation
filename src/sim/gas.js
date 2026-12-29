import { TYPE, STATE, STATE_OF, DENSITY } from '../elements.js';

export function updateGas(w, i, x, y, c, type) {
    const { cells, life, width } = w;
    w.nextAwake[c] = 1;
    if (w.reacting && --life[i] <= 0) {
        w.set(i, x, y, type === TYPE.STEAM && w.rand() < 0.1 ? TYPE.WATER : TYPE.EMPTY);
        return;
    }
    for (let t = 0; t < w.ticks; t++) {
        const to = drift(w, i, x, y, type);
        x = to % width;
        y = (to / width) | 0;
        i = to;
    }
}

// Rise or wander by one cell. Returns the new position.
function drift(w, i, x, y, type) {
    const { cells, width } = w;
    if (y > 0 && w.rand() < 0.7) {
        const t = cells[i - width], s = STATE_OF[t];
        if (s === STATE.AIR || s === STATE.FIRE || s === STATE.LIQUID ||
            (s === STATE.GAS && DENSITY[t] > DENSITY[type])) {
            w.move(i, x, y, i - width, x, y - 1);
            return i - width;
        }
    }
    const dx = w.rand() < 0.5 ? 1 : -1, nx = x + dx;
    if (nx >= 0 && nx < width && w.rand() < 0.3) {
        const t = cells[i + dx];
        if (t === TYPE.EMPTY || t === TYPE.FIRE) {
            w.move(i, x, y, i + dx, nx, y);
            return i + dx;
        }
    }
    return i;
}
