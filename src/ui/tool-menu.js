// The small panel that a right click opens. It holds the setting of the tool in hand.

import { SETTINGS } from '../tool-state.js';

const GAP = 6, MARGIN = 8; // pixels from the cursor, and from the edge of the window

// Give a slider the range and the name of a setting.
export function fitSlider(slider, { label, min, max, step }) {
    slider.min = min;
    slider.max = max;
    slider.step = step;
    slider.setAttribute('aria-label', label);
}
// Move it there. Returns what that is called, which screen readers say too.
export function moveSlider(slider, setting, value) {
    const words = setting.says(value);
    slider.value = value;
    slider.setAttribute('aria-valuetext', words);
    return words;
}

export function setupToolMenu(game, stage, showHint) {
    const menu = document.getElementById('tool-menu');
    const slider = menu.querySelector('input'), label = menu.querySelector('.label'), value = menu.querySelector('.value');
    let tool = null; // null while it is closed

    const close = () => {
        tool = null;
        menu.hidden = true;
        slider.blur(); // or the arrow keys would still go to it
    };
    const show = () => { value.textContent = moveSlider(slider, SETTINGS[tool], game.tools.settings[tool]); };

    function open(clientX, clientY) {
        tool = game.tool;
        fitSlider(slider, SETTINGS[tool]);
        label.textContent = SETTINGS[tool].label;
        show();
        menu.hidden = false;
        const x = Math.min(clientX + GAP, innerWidth - menu.offsetWidth - MARGIN);
        const y = Math.min(clientY + GAP, innerHeight - menu.offsetHeight - MARGIN);
        menu.style.transform = `translate(${Math.max(MARGIN, x)}px, ${Math.max(MARGIN, y)}px)`;
        slider.focus({ preventScroll: true });
    }

    stage.addEventListener('contextmenu', e => {
        e.preventDefault();
        // A long press on a touch screen is how you draw.
        if (e.pointerType === 'touch' || game.aim || game.tools.stroke) return;
        if (SETTINGS[game.tool]) open(e.clientX, e.clientY);
        else showHint('This tool has no settings');
    });
    menu.addEventListener('contextmenu', e => e.preventDefault());
    // A click beside the slider would take the arrow keys away from it.
    menu.addEventListener('mousedown', e => { if (e.target !== slider) e.preventDefault(); });
    slider.addEventListener('input', () => game.changeSetting(tool, Number(slider.value)));

    // The cursor is still beside the panel when it opens, so the wheel works there too.
    for (const place of [stage, menu]) place.addEventListener('wheel', e => {
        if (!tool) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.deltaY !== 0) game.nudge(e.deltaY > 0 ? -1 : 1);
    }, { passive: false, capture: true });

    // Anything else closes it. A click goes on to where it landed, so it draws at once.
    window.addEventListener('pointerdown', e => { if (tool && !menu.contains(e.target)) close(); }, { capture: true });
    window.addEventListener('keydown', e => { if (tool && ['Escape', 'Enter', 'Tab'].includes(e.key)) close(); });
    window.addEventListener('resize', close);
    game.addEventListener('change', () => { if (tool) tool === game.tool ? show() : close(); });
}
