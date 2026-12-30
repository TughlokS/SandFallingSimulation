// Fire, and what burns: wood, oil and oily grains.

import { TYPE, OPEN, SMOTHER, BURNS, FUEL, HOLDS, OILY, IN_WATER, isDamp, isOily } from '../elements.js';
import { vent } from './mud.js';
import { arm, fireball } from './blast.js';
import { CHUNK_BITS } from './world.js';

export const SMOTHERED = -180; // oil that was put out can't catch fire again for three seconds
const DOUSED = 95;         // degrees; water and cold gas cool things that burn at least to this
const VERY_DAMP = -30;     // wood damper than this puts out burning wood it touches

const woodBurnTime = w => 120 + Math.floor(w.rand() * 80);
const oilBurnTime = w => 60 + Math.floor(w.rand() * 30);

// From here on it burns. How hot it gets is up to thermal.js.
export function ignite(w, i, x, y) {
    const type = w.cells[i];
    w.life[i] = type === TYPE.OIL ? oilBurnTime(w) : FUEL[type] ? woodBurnTime(w) : -w.life[i];
    w.moved[i] = 1;
    w.wake(x, y);
    w.markWarm(x, y);
}

const isWood = t => t === TYPE.WOOD || t === TYPE.WOOD_OILED;

// An explosion sets fire to fuel at once, whatever its temperature. Damp wood only
// dries a little.
export function light(w, n, nx, ny) {
    const t = w.cells[n], l = w.life[n];
    if (l > 0 || (!FUEL[t] && !isOily(l))) return;
    if (!isDamp(l)) return ignite(w, n, nx, ny);
    if (t === TYPE.OIL) return; // just put out
    w.life[n] = Math.min(0, l + 2 + Math.floor(w.rand() * 3));
    w.wake(nx, ny);
    if (w.rand() < 0.04) vent(w, n, nx, ny);
}

// Water on something that burns. Wood gets wet and has to dry before it burns again.
// Grains go out and keep the oil they have left.
export function dampen(w, n, nx, ny) {
    if (FUEL[w.cells[n]]) {
        w.set(n, nx, ny, TYPE.WOOD); // any oil in it has burned off
        w.life[n] = -HOLDS[TYPE.WOOD | IN_WATER];
    } else w.life[n] = -w.life[n];
    w.temp[n] = Math.min(w.temp[n], DOUSED);
    w.wake(nx, ny);
}

// Put out something that burns, without making it wet. Oil goes out together with
// the oil around it. It stays out for longer than oil burns, so a fire that is
// covered all over does not come back. What has burned already is lost: without that,
// hot gravel and the wood in it would light each other forever. Returns true if
// nothing is left to burn.
export function putOut(w, n, nx, ny) {
    const oil = w.cells[n] === TYPE.OIL;
    if (!FUEL[w.cells[n]]) { dampen(w, n, nx, ny); return false; }
    w.wake(nx, ny);
    if (w.rand() < Math.max(0.05, 1 - w.life[n] / (oil ? 75 : 160))) {
        w.set(n, nx, ny, oil ? TYPE.SMOKE : TYPE.ASH);
        return true;
    }
    if (!oil) { w.set(n, nx, ny, TYPE.WOOD); return false; }
    w.life[n] = SMOTHERED;
    for (let y = Math.max(0, ny - 2); y <= Math.min(w.height - 1, ny + 2); y++) {
        for (let x = Math.max(0, nx - 2); x <= Math.min(w.width - 1, nx + 2); x++) {
            const i = y * w.width + x;
            if (w.cells[i] !== TYPE.OIL || w.rand() < 0.3) continue;
            w.life[i] = SMOTHERED;
            w.wake(x, y);
        }
    }
    return false;
}

// Cold gas also takes the heat along, from a little below the surface too, or the wood
// would light again at once.
export function freezeOut(w, cx, cy) {
    for (let y = Math.max(0, cy - 2); y <= Math.min(w.height - 1, cy + 2); y++) {
        for (let x = Math.max(0, cx - 2); x <= Math.min(w.width - 1, cx + 2); x++) {
            const n = y * w.width + x;
            if (BURNS[w.cells[n]] === 0) continue;
            if (w.life[n] > 0) putOut(w, n, x, y);
            w.temp[n] = Math.min(w.temp[n], DOUSED);
        }
    }
}

// Fire needs air. Smoke and steam have none to spare.
const isAir = t => t === TYPE.EMPTY || t === TYPE.FIRE || t === TYPE.ELECTRIC;
export const hasAir = (w, i, x, y) => (y > 0 && isAir(w.cells[i - w.width])) || (x > 0 && isAir(w.cells[i - 1])) ||
    (x < w.width - 1 && isAir(w.cells[i + 1])) || (y < w.height - 1 && isAir(w.cells[i + w.width]));

