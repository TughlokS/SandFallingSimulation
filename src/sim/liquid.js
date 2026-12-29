import { TYPE, STATE, STATE_OF, DENSITY, OPEN, ROCK, LAVA_MAX_HEAT } from '../elements.js';
import { warm, dryOut, vent, HOT_LAVA } from './heat.js';
import { fall, slideWay, speedBelow, cellsFor, FALLING, UNIT } from './motion.js';
import { burnOil, light, dampen, soakOil, SOAKED } from './burning.js';
import { reactAcid, boilAcid } from './acid.js';
import { arm } from './blast.js';
import { DUST } from './flying.js';

const PUSH = 2;        // sideways speed gained per tick toward a lower spot
const MAX_FLOW = 72;   // top sideways speed, 4.5 cells a tick
const FAST = 32;       // from this speed, liquid shoots over an edge
const PRESSURE_REACH = 64; // how far pressure pushes liquid sideways in one step
const PRESSURE = 0.1;    // how readily tall liquid collapses
const LAVA_PRESSURE = 0.01; // thick, so it collapses slowly
const MIX_DRAG = 0.5;  // chance per tick of not sinking through a lighter liquid

// Water, oil and acid. Sludge is in mud.js.
export function updateLiquid(w, i, x, y, c, type) {
    if (w.reacting) {
        if (type === TYPE.WATER) {
            if (reactWater(w, i, x, y)) return;
        } else if (type === TYPE.OIL) {
            if (w.life[i] > 0) { if (burnOil(w, i, x, y, c)) return; }
            else if (w.life[i] < SOAKED) { w.life[i]++; w.nextAwake[c] = 1; } // just put out
            else if (w.life[i] === 0 && soakIntoWood(w, i, x, y, c)) return;
            if (w.life[i] === SOAKED && !touchesWood(w, i, x, y)) w.life[i] = 0;
        } else if (reactAcid(w, i, x, y, c)) return;
    }
    flow(w, i, x, y, c, type);
}

function flow(w, i, x, y, c, type) {
    const { cells, vx, vy, width } = w;
    // Most liquid rests deep inside a pool and has nowhere to go.
    if (vx[i] === 0 && vy[i] === 0 && y > 0 && y < w.height - 1 && x > 0 && x < width - 1 &&
        cells[i + width] === type && cells[i - width] === type && cells[i - 1] === type && cells[i + 1] === type &&
        vy[i + width] === 0 && vy[i - width] === 0) return;
    const falling = fall(w, i, x, y, c, type, true) === FALLING;
    i = w.landed;
    if (falling) {
        if (vx[i] !== 0) slip(w, i, x, vx[i]); // keeps its sideways speed, so it falls in an arc
        return;
    }
    y = (i / width) | 0;

    // Landing turns falling speed into sideways speed, which makes a splash.
    const impact = vy[i], after = speedBelow(w, i);
    if (after === 0 && impact > UNIT && vx[i] < UNIT && vx[i] > -UNIT) {
        const push = Math.min(MAX_FLOW, impact >> 1);
        vx[i] = w.rand() < 0.5 ? -push : push;
    }
    vy[i] = after;
    if (y === w.height - 1) return glide(w, i, x, c, 0);

    // Sink through lighter liquids and lighter powders, so ash floats.
    const under = cells[i + width];
    if (STATE_OF[under] !== STATE.STATIC && DENSITY[under] < DENSITY[type]) {
        w.nextAwake[c] = 1;
        if (w.rand() >= MIX_DRAG / w.ticks) w.move(i, x, y, i + width, x, y + 1);
        return;
    }

    if (isTop(w, i, y) && squeeze(w, i, x, y, type, PRESSURE)) return;
    const way = slideWay(w, i, x, type);
    if (way !== 0) {
        if (!OPEN[cells[i + width + way]] && w.rand() < MIX_DRAG / w.ticks) { w.nextAwake[c] = 1; return; }
        w.move(i, x, y, i + width + way, x + way, y + 1);
        const to = i + width + way;
        vx[to] = clampFlow(vx[to] + way * PUSH * w.ticks);
        vy[to] = Math.min(impact, UNIT);
        w.liquidFlowed = true;
        return;
    }

    // Speed up toward a lower spot. A level surface has none, so the liquid slows
    // down and comes to rest instead of shimmering forever.
    const dl = dropDistance(w, i, x, -1), dr = dropDistance(w, i, x, 1);
    if (dl === 0 && dr === 0) return glide(w, i, x, c, 0);
    glide(w, i, x, c, dl === dr ? Math.sign(vx[i]) || (w.rand() < 0.5 ? -1 : 1)
        : dr === 0 || (dl !== 0 && dl < dr) ? -1 : 1);
}

