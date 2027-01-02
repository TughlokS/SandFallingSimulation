// Jets that were locked while they were firing, and go on by themselves. They belong to the
// scene, in World.jets, so undo takes back what was done to them. A reload forgets them.
//
// { id, x, up, angle, force, type, spread }: x counts cells from the left edge and up from the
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

// Where it is in the world. columns and rows are what the window shows of that. A jet that is
// outside of them waits at the edge, and goes back once there is room.
export function placeOf({ x, up }, w, columns, rows) {
    return { x: Math.max(0, Math.min(columns - 0.01, x)), y: w.height - Math.max(0.01, Math.min(rows, up)) };
}

// For some ticks. placeFor says where a jet is now, like placeOf. They take turns in going first,
// so that all get some when the air is full.
export function fireJets(w, ticks, placeFor) {
    const { jets } = w, many = jets.length, places = jets.map(placeFor);
    for (let t = 0; t < ticks; t++) for (let k = 0; k < many; k++) {
        const turn = (k + w.steps) % many, jet = jets[turn], { x, y } = places[turn];
        shoot(w, x, y, Math.cos(jet.angle), Math.sin(jet.angle), jet.force, jet.type, jet.spread, t > 0);
    }
}
