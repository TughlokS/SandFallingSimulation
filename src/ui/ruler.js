// The slider of every setting: marks that glide past a fixed line, and a bubble beside it
// with the material in hand at the size it will have in the world.

import { BY_ID } from '../elements.js';
import { stillColor } from '../render/colors.js';
import { positionOf, valueAt, pictureOf, noise } from './ruler-shapes.js';

const TRAVEL = 360, MARKS = 40;       // pixels from one end to the other, and the marks on them
const LONG = 18, SHORT = 10;          // pixels
const GLIDE_MS = 45;
const GAP = 10, MARGIN = 8;           // pixels from the bubble to the ruler, and to the edge of the screen
const BUBBLE = 44, AROUND = 18;       // pixels: its smallest size, and the room around what is in it
const DARK = 220;                     // red, green and blue together. Darker materials get a light edge.
const FILLS = 0.7;                    // a bubble never gets larger than this share of the screen
const TAP_PX = 4, DOUBLE_TAP_MS = 350;

const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
const still = matchMedia('(prefers-reduced-motion: reduce)');

// host: the element it goes into, which is hidden while the ruler is
// lies: says if the ruler lies across, or stands up
// cellSize: says how large a cell is on the screen
// material: says what is in hand, from elements.js
// change: gets the new value
export function createRuler({ host, lies, cellSize, material, change }) {
    host.insertAdjacentHTML('beforeend', `
        <div class="ruler">
            <div class="words" aria-hidden="true"><span></span><b></b></div>
            <svg aria-hidden="true"><path class="marks"/><path class="line"/></svg>
            <input type="range">
        </div>
        <div class="bubble" aria-hidden="true"><canvas></canvas><small></small></div>`);
    const ruler = host.querySelector('.ruler'), name = ruler.querySelector('span'), number = ruler.querySelector('b');
    const svg = ruler.querySelector('svg'), marks = ruler.querySelector('.marks'), line = ruler.querySelector('.line');
    const input = ruler.querySelector('input'); // for the keyboard and for screen readers
    const bubble = host.querySelector('.bubble'), canvas = bubble.querySelector('canvas'), scale = bubble.querySelector('small');
    const ctx = canvas.getContext('2d');

    let tool = null, setting = null, value = 0;
    let shown = 0;     // where the ruler is drawn, 0 to 1
    let drag = null;   // { from, at }: where the pointer started, and where the ruler is under it
    let raf = 0, drawnAt = 0, tappedAt = -Infinity;

    const visible = () => host.offsetWidth > 0;
    const travel = () => setting.travel ?? TRAVEL;

    // --- Drawing ---

    function drawMarks() {
        const across = lies(), length = across ? svg.clientWidth : svg.clientHeight, thick = across ? svg.clientHeight : svg.clientWidth;
        const count = setting.marks ?? MARKS, isLong = setting.isLong ?? (i => i % 5 === 0);
        let path = '';
        for (let i = 0; i <= count; i++) {
            const at = length / 2 + (i / count - shown) * travel();
            if (at < 0 || at > length) continue;
            const long = isLong(i) ? LONG : SHORT;
            path += across ? `M${at.toFixed(1)} ${(thick - long) / 2}v${long}` : `M8 ${(length - at).toFixed(1)}h${long}`;
        }
        marks.setAttribute('d', path);
        line.setAttribute('d', across ? `M${length / 2} 2V${thick - 2}` : `M6 ${length / 2}h24`);
    }

    // The ruler glides to where it belongs, except under a finger.
    function settle(now) {
        raf = 0;
        if (!visible()) return;
        const target = positionOf(setting, value), left = target - shown;
        const near = still.matches || Math.abs(left) * travel() < 0.5;
        shown = near ? target : shown + left * (1 - Math.exp(-Math.min(50, Math.max(0, now - drawnAt)) / GLIDE_MS));
        drawnAt = now;
        drawMarks();
        if (!near) raf = requestAnimationFrame(settle);
    }
    function glide() {
        if (raf || drag?.moved) return;
        drawnAt = performance.now();
        raf = requestAnimationFrame(settle);
    }

    function drawGrains(share, cell, { type, width, height, covers }) {
        canvas.classList.toggle('dark', BY_ID[type].color.reduce((sum, v) => sum + v) < DARK);
        canvas.width = width;
        canvas.height = height;
        canvas.style.width = `${width * cell * share}px`;
        canvas.style.height = `${height * cell * share}px`;
        const image = ctx.createImageData(width, height), pixels = new Int32Array(image.data.buffer);
        const midX = width >> 1, midY = height >> 1;
        for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i++) {
            if (covers(x, y)) pixels[i] = stillColor(type, noise(x - midX, y - midY));
        }
        ctx.putImageData(image, 0, 0);
    }

    // Left of a ruler that stands up, and above one that lies across, or below it where there
    // is more room. What would fill the screen is drawn smaller, and says so.
    function drawBubble() {
        const cell = cellSize(), picture = pictureOf(tool, value, cell, material());
        const wide = picture.width * cell, high = picture.height * cell;
        const needs = (tool === 'jet' ? Math.hypot(wide, high) : Math.max(wide, high)) + AROUND;
        const box = ruler.getBoundingClientRect(), from = host.getBoundingClientRect(), across = lies();
        const above = box.top - GAP - MARGIN, below = innerHeight - box.bottom - GAP - MARGIN;
        const under = across && above < needs && below > above;
        const room = Math.min(across ? Math.max(above, below) : box.left - GAP - MARGIN, Math.min(innerWidth, innerHeight) * FILLS);
        const share = Math.min(1, Math.max(1, room - AROUND) / (needs - AROUND));
        const size = Math.max(BUBBLE, (needs - AROUND) * share + AROUND);
        drawGrains(share, cell, picture);
        scale.textContent = share < 0.995 ? `${Math.round(share * 100)}%` : '';
        const inside = (v, screen) => clamp(v, MARGIN, Math.max(MARGIN, screen - size - MARGIN));
        const x = across ? inside(host.dataset.bubble === 'start' ? box.left : box.left + (box.width - size) / 2, innerWidth) : box.left - GAP - size;
        const y = across ? (under ? box.bottom + GAP : box.top - GAP - size) : inside(box.top + (box.height - size) / 2, innerHeight);
        bubble.style.cssText = `width:${size}px;height:${size}px;left:${x - from.left}px;top:${y - from.top}px`;
    }

    // --- What it is set to ---

    // Which setting it is for. now is its value.
    function fit(newTool, newSetting, now) {
        tool = newTool;
        setting = newSetting;
        for (const key of ['min', 'max', 'step']) input[key] = setting[key];
        input.setAttribute('aria-label', setting.label);
        name.textContent = setting.label;
        value = null;
        show(now);
    }
    function show(now) {
        if (now !== value) {
            value = now;
            input.value = value;
            input.setAttribute('aria-valuetext', setting.says(value));
        }
        if (visible()) { draw(); glide(); }
    }
    function draw() {
        const across = lies();
        ruler.classList.toggle('across', across);
        input.setAttribute('aria-orientation', across ? 'horizontal' : 'vertical');
        number.textContent = across ? setting.says(value) : setting.short(value);
        drawBubble();
    }
    // Call this when it has come up: it starts where it belongs.
    function opened() {
        drag = null;
        shown = positionOf(setting, value);
        draw();
        drawMarks();
    }

    const choose = now => { if (now !== value) change(now); };

    // --- Dragging. The marks go along with the pointer, like a dial under a finger. ---

    const along = e => lies() ? -e.clientX : e.clientY;
    function startDrag(e) {
        drag = { from: along(e) / travel() - shown, x: e.clientX, y: e.clientY, moved: false };
    }
    function moveDrag(e) {
        if (!drag) return;
        if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) <= TAP_PX) return;
        drag.moved = true;
        const at = along(e) / travel();
        shown = clamp(at - drag.from, 0, 1);
        drag.from = at - shown; // so that turning back at an end works at once
        drawMarks();
        choose(valueAt(setting, shown));
    }
    function endDrag() {
        if (!drag) return;
        drag = null;
        glide();
    }

    ruler.addEventListener('pointerdown', e => {
        if (e.button !== 0 || drag) return;
        ruler.setPointerCapture(e.pointerId);
        startDrag(e);
    });
    ruler.addEventListener('pointermove', moveDrag);
    ruler.addEventListener('pointerup', e => {
        // Two taps put it back to how it was at first.
        const tapped = drag && !drag.moved, again = tapped && e.timeStamp - tappedAt < DOUBLE_TAP_MS;
        tappedAt = tapped && !again ? e.timeStamp : -Infinity;
        endDrag();
        if (again) choose(setting.start);
    });
    ruler.addEventListener('pointercancel', endDrag);
    ruler.addEventListener('mousedown', e => e.preventDefault()); // keeps the keyboard where it is
    ruler.addEventListener('wheel', e => {
        e.preventDefault();
        if (e.deltaY !== 0) choose(clamp(value + (e.deltaY > 0 ? -1 : 1) * setting.step, setting.min, setting.max));
    }, { passive: false });
    input.addEventListener('input', () => choose(Number(input.value)));

    return { input, fit, show, opened, startDrag, moveDrag, endDrag };
}
