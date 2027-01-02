// The panel with all shortcuts, for devices with a mouse. The game and the shortcuts go on behind
// it. The same list is in the table of the README.

import { make } from './library.js';

// Each line has its keys and what they do. One column of the panel has two groups.
const GROUPS = [
    [['Tools', [
        [['B'], 'Brush'],
        [['E'], 'Eraser'],
        [['F'], 'Fill'],
        [['I'], 'Picker'],
        [['Hold Ctrl'], 'Jet']
    ]], ['Jet', [
        [['L'], 'Lock while shooting'],
        [['Shift + L'], 'Stop all locked jets'],
        [['Hold Shift'], 'Keep the force, only turn']
    ]]],
    [['Materials', [
        [['Wheel'], 'Next material'],
        [['Middle click'], 'Pick under the mouse'],
        [['X'], 'Last material'],
        [['Hold Shift'], 'Material card']
    ]], ['Drawing', [
        [['[', ']'], 'Size of the tool'],
        [['Alt + wheel'], 'Size with the wheel'],
        [['Right click'], 'Size panel'],
        [['Shift + click'], 'Line from the last point'],
        [['Shift + drag'], 'Straight line']
    ]]],
    [['View', [
        [['G'], 'Grid'],
        [['Ctrl + wheel'], 'Zoom at the mouse'],
        [['Middle drag'], 'Move the view sideways'],
        [['H'], 'Heat view'],
        [['?'], 'This panel']
    ]], ['Time', [
        [['Space'], 'Pause'],
        [['Left', 'Right'], 'One frame back or on'],
        [['Ctrl Z'], 'Undo'],
        [['Ctrl Y'], 'Redo'],
        [['Hold D'], 'Clear all']
    ]]]
];

export function setupShortcuts() {
    const panel = document.getElementById('shortcuts'), button = document.getElementById('shortcuts-button');
    const mouse = matchMedia('(hover: hover)'); // style.css hides the button without one
    for (const groups of GROUPS) {
        const column = make('div');
        for (const [name, lines] of groups) {
            const list = make('dl');
            for (const [keys, does] of lines) {
                const term = make('dt');
                term.append(...keys.map(key => make('kbd', '', key)));
                list.append(term, make('dd', '', does));
            }
            column.append(make('h2', '', name), list);
        }
        panel.append(column);
    }

    let closing = false; // the press that closed it is still down
    function show(open) {
        panel.hidden = !open;
        button.setAttribute('aria-expanded', open);
    }
    const toggle = () => show(panel.hidden && mouse.matches);

    button.addEventListener('click', toggle);
    // A press beside it only closes it, and neither draws nor opens the panel of the right click.
    window.addEventListener('pointerdown', e => {
        closing = false;
        if (panel.hidden || panel.contains(e.target) || button.contains(e.target)) return;
        show(false);
        if (!e.target.closest('#stage, #locked-jets')) return;
        closing = true;
        e.stopPropagation();
    }, { capture: true });
    window.addEventListener('contextmenu', e => {
        if (!closing && !panel.contains(e.target)) return;
        closing = false;
        e.preventDefault();
        e.stopPropagation();
    }, { capture: true });
    window.addEventListener('keydown', e => { if (e.key === 'Escape') show(false); });
    return { toggle };
}
