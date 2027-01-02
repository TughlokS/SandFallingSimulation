// Jets that were locked while they were firing, and go on by themselves. They belong to the
// scene, in World.jets, so undo takes back what was done to them. A reload forgets them.
//
// { id, seat, x, up, angle, force, type, spread }: x counts cells from the left edge of the scene and up from the
// floor, because those two stay where they are when the window changes. angle is the way it fires.
// seat tells its drops from those of others, see sim/clash.js.
// Nothing ever writes to one: a change puts a new one in its place, so copies of the scene share them.

import { shoot } from './sim/jet.js';

export const MOST_LOCKED = 4;
let lastId = 0;

// Returns the new one, or null when there are four already. One that fired before keeps its seat.
export function lockJet(w, jet) {
    if (w.jets.length >= MOST_LOCKED) return null;
    const locked = { ...jet, id: ++lastId, seat: w.clash.seatFor(jet.seat) };
    w.jets = [...w.jets, locked];
    return locked;
}
export function changeJet(w, id, change) { w.jets = w.jets.map(jet => jet.id === id ? { ...jet, ...change } : jet); }
export function stopJet(w, id) { w.jets = w.jets.filter(jet => jet.id !== id); }
export function stopJets(w) { w.jets = []; }

// Is it in the window? Outside of that no time passes, so it doesn't fire.
export const isShown = ({ x, up }, w) => x >= w.left && x <= w.left + w.width && up >= 0 && up <= w.height;

// Where it is in the world.
export function placeOf({ x, up }, w) {
    return { x: Math.max(0, Math.min(w.width - 0.01, x - w.left)), y: w.height - Math.max(0.01, Math.min(w.height, up)) };
}

// All jets, for some ticks. aimed is the one at the mouse, if it fires: { jet, x, y, dx, dy }, with a
// jet that has a seat, and where it starts in the world and which way. The locked ones take turns in
// going first. When the air is full, all get the same share of what is left.
export function fireJets(w, ticks, aimed = null) {
    const locked = w.jets.filter(jet => isShown(jet, w)), first = w.steps % locked.length;
    const shots = [...locked.slice(first), ...locked.slice(0, first)].map(jet => ({ jet, ...placeOf(jet, w), dx: Math.cos(jet.angle), dy: Math.sin(jet.angle) }));
    if (aimed) shots.unshift(aimed);
    let wanted = 0;
    for (const shot of shots) {
        shot.run = w.clash.fire(shot.jet.seat, shot.jet, ticks);
        wanted += shot.run.card.flow;
    }
    for (let t = 0; t < ticks; t++) {
        w.clash.fairShare(wanted);
        for (const { jet, x, y, dx, dy, run } of shots) shoot(w, x, y, dx, dy, jet.force, jet.type, jet.spread, t > 0, run.number);
    }
}
