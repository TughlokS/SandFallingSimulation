// Mouse, pen and touch all arrive as pointer events, so there is one code path.

import { nextMaterial } from '../tool-state.js';
import { ZoomSteps } from '../view.js';

const CLICK_MOVES = 4; // pixels that a middle click may move
const LINE = 40; // pixels, for browsers whose wheel counts in lines

// lock: lets the jet that is being aimed go on by itself
export function setupPointer(game, stage, wheelTurned, lock) {
    const zoom = new ZoomSteps();
    let active = null; // the pointer that is drawing
    let middle = null;  // where the middle button went down, { id, x, y, left }, left is where the view was
    let moving = false; // the middle button drags the view
    let locking = false; // the right button just locked a jet, so it opens no menu

    const cell = e => game.cellAt(e.clientX, e.clientY);

    stage.addEventListener('pointerdown', e => {
        locking = false;
        if (e.pointerType === 'touch' && active !== null && game.aim) return lock(); // a second finger
        if (e.button === 1 && active === null) {
            e.preventDefault();
            middle = { id: e.pointerId, x: e.clientX, y: e.clientY, left: game.from };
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

    // More than a click with the middle button moves the view, where part of the world is hidden.
    const letGo = () => {
        if (moving) game.settle();
        middle = null;
        moving = false;
        stage.classList.remove('moving');
    };
    function moveView(e) {
        if (!(e.buttons & 4)) return letGo(); // another button is still down, so nothing else tells
        if (!moving) {
            if (Math.hypot(e.clientX - middle.x, e.clientY - middle.y) <= CLICK_MOVES) return;
            if (!game.canMoveView) return letGo();
            moving = true;
            stage.classList.add('moving');
        }
        game.moveView(middle.left + (middle.x - e.clientX) / game.cellSize);
    }

    stage.addEventListener('pointermove', e => {
        if (e.pointerId === middle?.id) moveView(e);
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
        const { x, y } = game.cellAt(middle.x, middle.y), clicked = !moving;
        letGo();
        if (clicked) game.pickMaterialAt(x, y);
    });
    for (const type of ['pointercancel', 'lostpointercapture']) stage.addEventListener(type, letGo);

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
        if (e.altKey) return game.nudge(down ? -1 : 1);
        if (e.ctrlKey) {
            // Pinching a touchpad arrives as a wheel with Ctrl that nobody holds.
            const pixels = e.deltaMode === 0 ? e.deltaY : e.deltaY * LINE, pinch = !game.tools.jetHeld;
            const way = zoom.take(pixels, pinch, e.timeStamp);
            if (way !== 0 && !middle) game.zoomAt(way, e.clientX);
            return;
        }
        game.setElement(nextMaterial(game.element, down ? 1 : -1));
        wheelTurned();
    }, { passive: false });
}
