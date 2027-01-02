// Jets that were locked while they were firing, and go on by themselves. They belong to the
// scene, in World.jets, so undo takes back what was done to them. A reload forgets them.
//
// { id, x, up, angle, force, type, spread }: x counts cells from the left edge of the scene and up from the
// floor, because those two stay where they are when the window changes. angle is the way it fires.
// Nothing ever writes to one: a change puts a new one in its place, so copies of the scene share them.

import { shoot } from './sim/jet.js';

export const MOST_LOCKED = 4;
let lastId = 0;

// Returns the new one, or null when there are four already.
export function lockJet(w, jet) {
    if (w.jets.length >= MOST_LOCKED) return null;
    const locked = { ...jet, id: ++lastId };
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

// For some ticks. They take turns in going first, so that all get some when the air is full.
export function fireJets(w, ticks) {
    const jets = w.jets.filter(jet => isShown(jet, w)), many = jets.length, places = jets.map(jet => placeOf(jet, w));
    for (let t = 0; t < ticks; t++) for (let k = 0; k < many; k++) {
        const turn = (k + w.steps) % many, jet = jets[turn], { x, y } = places[turn];
        shoot(w, x, y, Math.cos(jet.angle), Math.sin(jet.angle), jet.force, jet.type, jet.spread, t > 0);
    }
}
