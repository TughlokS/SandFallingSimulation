const TOOL_KEYS = { b: 'brush', e: 'eraser', f: 'fill', i: 'picker' };

export function setupKeyboard(game, clearHold, dialog) {
    let sizing = null; // { code, timer } while [ or ] is held

    // Tapping Alt switches the jet on and off. It has to be pressed and released on
    // its own, so Alt+Tab and other combinations do nothing.
    let altAlone = false;
    const tapJet = () => { altAlone = false; game.toggleJet(); };
    // Alt+click right away: switch before the click lands.
    window.addEventListener('pointerdown', () => { if (altAlone && !dialog.open) tapJet(); }, { capture: true });
    window.addEventListener('wheel', () => { altAlone = false; }, { capture: true, passive: true });

    const stopSizing = () => {
        if (sizing) clearInterval(sizing.timer);
        sizing = null;
    };

    function startSizing(code, direction) {
        if (sizing?.code === code) return;
        stopSizing();
        const since = performance.now();
        const change = () => {
            const held = performance.now() - since;
            const speed = held > 1500 ? 5 : held > 1000 ? 3 : held > 500 ? 2 : 1;
            if (game.size) game.setSize(game.tool, game.size + direction * speed);
        };
        change();
        sizing = { code, timer: setInterval(change, 50) };
    }

    window.addEventListener('keydown', e => {
        if (dialog.open) return;
        const key = e.key.toLowerCase(); // works with Shift and Caps Lock
        if (key === 'alt') {
            if (!e.repeat) altAlone = !e.ctrlKey && !e.metaKey && !e.shiftKey && !game.aim;
            return e.preventDefault(); // or the browser opens its menu
        }
        altAlone = false;
        if (key === 'control' || key === 'meta') return document.body.classList.add('show-shortcuts');

        if (e.ctrlKey || e.metaKey) {
            if (key === 'z') e.shiftKey ? game.redo() : game.undo();
            else if (key === 'y') game.redo();
            else if (key === 'g') { if (!e.repeat) game.toggleGrid(); }
            else return; // leave every other browser shortcut alone
            return e.preventDefault();
        }
        if (e.altKey) return;

        // A focused button or slider handles its own keys.
        const control = e.target.closest?.('button, input');
        if (control && (e.code === 'Space' || (control.type === 'range' && e.code.startsWith('Arrow')))) return;

        if (e.code === 'Space') { if (!e.repeat) game.togglePause(); }
        else if (e.code === 'ArrowLeft') game.stepBack();
        else if (e.code === 'ArrowRight') game.stepForward();
        else if (TOOL_KEYS[key]) game.setTool(TOOL_KEYS[key]);
        else if (key === 'shift') { if (game.aim) game.moveAim(game.aim.toX, game.aim.toY, true); return; }
        else if (key === 'h') { if (!e.repeat) game.toggleHeatView(); }
        else if (key === 'd') { if (!e.repeat) clearHold.start(); }
        else if (key === '[') startSizing(e.code, -1);
        else if (key === ']') startSizing(e.code, 1);
        else return;
        e.preventDefault();
    });

    window.addEventListener('keyup', e => {
        const key = e.key.toLowerCase();
        if (key === 'alt') {
            e.preventDefault();
            if (altAlone && !dialog.open) tapJet();
        }
        if (key === 'shift' && game.aim) game.moveAim(game.aim.toX, game.aim.toY, false);
        if (e.code === sizing?.code) stopSizing();
        if (key === 'd') clearHold.stop();
        if (key === 'control' || key === 'meta') document.body.classList.remove('show-shortcuts');
    });

    // Key releases never arrive after switching windows.
    window.addEventListener('blur', () => {
        altAlone = false;
        stopSizing();
        clearHold.stop();
        game.endStroke();
        document.body.classList.remove('show-shortcuts');
    });
}
