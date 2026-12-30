// Which materials the library shows. Everything comes from the table in elements.js, and
// nothing in here touches the page, so it can be tested alone.

import { MATERIALS, GROUPS, BY_ID, AMBIENT } from '../elements.js';

const HOT = 100; // degrees

export const FILTERS = {
    Hot: e => (e.heat?.start ?? AMBIENT) > HOT,
    Cold: e => (e.heat?.start ?? AMBIENT) < 0,
    Burns: e => !!e.heat?.fire,
    Conducts: e => !!e.wire,
    Soaks: e => !!e.soak,
    Shoots: e => !!e.shot
};

// What it turns into when it melts, freezes, boils or gets soaked.
const becomes = ({ id, heat, soak }) => [heat?.low?.[2], heat?.high?.[2], soak?.water.full, soak?.oil.full]
    .filter(to => to !== undefined && to !== id).map(to => BY_ID[to].label);

const wordsOf = text => text.toLowerCase().split(/\s+/).filter(Boolean);
const FOUND_BY = new Map(MATERIALS.map(e => [e, wordsOf([
    e.label, e.aka, GROUPS[e.group], ...Object.keys(FILTERS).filter(name => FILTERS[name](e)), ...becomes(e)
].join(' '))]));

// Every word has to be the start of something the material is known by.
export function search(text, filters = [], group = null) {
    const words = wordsOf(text);
    return MATERIALS.filter(e => (!group || e.group === group)
        && filters.every(name => FILTERS[name](e))
        && words.every(word => FOUND_BY.get(e).some(known => known.startsWith(word))));
}

// The one that Enter takes: a name that starts with the text goes before everything else.
export const best = (text, found) =>
    found.find(e => e.label.toLowerCase().startsWith(text.trim().toLowerCase())) ?? found[0];
