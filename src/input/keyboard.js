const TOOL_KEYS = { b: 'brush', e: 'eraser', f: 'fill', i: 'picker' };

export function setupKeyboard(game, clearHold, library, lockedJets, showHint) {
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
            game.nudge(direction * speed);
        };
        change();
        sizing = { code, timer: setInterval(change, 50) };
    }

    // Holding Ctrl, or Cmd, is the jet. Holding Alt shows the shortcuts.
    const holdJet = held => {
        if (held !== game.tools.jetHeld) stopSizing(); // or it would go on with the other tool
        game.holdJet(held);
    };
    const showShortcuts = shown => document.body.classList.toggle('show-shortcuts', shown);
    // Key presses and releases can get lost in another window. Every click knows better.
    window.addEventListener('pointerdown', e => holdJet(e.ctrlKey || e.metaKey), { capture: true });

    window.addEventListener('keydown', e => {
        if (library.open) return; // it has a search field
        const key = e.key.toLowerCase(); // works with Shift and Caps Lock
        if (key === 'alt') {
            showShortcuts(true);
            return e.preventDefault(); // or the browser opens its menu
        }
        if (key === 'control' || key === 'meta') return holdJet(true);
        if (key === 'shift') { if (game.aim) game.moveAim(game.aim.toX, game.aim.toY, true); return; }

        // These also work while Ctrl holds the jet.
        const withJet = e.ctrlKey && !e.metaKey && ['Space', 'ArrowLeft', 'ArrowRight', 'BracketLeft', 'BracketRight'].includes(e.code);
        if ((e.ctrlKey || e.metaKey) && !withJet) {
            if (key === 'z') e.shiftKey ? game.redo() : game.undo();
            else if (key === 'y') game.redo();
            else if (key === 'g') { if (!e.repeat) game.toggleGrid(); }
            else if (key === 'l' && !e.shiftKey && !e.altKey) { if (!e.repeat && !lockedJets.press()) return; } // without a jet it is the browser's
            else return; // leave every other browser shortcut alone
            return e.preventDefault();
        }
        if (e.altKey) return;

        // A focused button or slider handles its own keys.
        const control = e.target.closest?.('button, input');
        if (control && (control.type === 'range' ? e.code.startsWith('Arrow') : e.code === 'Space')) return;

        if (e.code === 'Space') { if (!e.repeat) game.togglePause(); }
        else if (e.code === 'ArrowLeft') game.stepBack();
        else if (e.code === 'ArrowRight') game.stepForward();
        else if (TOOL_KEYS[key]) game.setTool(TOOL_KEYS[key]);
        else if (key === 'h') { if (!e.repeat) game.toggleHeatView(); }
        else if (key === 'l') { if (!e.repeat && !lockedJets.press()) showHint('Press L while you shoot to lock the jet'); }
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
            showShortcuts(false);
        }
        if (key === 'shift' && game.aim) game.moveAim(game.aim.toX, game.aim.toY, false);
        if (e.code === sizing?.code) stopSizing();
        if (key === 'd') clearHold.stop();
        if (key === 'control' || key === 'meta') holdJet(e.ctrlKey || e.metaKey); // there are two of each
    });

    // Key releases never arrive after switching windows.
    window.addEventListener('blur', () => {
        holdJet(false);
        stopSizing();
        clearHold.stop();
        game.endStroke();
        showShortcuts(false);
    });
}
