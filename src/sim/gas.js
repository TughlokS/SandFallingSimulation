import { TYPE, STATE, STATE_OF, DENSITY } from '../elements.js';

export function updateGas(w, i, x, y, c, type) {
    const { cells, life, width } = w;
    w.nextAwake[c] = 1;

    if (y > 0 && w.rand() < 0.7) {
        const t = cells[i - width], s = STATE_OF[t];
        if (s === STATE.AIR || s === STATE.FIRE || s === STATE.LIQUID ||
            (s === STATE.GAS && DENSITY[t] > DENSITY[type])) {
            w.move(i, x, y, i - width, x, y - 1);
            return;
        }
    }
    const dx = w.rand() < 0.5 ? 1 : -1, nx = x + dx;
    if (nx >= 0 && nx < width && w.rand() < 0.3) {
        const t = cells[i + dx];
        if (t === TYPE.EMPTY || t === TYPE.FIRE) {
            w.move(i, x, y, i + dx, nx, y);
            return;
        }
    }
    if (--life[i] <= 0) {
        w.set(i, x, y, type === TYPE.STEAM && w.rand() < 0.1 ? TYPE.WATER : TYPE.EMPTY);
    }
}