// Nothing rests on this cell. A stream may still be falling onto it.
const isTop = (w, i, y) => y > 0 && (OPEN[w.cells[i - w.width]] === 1 || w.vy[i - w.width] > 0);

// Pressure. A tall column pushes liquid out at its base, not only off its sides.
// Liquid on top moves to the surface of a random lower column nearby. The amount
// grows with the height difference h to the power of 1.5, as flow does in the
// shallow water equations.
function squeeze(w, i, x, y, type, strength) {
    const { cells, width, height } = w;
    const dir = w.rand() < 0.5 ? 1 : -1;
    const d = 1 + ((w.rand() * PRESSURE_REACH) | 0);
    const nx = x + d * dir;
    if (nx < 0 || nx >= width) return false;
    let to = i + d * dir, h = 0;
    if (!OPEN[cells[to]]) return false;
    // Only the liquid's own height pushes, not the drop below a ledge it rests on.
    while (y + h < height - 1 && OPEN[cells[to + width]] && cells[i + (h + 1) * width] === type) { to += width; h++; }
    if (h < 2) return false;
    // Past the end of a ledge there is no surface to join, only open air.
    if (d > 4 && y + h < height - 1 && OPEN[cells[to + width]]) return false;
    const amount = Math.min(h >> 1, (strength * h * Math.sqrt(h) * w.ticks + w.rand()) | 0);
    if (amount === 0) return false;
    for (let n = i + dir, k = 1; k < d; k++, n += dir) {
        if (!OPEN[cells[n]] && cells[n] !== type) return false; // a wall is in the way
    }
    const speed = dir * Math.min(MAX_FLOW, 5.6 * Math.sqrt(h)); // sqrt(2 g h)
    for (let k = 0; k < amount; k++, i += width, to -= width) {
        if (cells[i] !== type) break;
        w.move(i, x, y + k, to, nx, y + h - k);
        w.vx[to] = speed;
    }
    w.liquidFlowed = true;
    return true;
}

const clampFlow = v => v > MAX_FLOW ? MAX_FLOW : v < -MAX_FLOW ? -MAX_FLOW : v;

// Move along a surface. pull is the direction of the nearest lower spot, or 0.
function glide(w, i, x, c, pull) {
    const { cells, vx, width } = w;
    let v = vx[i];
    if (pull !== 0) {
        if (v * pull < 0) v = (v * 3 / 4) | 0; // overshot; without this it would swing forever
        v = clampFlow(v + pull * PUSH * w.ticks);
        w.liquidFlowed = true;
    } else if (v === 0) {
        return;
    } else {
        // Inside a stream there is no drag. Anywhere else, friction ends the movement.
        const n = v < 0 ? i - 1 : i + 1;
        const inStream = (v < 0 ? x > 0 : x < width - 1) && vx[n] * v > 0 && STATE_OF[cells[n]] === STATE.LIQUID;
        if (!inStream) {
            for (let t = 0; t < w.ticks; t++) v = (v * 7 / 8) | 0;
            if (v < 4 && v > -4) { vx[i] = 0; return; }
        }
    }
    w.nextAwake[c] = 1;
    slip(w, i, x, v);
}

