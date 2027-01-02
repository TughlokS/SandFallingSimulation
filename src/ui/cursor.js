// The brush ring and the small label beside it, with the thermometer. Both follow a
// mouse or pen. For touch, only the label shows, above a finger that holds the picker.

import { TYPE, BY_KEY, BY_ID } from '../elements.js';
import { CELL_SIZE } from '../tool-state.js';
import { iconOf } from './library.js';
import { makeHeatScale } from './heat-scale.js';

export const READ_MS = 120; // what is measured changes no more often than this, so it can be read
const ZOOM_MS = 500; // the label shows the zoom for this long after the last step
const ABOVE_FINGER = 56; // pixels

export const degrees = celsius => `${celsius < 0 ? '\u2212' : ''}${Math.abs(celsius).toLocaleString('en')} \u00b0C`;
export const describeCell = ({ type, celsius, state }) =>
    `${type === TYPE.EMPTY ? 'Air' : BY_ID[type].label}, ${degrees(celsius)}${state && `, ${state}`}`;

export function setupCursor(game, stage) {
    const ring = document.getElementById('cursor');
    const label = document.getElementById('cursor-label');
    const labelIcon = label.querySelector('use');
    const picture = label.querySelector('img');
    const labelSize = label.querySelector('.size');
    const reading = label.querySelector('.reading');
    const icon = ring.querySelector('use');
    let x = 0, y = 0, visible = false, dirty = true, labelWidth = 0, probing = false, readAt = 0;

    // In the heat view, the label is about the material under the mouse, with its place on the scale.
    const scale = makeHeatScale();
    let scaled = false;
    label.append(scale.node);
    const setScaled = on => { scaled = on; label.classList.toggle('scaled', on); };

    const inHand = () => game.tool === 'eraser' ? null : BY_KEY[game.element];
    let shown = null;
    const show = material => {
        if (material === shown) return;
        shown = material;
        picture.hidden = !material;
        if (material) picture.src = iconOf(material);
    };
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
        if (scaled !== game.heatView) readAt = 0;
        if (!probing && !scaled) show(inHand());
        labelSize.textContent = size ?? '';
        labelWidth = label.offsetWidth;
        dirty = true;
    });

    const zoomText = label.querySelector('.zoom b');
    let zoomTimer = null;
    const setZooming = on => {
        label.classList.toggle('zooming', on);
        labelWidth = label.offsetWidth;
        dirty = true;
    };
    game.addEventListener('zoomed', () => {
        zoomText.textContent = CELL_SIZE.short(game.cellSize);
        setZooming(true);
        clearTimeout(zoomTimer);
        zoomTimer = setTimeout(setZooming, ZOOM_MS, false);
    });

    // Returns true when the text changed.
    const read = (atX, atY) => {
        const now = performance.now();
        if (now - readAt < READ_MS) return false;
        readAt = now;
        const at = game.tool === 'picker' ? game.pickableAt(atX, atY) : game.temperatureAt(atX, atY);
        // Beside a mouse, reading the empty air all the time would only be in the way.
        const text = at && (probing || at.type !== TYPE.EMPTY) ? describeCell(at) : '';
        const material = at && at.type !== TYPE.EMPTY ? BY_ID[at.type] : null, scales = game.heatView && material !== null;
        if (text === reading.textContent && scales === scaled) return false;
        reading.textContent = text;
        setScaled(scales);
        if (scales) scale.show(at.celsius);
        show(probing || scales ? material : inHand());
        labelWidth = label.offsetWidth;
        return true;
    };

    function showProbe(probe) {
        if (!probe !== !probing) {
            probing = !!probe;
            readAt = 0;
            reading.textContent = '';
            label.classList.toggle('probing', probing);
            if (!probing) {
                setScaled(false);
                return show(inHand());
            }
        }
        read(probe.x, probe.y);
        const above = probe.y - ABOVE_FINGER - label.offsetHeight;
        label.style.transform = `translate(${Math.max(8, Math.min(innerWidth - labelWidth - 8, probe.x - labelWidth / 2))}px, ${above < 8 ? probe.y + ABOVE_FINGER : above}px)`;
    }

    // Moved at most once per frame, with transforms only.
    game.addEventListener('frame', () => {
        if (game.probe || probing) return showProbe(game.probe);
        if (!visible) return;
        if (!read(x, y) && !dirty) return;
        dirty = false;
        const size = game.size ? game.size * game.cellSize : 0;
        const gap = Math.max(20, size / 2 + 15);
        ring.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
        const right = x + gap + labelWidth + 8 < window.innerWidth;
        label.style.transform = `translate(${right ? x + gap : Math.max(8, x - gap - labelWidth)}px, ${Math.max(8, y - 15)}px)`;
    });
}
