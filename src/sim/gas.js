import { TYPE, STATE, STATE_OF, DENSITY, OPEN, CAP, LIFE_MIN, LIFE_RANGE } from '../elements.js';

const LIFE_MAX = LIFE_MIN[TYPE.STEAM] + LIFE_RANGE[TYPE.STEAM];
const CONDENSE = 0.01;    // chance per step to become a droplet on a cool surface
const SPENT = 40;         // steam with less life than this does so at once
const COOL = 90;          // degrees; hotter surfaces keep steam from condensing
const DROPLET = 95;       // degrees
const RAINS = 0.012;      // chance per step for steam in thick smoke to become acid rain
const RAIN_STRENGTH = 2;  // out of 8
const RAIN_HEAT = 60;     // degrees
const CLOUD = 5;          // gas cells around it that make a cloud
const SINKS = 0.45, SPREADS = 0.5, LIFTS = 0.06; // chances per tick for a gas that is heavier than air

const SURFACES = CAP.reduce((all, cap, type) => cap !== 0 ? all | 1 << type : all, 0); // kinds it may condense on

// Steam slowly fades into the air. It only turns back into water on something cool,
// such as a stone roof, where droplets form and drip down.
export function updateGas(w, i, x, y, c, type) {
    const { life, width } = w;
    w.nextAwake[c] = 1;
    let rise = 0.7, wander = 0.3;
    // Nothing around but more of the same, so all it can do is age.
    const around = w.kindsAround(x, y, c);
    if (around === 1 << type && y > 0) {
        if (w.reacting && --life[i] <= 0) w.set(i, x, y, TYPE.EMPTY);
        return;
    }
    if (type === TYPE.STEAM) {
        if (y === 0) return w.set(i, x, y, TYPE.EMPTY); // drifts out of view
        if (w.reacting && around & SURFACES && (life[i] < SPENT || w.rand() < CONDENSE) && touchesCool(w, i, x)) return w.set(i, x, y, TYPE.WATER, DROPLET);
        if (w.reacting && around & 1 << TYPE.SMOKE && w.rand() < RAINS && inDirtyCloud(w, i, x, y)) {
            w.set(i, x, y, TYPE.ACID, RAIN_HEAT);
            life[i] = RAIN_STRENGTH;
            return;
        }
        // Fresh steam shoots up, then slows down and spreads out as it cools.
        const fresh = Math.min(1, life[i] / LIFE_MAX);
        rise = 0.12 + 0.5 * fresh;
        wander = 0.5 - 0.2 * fresh;
    }
    if (w.reacting && --life[i] <= 0) return w.set(i, x, y, TYPE.EMPTY);
    const heavy = DENSITY[type] > DENSITY[TYPE.EMPTY];
    for (let t = 0; t < w.ticks; t++) {
        const to = heavy ? sink(w, i, x, y, type) : drift(w, i, x, y, type, rise, wander);
        x = to % width;
        y = (to / width) | 0;
        i = to;
    }
}

// Above or beside this cell. Steam rarely stays on top of anything.
const touchesCool = (w, i, x) => isCool(w, i - w.width) || (x > 0 && isCool(w, i - 1)) || (x < w.width - 1 && isCool(w, i + 1));
const isCool = (w, n) => CAP[w.cells[n]] !== 0 && w.temp[n] < COOL;

// Surrounded by gas, with smoke in it?
function inDirtyCloud(w, i, x, y) {
    const { cells, width } = w;
    if (x === 0 || x === width - 1 || y === w.height - 1) return false;
    let gas = 0, smoke = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const t = cells[i + dy * width + dx];
        if (t === TYPE.STEAM) gas++;
        else if (t === TYPE.SMOKE) { gas++; smoke++; }
    }
    return smoke >= 2 && gas > CLOUD;
}

// Most gas is deep in a cloud, so both of these look for a free cell before they take a
// random number. A heavy gas pours down and spreads along the floor like fog. Returns the
// new position.
function sink(w, i, x, y, type) {
    if (y < w.height - 1 && lighter(w, i + w.width, type) && w.rand() < SINKS) return pour(w, i, x, y, x, y + 1);
    const nx = w.rand() < 0.5 ? x + 1 : x - 1;
    if (nx >= 0 && nx < w.width && lighter(w, i + nx - x, type) && w.rand() < SPREADS) return pour(w, i, x, y, nx, y);
    if (y > 0 && lighter(w, i - w.width, type) && w.rand() < LIFTS) return pour(w, i, x, y, x, y - 1);
    return i;
}
const lighter = (w, n, type) => OPEN[w.cells[n]] === 1 && DENSITY[w.cells[n]] < DENSITY[type];

// Only cold gases are heavy, so steam in the way turns back into a drop of water.
function pour(w, i, x, y, nx, ny) {
    const n = ny * w.width + nx;
    if (w.cells[n] === TYPE.STEAM) { w.set(n, nx, ny, TYPE.WATER, DROPLET); return i; }
    w.move(i, x, y, n, nx, ny);
    return n;
}

const isFree = t => t === TYPE.EMPTY || t === TYPE.FIRE;

// Rise or wander by one cell. Returns the new position.
function drift(w, i, x, y, type, rise, wander) {
    const { cells, width } = w;
    if (y > 0) {
        const t = cells[i - width], s = STATE_OF[t];
        if (t !== type && (s === STATE.AIR || s === STATE.FIRE || s === STATE.LIQUID ||
            (s === STATE.GAS && DENSITY[t] > DENSITY[type])) && w.rand() < rise) {
            w.move(i, x, y, i - width, x, y - 1);
            return i - width;
        }
    }
    const left = x > 0 && isFree(cells[i - 1]), right = x < width - 1 && isFree(cells[i + 1]);
    if (!left && !right) return i;
    const dx = w.rand() < 0.5 ? 1 : -1;
    if ((dx < 0 ? left : right) && w.rand() < wander) {
        w.move(i, x, y, i + dx, x + dx, y);
        return i + dx;
    }
    return i;
}