// Slide sideways through open cells. Slow liquid stops above a drop, fast liquid
// shoots past the edge.
function slip(w, i, x, v) {
    const { cells, vx, width } = w;
    vx[i] = v;
    const dir = v < 0 ? -1 : 1;
    const want = cellsFor(w, v * dir);
    const reach = dir < 0 ? x : width - 1 - x;
    const stops = v * dir < FAST && i + width < w.size;
    let n = 0;
    while (n < want && n < reach && OPEN[cells[i + (n + 1) * dir]]) {
        n++;
        if (stops && OPEN[cells[i + n * dir + width]]) { n = -n; break; }
    }
    const stopped = n < 0;
    if (stopped) n = -n;
    const to = i + n * dir;
    if (n > 0) w.move(i, x, (i / width) | 0, to, x + n * dir, (i / width) | 0);
    if (stopped || n === want) return;
    const next = to + dir;
    if (n < reach && STATE_OF[cells[next]] === STATE.LIQUID && cells[next] !== TYPE.LAVA && cells[next] !== TYPE.SLUDGE) {
        // Two equal masses that collide swap speeds, so a push travels through
        // the liquid as a wave.
        const ahead = vx[next];
        if (ahead * dir >= v * dir) return;
        vx[to] = ahead;
        vx[next] = v;
        w.wake(x + (n + 1) * dir, (i / width) | 0);
    } else {
        vx[to] = Math.trunc(v / -4);
    }
}

// A lower spot can open up far from water that is already asleep, so while any
// liquid is still flowing, the edges of every pool are checked now and then.
export function wakePoolEdges(w) {
    const { cells, width, height } = w;
    for (let y = 0; y < height - 1; y++) {
        for (let x = 0, i = y * width; x < width; x++, i++) {
            const t = cells[i];
            if (t !== TYPE.WATER && t !== TYPE.OIL && t !== TYPE.ACID) continue;
            if ((x > 0 && OPEN[cells[i - 1]]) || (x < width - 1 && OPEN[cells[i + 1]])) {
                w.wake(x, y);
                // Columns push from up to PRESSURE_REACH cells away.
                if (x >= PRESSURE_REACH) w.wake(x - PRESSURE_REACH, y);
                if (x < width - PRESSURE_REACH) w.wake(x + PRESSURE_REACH, y);
            }
        }
    }
}

// How far to the nearest lower spot along the surface, or 0. Liquid that is moving
// away with a gap behind it counts too, so a layer streams off together. Without
// the gap, water in a full layer would push itself around forever.
function dropDistance(w, i, x, dir) {
    const { cells, vx, width } = w;
    const reach = dir < 0 ? x : width - 1 - x;
    for (let d = 1; d <= reach; d++) {
        const n = i + d * dir;
        if (!OPEN[cells[n]]) return d > 1 && vx[n] * dir > 0 && STATE_OF[cells[n]] === STATE.LIQUID ? d : 0;
        if (OPEN[cells[n + width]]) return d;
    }
    return 0;
}

// Water next to fire and wood. Returns true when it boiled away.
function reactWater(w, i, x, y) {
    const { width, height } = w;
    return (y > 0 && wet(w, i, x, y, i - width, x, y - 1)) ||
        (y < height - 1 && wet(w, i, x, y, i + width, x, y + 1)) ||
        (x > 0 && wet(w, i, x, y, i - 1, x - 1, y)) ||
        (x < width - 1 && wet(w, i, x, y, i + 1, x + 1, y));
}

const DAMPENS = 0.008; // chance per reaction for water running past dry wood

function wet(w, i, x, y, n, nx, ny) {
    const t = w.cells[n];
    if (t === TYPE.FIRE) {
        // One drop can put out more than one flame.
        const boils = w.rand() < 0.5;
        w.set(n, nx, ny, boils ? TYPE.STEAM : TYPE.EMPTY);
        if (boils) w.set(i, x, y, TYPE.EMPTY);
        return boils;
    }
    if (isWood(t) && w.life[n] <= 0 && w.life[n] > -200 && w.rand() < DAMPENS) dampen(w, n, nx, ny);
    return false;
}

