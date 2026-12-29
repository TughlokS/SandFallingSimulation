const TOOL_KEYS = { b: 'brush', e: 'eraser', f: 'fill', i: 'picker' };

export function setupKeyboard(game, clearHold, dialog) {
    let sizing = null; // { code, timer } while [ or ] is held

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
        else if (key === 'd') { if (!e.repeat) clearHold.start(); }
        else if (key === '[') startSizing(e.code, -1);
        else if (key === ']') startSizing(e.code, 1);
        else return;
        e.preventDefault();
    });

    window.addEventListener('keyup', e => {
        const key = e.key.toLowerCase();
        if (e.code === sizing?.code) stopSizing();
        if (key === 'd') clearHold.stop();
        if (key === 'control' || key === 'meta') document.body.classList.remove('show-shortcuts');
    });

    // Key releases never arrive after switching windows.
    window.addEventListener('blur', () => {
        stopSizing();
        clearHold.stop();
        game.endStroke();
        document.body.classList.remove('show-shortcuts');
    });
}
