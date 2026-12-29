// The brush ring and the small label beside it. Both follow a mouse or pen, and
// stay hidden for touch.

import { BY_KEY, cssColor } from '../elements.js';

export function setupCursor(game, stage) {
    const ring = document.getElementById('cursor');
    const label = document.getElementById('cursor-label');
    const labelIcon = label.querySelector('use');
    const dot = label.querySelector('.dot');
    const labelSize = label.querySelector('.size');
    const icon = ring.querySelector('use');
    let x = 0, y = 0, visible = false, dirty = true, labelWidth = 0;

    const setVisible = on => {
        if (on === visible) return;
        visible = on;
        ring.classList.toggle('visible', on);
        label.classList.toggle('visible', on);
    };

    stage.addEventListener('pointermove', e => {
        if (e.pointerType === 'touch') return setVisible(false);
        x = e.clientX; y = e.clientY;
        dirty = true;
        setVisible(true);
    });
    stage.addEventListener('pointerleave', () => setVisible(false));

    game.addEventListener('change', () => {
        const size = game.size;
        ring.dataset.tool = game.tool;
        ring.style.setProperty('--size', size ? `${size * game.cellSize}px` : '24px');
        ring.classList.toggle('crosshair', size > 10);
        if (!size) icon.setAttribute('href', `#icon-${game.tool}`);
        labelIcon.setAttribute('href', `#icon-${game.tool}`);
        dot.hidden = game.tool === 'eraser';
        dot.style.setProperty('--color', cssColor(BY_KEY[game.element]));
        labelSize.textContent = size ?? '';
        labelWidth = label.offsetWidth;
        dirty = true;
    });

    // Moved at most once per frame, with transforms only.
    game.addEventListener('frame', () => {
        if (!dirty || !visible) return;
        dirty = false;
        const size = game.size ? game.size * game.cellSize : 0;
        const gap = Math.max(20, size / 2 + 15);
        ring.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
        const right = x + gap + labelWidth + 8 < window.innerWidth;
        label.style.transform = `translate(${right ? x + gap : Math.max(8, x - gap - labelWidth)}px, ${Math.max(8, y - 15)}px)`;
    });
}