const isWood = t => t === TYPE.WOOD || t === TYPE.WOOD_OILED;

// The index of a wood cell next to this one, or -1.
function woodBeside(w, i, x, y) {
    const { cells, width } = w;
    return y > 0 && isWood(cells[i - width]) ? i - width
        : y < w.height - 1 && isWood(cells[i + width]) ? i + width
        : x > 0 && isWood(cells[i - 1]) ? i - 1
        : x < width - 1 && isWood(cells[i + 1]) ? i + 1 : -1;
}
const touchesWood = (w, i, x, y) => woodBeside(w, i, x, y) >= 0;

function soakIntoWood(w, i, x, y, c) {
    const wood = woodBeside(w, i, x, y);
    if (wood < 0) return false;
    w.nextAwake[c] = 1;
    if (w.rand() >= 0.05) return false;
    if (soakOil(w, wood)) {
        w.set(i, x, y, TYPE.EMPTY);
        return true;
    }
    w.life[i] = SOAKED;
    return false;
}

// --- Lava: life is heat. It flows more slowly as it cools, then turns to stone. ---

const WATER_CHILL = 100;
const ACID_CHILL = 50;
const COLD_ROCK_CHILL = 6; // rock kept cold, usually by water behind it
const WARM_ROCK_CHILL = 1;

// What lava can move into: open cells and lighter liquids.
const LAVA_ENTERS = OPEN.map((open, t) => open || (STATE_OF[t] === STATE.LIQUID && DENSITY[t] < DENSITY[TYPE.LAVA]) ? 1 : 0);

export function updateLava(w, i, x, y, c) {
    w.nextAwake[c] = 1;
    if (w.reacting && cool(w, i, x, y)) return;
    if (fall(w, i, x, y, c, TYPE.LAVA) === FALLING) return;
    const { cells, life, vy, width, height } = w;
    i = w.landed;
    y = (i / width) | 0;
    vy[i] = speedBelow(w, i);
    const heat = Math.min(1, life[i] / LAVA_MAX_HEAT);
    if (y < height - 1 && LAVA_ENTERS[cells[i + width]]) {
        if (w.rand() >= MIX_DRAG / w.ticks) w.move(i, x, y, i + width, x, y + 1);
        return;
    }
    if (isTop(w, i, y) && squeeze(w, i, x, y, TYPE.LAVA, LAVA_PRESSURE * heat)) return;
    // Most lava is deep inside a pool, where it has nowhere to go.
    if (!((x > 0 && (OPEN[cells[i - 1]] || (y < height - 1 && LAVA_ENTERS[cells[i + width - 1]]))) ||
        (x < width - 1 && (OPEN[cells[i + 1]] || (y < height - 1 && LAVA_ENTERS[cells[i + width + 1]]))))) return;
    for (let t = 0; t < w.ticks; t++) {
        if (w.rand() < 0.9 - 0.7 * heat) continue; // hot lava moves 80% of the time, cold 10%
        const dir = w.rand() < 0.5 ? 1 : -1;
        for (let k = 0; k < 4; k++) {
            const dx = k & 1 ? -dir : dir, nx = x + dx;
            if (nx < 0 || nx >= width) continue;
            if (k < 2) {
                if (y === height - 1 || !LAVA_ENTERS[cells[i + width + dx]]) continue;
                w.move(i, x, y, i + width + dx, nx, y + 1);
            } else {
                if (!OPEN[cells[i + dx]]) continue;
                w.move(i, x, y, i + dx, nx, y);
            }
            return;
        }
    }
}