const BREATH = 4;
// Fuel that is hot enough to light by itself also does when there is a little more fuel
// between it and the air, because its fumes find the way out.
export function breathes(w, i, x, y) {
    const { cells, width, height } = w;
    for (let side = 0; side < 4; side++) {
        const next = side === 0 ? -width : side === 1 ? -1 : side === 2 ? 1 : width;
        const room = side === 0 ? y : side === 1 ? x : side === 2 ? width - 1 - x : height - 1 - y;
        for (let d = 1, n = i + next; d <= BREATH && d <= room; d++, n += next) {
            if (isAir(cells[n])) return true;
            if (!FUEL[cells[n]]) break;
        }
    }
    return false;
}

// Flames lick at the fuel around them, so a fire spreads faster than heat alone would.
const WOOD_LICKS = 5, OIL_LICKS = 6; // degrees per reaction
const LICKED = 400;
function lick(w, n, x, y, degrees) {
    w.temp[n] += degrees;
    w.markWarm(x, y);
}

export function updateFire(w, i, x, y, c) {
    const { cells, life, width } = w;
    w.nextAwake[c] = 1;
    if (w.reacting) {
        let choked = 0;
        if (y > 0) choked += touchFire(w, i - width, x, y - 1);
        if (y < w.height - 1) choked += touchFire(w, i + width, x, y + 1);
        if (x > 0) choked += touchFire(w, i - 1, x - 1, y);
        if (x < width - 1) choked += touchFire(w, i + 1, x + 1, y);
        life[i] -= choked;

        // Flames age whether or not they move, and last about a second. They burn
        // down quickly at first, then a little slower.
        life[i] -= life[i] > 60 ? 1 + Math.floor(w.rand() * 3) : w.rand() < 0.35 ? 2 : 1;
        if (life[i] <= 0) {
            w.set(i, x, y, w.rand() < 0.05 ? TYPE.SMOKE : TYPE.EMPTY);
            return;
        }
    }

    for (let t = 0; t < w.ticks; t++) {
        const dx = w.rand() < 0.5 ? 1 : -1, nx = x + dx;
        if (y > 0 && cells[i - width] === TYPE.EMPTY && w.rand() < 0.5) {
            w.move(i, x, y, i - width, x, y - 1);
            i -= width; y--;
        } else if (nx >= 0 && nx < width && cells[i + dx] === TYPE.EMPTY && w.rand() < 0.2) {
            w.move(i, x, y, i + dx, nx, y);
            i += dx; x = nx;
        }
    }
}

// Oily grains put nothing out.
const smothers = (w, n) => isOily(w.life[n]) ? 0 : SMOTHER[w.cells[n]];

// What a flame does to its neighbor, besides heating it. Returns how much sooner the flame dies from it.
function touchFire(w, n, nx, ny) {
    const t = w.cells[n];
    if (t === TYPE.EMPTY || t === TYPE.FIRE) return 0;
    if (t === TYPE.STEAM) return 4;
    if (t === TYPE.NANOBOT && w.rand() < 0.5) arm(w, n, nx, ny);
    return smothers(w, n) * 40;
}

// Send a flame upward, or sometimes sideways.
function emitFlame(w, i, x, y) {
    if (w.rand() < 0.7) {
        if (y > 0 && w.cells[i - w.width] === TYPE.EMPTY) w.set(i - w.width, x, y - 1, TYPE.FIRE);
        return;
    }
    const dx = w.rand() < 0.5 ? -1 : 1, nx = x + dx;
    if (nx >= 0 && nx < w.width && w.cells[i + dx] === TYPE.EMPTY) w.set(i + dx, nx, y, TYPE.FIRE);
}

const EMBERS = 0.0012; // chance per reaction for a burning cell
const GAS_SMOTHERS = 0.25; // how well a gas smothers wood, next to what it does to a flame

let air = false; // set by goesOut: is there air next to the cell?

// Water, wet wood next to it, or sand without any air all put out burning wood.
function goesOut(w, i, x, y) {
    const { cells, life, width } = w;
    let flames = 0, smother = 0, bubble = false, wet = false;
    air = false;
    for (let k = 0; k < 4; k++) {
        let n, nx = x, ny = y;
        if (k === 0) { if (y === 0) continue; n = i - width; ny--; }
        else if (k === 1) { if (y === w.height - 1) continue; n = i + width; ny++; }
        else if (k === 2) { if (x === 0) continue; n = i - 1; nx--; }
        else { if (x === width - 1) continue; n = i + 1; nx++; }
        const t = cells[n];
        if (OPEN[t]) {
            if (SMOTHER[t] > 0) { // a gas that takes the air away
                if (w.rand() >= SMOTHER[t] * GAS_SMOTHERS) continue;
                freezeOut(w, x, y);
                return true;
            }
            const past = k === 1 ? n + width : n - width;
            if (past < 0 || past >= w.size || OPEN[cells[past]]) air = true;
            else bubble = true;
        } else if (t === TYPE.WATER) {
            if (w.rand() >= 0.2) continue;
            dampen(w, i, x, y);
            if (w.rand() < 0.5) w.set(n, nx, ny, TYPE.STEAM);
            return true;
        } else if (isWood(t)) {
            if (life[n] > 0) flames++;
            if (!isDamp(life[n])) continue;
            wet = true;
            if (life[n] >= VERY_DAMP || w.rand() >= 0.1) continue;
            w.set(i, x, y, TYPE.WOOD);
            life[i] = life[n] >> 1; // the water spreads over both
            life[n] -= life[i];
            return true;
        } else smother += smothers(w, n);
    }
    // In sand or water, a bubble one cell high holds no air to speak of.
    if (bubble && smother === 0 && !wet) air = true;
    // Deep inside, a last ember without air dies too.
    if (air || w.rand() >= smother * 0.5 + (flames === 0 ? 0.05 : 0.001)) return false;
    putOut(w, i, x, y);
    return true;
}

