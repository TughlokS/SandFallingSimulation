// Mouse, pen and touch all arrive as pointer events, so there is one code path.

import { nextMaterial } from '../tool-state.js';

const CLICK_MOVES = 4; // pixels that a middle click may move

// lock: lets the jet that is being aimed go on by itself
export function setupPointer(game, stage, wheelTurned, lock) {
    let active = null; // the pointer that is drawing
    let middle = null;  // where the middle button went down, { id, x, y }
    let locking = false; // the right button just locked a jet, so it opens no menu

    const cell = e => game.cellAt(e.clientX, e.clientY);

    stage.addEventListener('pointerdown', e => {
        locking = false;
        if (e.pointerType === 'touch' && active !== null && game.aim) return lock(); // a second finger
        if (e.button === 1 && active === null) {
            e.preventDefault();
            middle = { id: e.pointerId, x: e.clientX, y: e.clientY };
            return stage.setPointerCapture(e.pointerId);
        }
        if (e.button !== 0 || active !== null) return;
        active = e.pointerId;
        stage.setPointerCapture(e.pointerId); // keeps following outside the stage
        const touch = e.pointerType === 'touch';
        if (game.tool === 'jet') return game.beginAim(e.clientX, e.clientY, e.shiftKey, touch);
        if (game.tool === 'picker' && touch) return game.moveProbe(e.clientX, e.clientY);
        const { x, y } = cell(e);
        game.beginStroke(x, y, e.shiftKey);
    });

    stage.addEventListener('pointermove', e => {
        if (e.pointerId === middle?.id && Math.hypot(e.clientX - middle.x, e.clientY - middle.y) > CLICK_MOVES) middle = null;
        if (e.pointerId !== active) return;
        if (game.aim) return game.moveAim(e.clientX, e.clientY, e.shiftKey);
        if (game.probe) return game.moveProbe(e.clientX, e.clientY);
        // Fast movements arrive in groups. Using every point keeps curves smooth.
        const points = e.getCoalescedEvents?.() ?? [];
        for (const p of points.length ? points : [e]) {
            const { x, y } = cell(p);
            game.moveStroke(x, y, e.shiftKey);
        }
    });

    // A middle click picks what was under the mouse when it went down.
    stage.addEventListener('pointerup', e => {
        if (e.pointerId !== middle?.id || e.button !== 1) return;
        const { x, y } = game.cellAt(middle.x, middle.y);
        middle = null;
        game.pickMaterialAt(x, y);
    });
    for (const type of ['pointercancel', 'lostpointercapture']) stage.addEventListener(type, () => { middle = null; });

    const end = e => {
        if (e.pointerId !== active) return;
        active = null;
        game.endProbe(e.type === 'pointerup');
        game.endStroke();
    };
    stage.addEventListener('pointerup', end);
    stage.addEventListener('pointercancel', end);
    stage.addEventListener('lostpointercapture', end);

    // While the left button is down, the right one sends no pointerdown.
    stage.addEventListener('mousedown', e => {
        if (e.button === 1) e.preventDefault(); // or the browser starts to scroll
        if (e.button !== 2 || !game.aim) return;
        locking = true;
        lock();
    });
    // Some systems only send this when the button is let go, and then the new dot can be under it.
    window.addEventListener('contextmenu', e => {
        if (!locking) return;
        locking = false;
        e.preventDefault();
        e.stopImmediatePropagation();
    }, { capture: true });

    stage.addEventListener('wheel', e => {
        e.preventDefault();
        if (e.deltaY === 0) return;
        const down = e.deltaY > 0;
        // Pinching a touchpad arrives as a wheel with Ctrl that nobody holds.
        const pinch = e.ctrlKey && !game.tools.jetHeld;
        if (e.altKey || pinch) return game.nudge(down ? -1 : 1);
        game.setElement(nextMaterial(game.element, down ? 1 : -1));
        wheelTurned();
    }, { passive: false });
}