// Lose and share heat, and set fire to things. Returns true if it turned to stone.
function cool(w, i, x, y) {
    const { cells, life, width, height } = w;
    const heat = Math.min(1, life[i] / LAVA_MAX_HEAT);
    let loss = 1, rockChill = 0, coolest = -1, quenched = false;

    for (let k = 0; k < 6; k++) {
        const dx = k === 2 || k === 4 ? -1 : k === 3 || k === 5 ? 1 : 0;
        const dy = k === 0 ? -1 : k === 1 || k > 3 ? 1 : 0;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
        const n = ny * width + nx, t = cells[n];
        if (t === TYPE.EMPTY || t === TYPE.FIRE) continue;
        const near = k < 4; // the last two only touch at a corner
        if (t === TYPE.LAVA) {
            if (life[n] < life[i] - 100 && (coolest < 0 || life[n] < life[coolest])) coolest = n;
        } else if (t === TYPE.WATER) {
            if (near) { loss += WATER_CHILL; quenched = true; }
            if (w.rand() < 0.1 * heat) w.set(n, nx, ny, TYPE.STEAM);
        } else if (t === TYPE.ACID) {
            if (near) loss += ACID_CHILL;
            if (w.rand() < 0.1 * heat) boilAcid(w, n, nx, ny);
        } else if (ROCK[t]) {
            if (life[n] < 30) rockChill = COLD_ROCK_CHILL;
            else if (life[n] < 200 && rockChill === 0) rockChill = WARM_ROCK_CHILL;
            if (near && life[i] >= HOT_LAVA) warm(w, n, nx, ny);
        } else if (t === TYPE.WOOD || t === TYPE.WOOD_OILED || (t === TYPE.OIL && life[n] <= 0)) {
            const chance = (t === TYPE.OIL ? 0.08 : 0.05) * (heat > 0.3 ? 1 : heat);
            if (w.rand() >= chance) continue;
            if (t !== TYPE.OIL && life[n] >= 0 && w.rand() < 0.3) w.set(n, nx, ny, TYPE.FIRE); // gone in a flash
            else light(w, n, nx, ny, true);
        } else if (near && life[i] >= HOT_LAVA) loss += scorch(w, i, x, y, n, nx, ny, t);
    }

    if (heat > 0.2 && y > 0 && cells[i - width] === TYPE.EMPTY && w.rand() < 0.005 * heat) {
        // Mostly a small flame, sometimes a bubble that pops.
        if (w.rand() < 0.6) w.set(i - width, x, y - 1, TYPE.FIRE);
        else for (let k = 0; k < 4; k++) w.flying.add(x + 0.5, y - 0.5, (w.rand() - 0.5) * 1.4, -0.5 - w.rand(), TYPE.FIRE | DUST, 0, 0, 14 + 20 * w.rand());
    }

    loss += rockChill;
    if (coolest >= 0) {
        // Heat evens out inside a pool, so a chilled surface cools what is under it.
        const shared = Math.min(80, (life[i] - life[coolest]) >> 2);
        life[coolest] += shared;
        loss += shared;
    }
    life[i] = Math.max(0, life[i] - loss);
    if (life[i] > 0) return false;
    // Water makes it crumble here and there. New rock still glows for a moment.
    w.set(i, x, y, quenched && w.rand() < 0.15 ? TYPE.GRAVEL : TYPE.STONE);
    life[i] = 40 + w.rand() * 80;
    return true;
}

// Hot lava next to loose things. Returns the heat it costs.
function scorch(w, i, x, y, n, nx, ny, t) {
    const r = w.rand();
    if (t === TYPE.SAND) {
        if (r >= 0.02) return 0;
        w.set(n, nx, ny, TYPE.GLASS);
        w.life[n] = Math.min(320, w.life[i] / 4);
        return 60;
    }
    if (t === TYPE.WET_SAND || t === TYPE.SLUDGE) {
        if (r >= 0.05) return 0;
        if (t === TYPE.WET_SAND && r < 0.03) { w.set(n, nx, ny, TYPE.STONE); vent(w, n, nx, ny); } // baked into brick
        else dryOut(w, n, nx, ny);
        return 40;
    }
    if (t === TYPE.ASH && r < 0.04) {
        w.set(n, nx, ny, r < 0.012 ? TYPE.FIRE : TYPE.EMPTY);
        return 15;
    }
    if (t === TYPE.NANOBOT && r < 0.05) arm(w, n, nx, ny);
    return 0;
}
