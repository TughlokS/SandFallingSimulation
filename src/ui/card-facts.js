// What the cards say about a material. Everything comes from the table in elements.js, and
// nothing in here touches the page, so it can be tested alone.

import { TYPE, BY_ID, AMBIENT, isDamp } from '../elements.js';
import { FILTERS } from './library-search.js';

export const RARITIES = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary'];
export const KINDS = { special: 'Special', gas: 'Gas', liquid: 'Liquid', powder: 'Powder', static: 'Solid' };

const nameOf = type => BY_ID[type].label.toLowerCase();

function whenHot(to) {
    if (to === TYPE.STEAM) return 'Boils into steam';
    if (to === TYPE.MOLTEN_METAL) return 'Melts';
    return `${to === TYPE.GLASS ? 'Turns' : 'Melts'} into ${nameOf(to)}`;
}
const whenCold = to => `${to === TYPE.ICE ? 'Freezes' : 'Turns'} into ${nameOf(to)}`;

// The temperatures that matter to it, from hot to cold: { celsius, text, now }. The one with
// now is where it is: at reading, from thermometer in tools.js, or else where it usually is.
export function ladder({ id, heat = {}, shot, brittle, life }, reading = null) {
    const { start = AMBIENT, low, high, fire, cracks, reacts } = heat;
    const rows = [];
    const add = (celsius, text, now = false) => rows.push({ celsius, text, now });
    if (reading) add(reading.celsius, reading.state ? `Now, ${reading.state}` : 'Now', true);
    else add(start, 'Usually', true);
    const hot = shot?.beam?.hot ?? shot?.hot;
    if (hot) add(hot[0] + hot[1], 'Full jet');
    if (high) add(high[0], whenHot(high[2]));
    if (low) add(low[0], whenCold(low[2]));
    if (fire) {
        add(fire.burns, 'Burning');
        add(fire.flash, 'Catches fire');
    }
    if (life && isDamp(life[0])) add(100, 'Dries out');
    if (cracks) add(cracks[0], 'Cracks if wet');
    if (brittle) add(brittle[0], 'Turns brittle');
    if (id === TYPE.NANOBOT) add(reacts, 'Explodes');
    return rows.sort((a, b) => b.celsius - a.celsius);
}

export const traits = material => Object.keys(FILTERS).filter(name => FILTERS[name](material));
