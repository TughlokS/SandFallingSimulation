// A thin line in the colors of the heat view, with a dot where something is on it.

import { HEAT_STOPS, heatScaleAt } from '../render/colors.js';
import { make } from './library.js';

const LINE = `linear-gradient(to right, ${HEAT_STOPS.map(([, color]) => `rgb(${color})`)})`; // evenly spaced, like heatScaleAt

export function makeHeatScale() {
    const node = make('div', 'heat-scale'), dot = make('i');
    node.style.background = LINE;
    node.append(dot);
    return {
        node,
        show(celsius) {
            const { along, color } = heatScaleAt(celsius);
            dot.style.left = `${(along * 100).toFixed(1)}%`;
            dot.style.background = `rgb(${color.map(Math.round)})`;
        }
    };
}
