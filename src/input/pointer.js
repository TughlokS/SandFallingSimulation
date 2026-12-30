// Mouse, pen and touch all arrive as pointer events, so there is one code path.

import { MATERIALS } from '../elements.js';

export function setupPointer(game, stage, onCantShoot) {
    let active = null; // the pointer that is drawing

    const cell = e => game.cellAt(e.clientX, e.clientY);

    stage.addEventListener('pointerdown', e => {
        if (e.button !== 0 || active !== null) return;
        if (game.tool === 'jet' && !game.beginAim(e.clientX, e.clientY, e.shiftKey, e.pointerType === 'touch')) return onCantShoot();
        active = e.pointerId;
        stage.setPointerCapture(e.pointerId); // keeps following outside the stage
        if (game.aim) return;
        if (game.tool === 'picker' && e.pointerType === 'touch') return game.moveProbe(e.clientX, e.clientY);
        const { x, y } = cell(e);
        game.beginStroke(x, y, e.shiftKey);
    });

    stage.addEventListener('pointermove', e => {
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

    const end = e => {
        if (e.pointerId !== active) return;
        active = null;
        game.endProbe(e.type === 'pointerup');
        game.endStroke();
    };
    stage.addEventListener('pointerup', end);
    stage.addEventListener('pointercancel', end);
    stage.addEventListener('lostpointercapture', end);

    stage.addEventListener('wheel', e => {
        e.preventDefault();
        if (e.deltaY === 0) return;
        const down = e.deltaY > 0;
        if (e.ctrlKey || e.metaKey) {
            if (game.size) game.setSize(game.tool, game.size + (down ? -1 : 1));
            return;
        }
        const now = MATERIALS.findIndex(m => m.key === game.element);
        game.setElement(MATERIALS[(now + (down ? 1 : -1) + MATERIALS.length) % MATERIALS.length].key);
    }, { passive: false });
}
