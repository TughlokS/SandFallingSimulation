// While the wheel goes through the materials, all of them show beside the dock, in the
// order of the wheel, with the one in hand lit up.

import { MATERIALS } from '../elements.js';
import { picture } from './library.js';

const STAYS_MS = 500; // after the last turn of the wheel

export function setupWheelStrip(game) {
    const strip = document.getElementById('wheel-strip'), rows = new Map();
    MATERIALS.forEach((material, i) => {
        const row = document.createElement('div');
        row.append(picture(material), material.label);
        if (i > 0 && material.group !== MATERIALS[i - 1].group) row.className = 'new-group';
        rows.set(material.key, row);
    });
    strip.append(...rows.values());

    let lit = null, timer = 0;
    const hide = () => {
        clearTimeout(timer);
        strip.classList.remove('visible');
    };
    // What the dock opens goes in the same place.
    document.getElementById('dock').addEventListener('pointerdown', hide, { capture: true });

    return function show() {
        const row = rows.get(game.element);
        lit?.classList.remove('lit');
        row.classList.add('lit');
        lit = row;
        // In a low window not all of them fit. The next ones stay in sight on both sides.
        strip.scrollTop = row.offsetTop - (strip.clientHeight - row.offsetHeight) / 2;
        strip.classList.add('visible');
        clearTimeout(timer);
        timer = setTimeout(hide, STAYS_MS);
    };
}
