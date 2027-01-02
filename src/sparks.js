// Lightning that was painted while the game is paused. It waits as small sparks, which belong to
// the scene, in World.sparks, so undo takes them back. When time goes on, each becomes a strike.
//
// { x, up, wait }: the cell, with x counted from the left edge of the scene and up counted from the floor as for locked jets, and the ticks until
// it may strike. Nothing ever writes to one or to the list, so copies of the scene share them.

import { partsOf, strikeAt } from './sim/electric.js';

export const MOST_SPARKS = 12;
const CLOSE = 20;          // cells; closer together they strike one after the other
const FOLLOWS = [5, 13];   // ticks until the next one of those
const AGAIN = [10, 20];    // ticks until one that wasn't allowed to strike tries once more

// One for each strike that a tap with this brush makes. The oldest go when there are too many.
export function leaveSparks(w, x, y, size) {
    const more = partsOf(w, x, y, size).map(at => ({ x: Math.floor(at.x) + w.left, up: w.height - Math.floor(at.y), wait: 0 }));
    w.sparks = [...w.sparks, ...more].slice(-MOST_SPARKS);
}

// For some ticks, before they are worked out.
export function strikeSparks(w, ticks) {
    if (w.sparks.length === 0) return;
    const struck = [], within = ([least, most]) => least + w.rand() * (most - least);
    w.sparks = w.sparks.flatMap(spark => {
        const wait = spark.wait - ticks, { up } = spark, x = spark.x - w.left;
        if (x < 0 || x >= w.width || up > w.height) return [spark]; // outside of the window no time passes
        if (wait > 0) return [{ ...spark, wait }];
        if (struck.some(other => Math.hypot(other.x - spark.x, other.up - up) < CLOSE)) return [{ ...spark, wait: within(FOLLOWS) }];
        if (!strikeAt(w, x + 0.5, w.height - up + 0.5)) return [{ ...spark, wait: within(AGAIN) }];
        struck.push(spark);
        return [];
    });
    w.markEdits();
}
