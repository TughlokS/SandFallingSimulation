// Several cores for a world in Node, for the checks and the tests. The game's own way is in src/sim/crew.js.

import { Worker, parentPort, workerData } from 'node:worker_threads';
import { Crew, help } from '../src/sim/crew.js';

if (workerData === 'helper') parentPort.on('message', data => help({ data }));

// The world has to be a shared one. least: chunks with something to do from which on they help.
export async function hire(world, cores, least = 1) {
    const crew = new Crew(world, cores - 1, () => {
        const worker = new Worker(new URL(import.meta.url), { workerData: 'helper' });
        worker.unref();
        return worker;
    }, least);
    await allHere(crew);
    return crew;
}

// The same helpers for the next world. That is much faster than new ones.
export async function moveTo(crew, world) {
    crew.world.crew = null;
    crew.world = world;
    world.crew = crew;
    crew.enter();
    await allHere(crew);
    return crew;
}

// After a resize they have to come back, too.
export async function allHere(crew) {
    while (crew.orders !== null && crew.here < crew.helpers) await new Promise(done => setTimeout(done, 1));
}
