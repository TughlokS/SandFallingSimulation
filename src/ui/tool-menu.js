// The small panel that a right click opens. It holds the setting of the tool in hand.

import { BY_KEY } from '../elements.js';
import { SETTINGS } from '../tool-state.js';
import { createRuler } from './ruler.js';

const GAP = 6, MARGIN = 8; // pixels from the cursor, and from the edge of the window

export function setupToolMenu(game, stage, showHint) {
    const menu = document.getElementById('tool-menu');
    let tool = null; // null while it is closed
    const ruler = createRuler({
        host: menu, lies: () => true, cellSize: () => game.cellSize, material: () => BY_KEY[game.element],
        change: value => game.changeSetting(tool, value)
    });

    const close = () => {
        tool = null;
        menu.hidden = true;
        ruler.input.blur(); // or the arrow keys would still go to it
    };

    function open(clientX, clientY) {
        tool = game.tool;
        ruler.fit(tool, SETTINGS[tool], game.tools.settings[tool]);
        menu.hidden = false;
        const x = Math.min(clientX + GAP, innerWidth - menu.offsetWidth - MARGIN);
        const y = Math.min(clientY + GAP, innerHeight - menu.offsetHeight - MARGIN);
        menu.style.transform = `translate(${Math.max(MARGIN, x)}px, ${Math.max(MARGIN, y)}px)`;
        ruler.opened();
        ruler.input.focus({ preventScroll: true });
    }

    stage.addEventListener('contextmenu', e => {
        e.preventDefault();
        // A long press on a touch screen is how you draw.
        if (e.pointerType === 'touch' || game.aim || game.tools.stroke) return;
        if (SETTINGS[game.tool]) open(e.clientX, e.clientY);
        else showHint('This tool has no settings');
    });
    menu.addEventListener('contextmenu', e => e.preventDefault());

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
    game.addEventListener('change', () => {
        if (!tool) return;
        if (tool === game.tool) ruler.show(game.tools.settings[tool]);
        else close();
    });
}