export function updateBurningWood(w, i, x, y, c) {
    const { cells, life, temp, width } = w;
    w.nextAwake[c] = 1;
    if (goesOut(w, i, x, y)) return;
    life[i]--;
    if (w.rand() < 0.3) emitFlame(w, i, x, y);
    if (w.rand() < EMBERS && y > 0 && cells[i - width] === TYPE.EMPTY) {
        // An ember that floats off and may light something else.
        w.flying.add(x + 0.5, y - 0.5, (w.rand() - 0.5) * 1.6, -0.4 - w.rand(), TYPE.FIRE, 0, 90, 25 + 50 * w.rand());
    }
    if (life[i] <= 0) return w.set(i, x, y, w.rand() < 0.5 ? TYPE.ASH : TYPE.EMPTY);
    if (!air) return; // it glows on, but doesn't spread

    for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx, ny = y + dy;
            if ((dx === 0 && dy === 0) || nx < 0 || nx >= width || ny < 0 || ny >= w.height) continue;
            const n = ny * width + nx;
            if (!isWood(cells[n]) || life[n] > 0 || temp[n] >= LICKED) continue;
            const direct = dx === 0 || dy === 0;
            if (hasAir(w, n, nx, ny)) lick(w, n, nx, ny, direct ? WOOD_LICKS : WOOD_LICKS / 3);
            else if (direct) lick(w, n, nx, ny, WOOD_LICKS / 6);
        }
    }
}

// Returns true when the oil burned up or went out. Burning oil still flows otherwise.
export function burnOil(w, i, x, y, c) {
    const { cells, life, temp, width } = w;
    w.nextAwake[c] = 1;
    // Water falling onto burning oil makes it explode. Oil floating on water is safe.
    if (y > 0 && cells[i - width] === TYPE.WATER && w.rand() < 0.3) { fireball(w, x, y); return true; }
    let smother = 0;
    if (y > 0) smother += smothers(w, i - width);
    if (y < w.height - 1) smother += smothers(w, i + width);
    if (x > 0) smother += smothers(w, i - 1);
    if (x < width - 1) smother += smothers(w, i + 1);
    if (smother > 0 && w.rand() < smother) return putOut(w, i, x, y);
    life[i]--;
    if (w.rand() < 0.15) emitFlame(w, i, x, y);

    const x0 = Math.max(0, x - 2), x1 = Math.min(width - 1, x + 2), y1 = Math.min(w.height - 1, y + 2);
    for (let ny = Math.max(0, y - 2); ny <= y1; ny++) {
        for (let nx = x0, n = ny * width + x0; nx <= x1; nx++, n++) {
            if (cells[n] !== TYPE.OIL || temp[n] >= LICKED || life[n] !== 0 || !hasAir(w, n, nx, ny)) continue;
            const beside = Math.abs(nx - x) + Math.abs(ny - y) === 1;
            lick(w, n, nx, ny, beside ? OIL_LICKS : OIL_LICKS / 4);
        }
    }
    if (life[i] > 0) return false;
    w.set(i, x, y, w.rand() < 0.7 ? TYPE.FIRE : TYPE.SMOKE);
    return true;
}

const GRAIN_FLAMES = 0.4; // chance per visit
const GRAIN_LICKS = 24;   // degrees

// Oil that burns off a grain. The grain itself stays. Called from soak.js, 15 times a second.
export function burnGrain(w, i, x, y, every) {
    const { life, width } = w, c = (y >> CHUNK_BITS) * w.chunksX + (x >> CHUNK_BITS);
    w.redraw[c] = w.changed[c] = 1;
    if (y > 0 && w.cells[i - width] === TYPE.WATER) return dampen(w, i, x, y);
    if (!hasAir(w, i, x, y)) { life[i] = -life[i]; return; }
    if (y > 0 && w.cells[i - width] === TYPE.EMPTY && w.rand() < GRAIN_FLAMES * every) w.set(i - width, x, y - 1, TYPE.FIRE);
    if (y > 0) lickOil(w, i - width, x, y - 1, every);
    if (y < w.height - 1) lickOil(w, i + width, x, y + 1, every);
    if (x > 0) lickOil(w, i - 1, x - 1, y, every);
    if (x < width - 1) lickOil(w, i + 1, x + 1, y, every);
    life[i] -= every * (w.rand() < 0.5 ? 1 : 2);
    if (life[i] <= OILY) life[i] = 0;
}

function lickOil(w, n, x, y, every) {
    const l = w.life[n];
    if (w.temp[n] < LICKED && (l < -OILY || (l === 0 && w.cells[n] === TYPE.OIL))) lick(w, n, x, y, GRAIN_LICKS * every);
}
