// The button with the material in hand, and the library it opens: every material in its
// group, with a search and filters. It is built from the table in elements.js.

import { GROUPS, BY_KEY } from '../elements.js';
import { FILTERS, search, best } from './library-search.js';
import { slideMenu } from './slide-menu.js';

export const iconOf = material => `icons/${material.key}.svg`;

export function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    if (tag === 'button') node.type = 'button';
    return node;
}
export function picture(material) {
    const img = make('img', 'material-icon');
    img.src = iconOf(material);
    img.alt = '';
    img.draggable = false;
    return img;
}

export function setupLibrary(game) {
    const $ = id => document.getElementById(id);
    const button = $('material'), panel = $('library'), scroller = $('library-groups');
    const input = $('library-search'), filterButton = $('library-filter'), none = $('library-none');
    const inHand = button.querySelector('img'), under = $('library-under');
    let group = null, filters = [];

    // --- What is in it ---

    const tiles = new Map(), sections = new Map(), tabs = new Map(), chips = new Map();
    for (const [key, name] of [[null, 'All'], ...Object.entries(GROUPS)]) {
        const tab = make('button', '', name);
        tab.addEventListener('click', () => { group = key; refresh(); });
        tabs.set(key, tab);
    }
    $('library-tabs').append(...tabs.values());
    for (const name of Object.keys(FILTERS)) {
        const chip = make('button', '', name);
        chip.addEventListener('click', () => {
            filters = filters.includes(name) ? filters.filter(f => f !== name) : [...filters, name];
            refresh();
        });
        chips.set(name, chip);
    }
    $('library-filters').append(...chips.values());
    for (const [key, name] of Object.entries(GROUPS)) {
        const section = make('section'), row = make('div', 'row');
        const members = search('', [], key);
        section.style.setProperty('--count', members.length);
        for (const material of members) {
            const tile = make('button', 'material');
            tile.dataset.element = material.key;
            tile.append(picture(material), make('span', '', material.label));
            tile.addEventListener('click', () => pick(material.key));
            tiles.set(material, tile);
        }
        row.append(...members.map(m => tiles.get(m)));
        section.append(make('h2', '', name), row);
        sections.set(key, section);
    }
    scroller.prepend(...sections.values());

    let found = [];
    function refresh() {
        found = search(input.value, filters, group);
        const groups = new Set(found.map(m => m.group));
        for (const [material, tile] of tiles) tile.hidden = !found.includes(material);
        for (const [key, section] of sections) section.hidden = !groups.has(key);
        for (const [key, tab] of tabs) tab.setAttribute('aria-pressed', key === group);
        for (const [name, chip] of chips) chip.setAttribute('aria-pressed', filters.includes(name));
        none.hidden = found.length > 0;
        scroller.scrollTop = 0;
    }
    function showFilters(on) {
        $('library-filters').hidden = !on;
        filterButton.setAttribute('aria-expanded', on);
    }
    function reset() {
        input.value = '';
        group = null;
        filters = [];
        refresh();
    }
    reset();

    // --- Opening, choosing and closing ---

    const menu = slideMenu({
        button, panel, scroller, items: '.material', blocks: true,
        choose: tile => pick(tile.dataset.element),
        doubleTap: () => game.swapElement(),
        // The finger covers what it points at, so its name takes the place of the search.
        over: tile => {
            panel.classList.toggle('sliding', !!tile);
            if (tile) under.replaceChildren(picture(BY_KEY[tile.dataset.element]), tile.textContent);
            panel.dispatchEvent(new CustomEvent('slide', { detail: { tile, touch: menu.touch } })); // for its card
        },
        opened: () => {
            // Where it stands on the bottom edge, fewer results must not make it sink.
            panel.style.setProperty('--tall', '0px');
            panel.style.setProperty('--tall', `${panel.offsetHeight}px`);
        },
        // On a touch screen this would bring up the keyboard.
        stays: () => { if (matchMedia('(hover: hover)').matches) input.focus({ preventScroll: true }); },
        closed: () => {
            if (panel.contains(document.activeElement)) document.activeElement.blur();
            showFilters(false);
            reset();
        }
    });
    function pick(key) {
        menu.close();
        game.setElement(key);
    }

    input.addEventListener('input', refresh);
    filterButton.addEventListener('click', () => {
        const on = $('library-filters').hidden;
        if (!on) filters = [];
        showFilters(on);
        refresh();
    });
    none.querySelector('button').addEventListener('click', reset);
    panel.addEventListener('contextmenu', e => { if (e.target !== input) e.preventDefault(); });
    window.addEventListener('keydown', e => {
        if (!menu.open) return;
        if (e.key === 'Escape') {
            menu.close();
            if (menu.byKey) button.focus({ preventScroll: true });
        } else if (e.key === 'Enter' && e.target === input && found.length) {
            e.preventDefault();
            pick(best(input.value, found).key);
        }
    });

    // The keyboard of a phone lies over the page. The library moves up with it.
    window.visualViewport?.addEventListener('resize', () => {
        const covered = innerHeight - visualViewport.height * visualViewport.scale;
        document.documentElement.style.setProperty('--keyboard', `${covered > 80 ? Math.round(covered) : 0}px`);
    });

    let shown = null;
    game.addEventListener('change', () => {
        if (game.element === shown) return;
        shown = game.element;
        const material = BY_KEY[shown];
        inHand.src = iconOf(material);
        button.dataset.tip = material.label;
        button.setAttribute('aria-label', `Material: ${material.label}`);
        for (const [m, tile] of tiles) tile.setAttribute('aria-pressed', m === material);
    });
    return menu;
}
