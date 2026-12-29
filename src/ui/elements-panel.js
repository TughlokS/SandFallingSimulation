// The element list and the popup with every element, both built from one table.

import { MATERIALS, GROUPS, cssColor } from '../elements.js';

function elementButton(material, onPick) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'element';
    button.dataset.element = material.key;
    const dot = document.createElement('span');
    dot.className = material.glow ? 'dot glow' : 'dot';
    dot.style.setProperty('--color', cssColor(material));
    const label = document.createElement('span');
    label.className = 'label';
    label.textContent = material.label;
    button.append(dot, label);
    button.addEventListener('click', () => onPick(material.key));
    return button;
}

export function setupElements(game) {
    const list = document.getElementById('element-list');
    const dialog = document.getElementById('element-dialog');
    const tabs = document.getElementById('element-tabs');
    const grid = document.getElementById('element-grid');

    list.append(...MATERIALS.map(m => elementButton(m, key => game.setElement(key))));
    const cards = MATERIALS.map(m => elementButton(m, key => { game.setElement(key); dialog.close(); }));
    grid.append(...cards);

    const showGroup = group => {
        for (const tab of tabs.children) tab.setAttribute('aria-pressed', tab.dataset.group === group);
        cards.forEach((card, i) => { card.hidden = group !== 'all' && MATERIALS[i].group !== group; });
    };
    for (const group of ['all', ...GROUPS]) {
        const tab = document.createElement('button');
        tab.type = 'button';
        tab.dataset.group = group;
        tab.textContent = group[0].toUpperCase() + group.slice(1);
        tab.addEventListener('click', () => showGroup(group));
        tabs.append(tab);
    }
    showGroup('all');

    document.getElementById('all-elements').addEventListener('click', () => dialog.showModal());
    document.getElementById('close-dialog').addEventListener('click', () => dialog.close());
    // A modal dialog covers the canvas, so this click can't draw as well.
    dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });

    let shown = null;
    game.addEventListener('change', () => {
        if (game.element === shown) return;
        shown = game.element;
        for (const button of document.querySelectorAll('.element')) {
            button.setAttribute('aria-pressed', button.dataset.element === shown);
        }
        const active = list.querySelector('[aria-pressed="true"]');
        const a = active.getBoundingClientRect(), b = list.getBoundingClientRect();
        if (a.top < b.top || a.bottom > b.bottom || a.left < b.left || a.right > b.right) {
            active.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
        }
    });
    return dialog;
}
