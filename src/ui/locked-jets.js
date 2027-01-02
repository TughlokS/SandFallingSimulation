// What shows of the jets that fire by themselves: the dot they come out of, and beside it a circle
// with the material, which opens to a pill near the mouse or after a tap.
// Near the mouse, or after a tap, there is a ring around the dot with a handle that turns the
// jet. A click on the dot brings the pull line back, and dragging the end of that changes the force.

import { BY_ID, cssColor } from '../elements.js';
import { fullPull, forceFor, pullFor, NO_FORCE_PX } from '../tool-state.js';
import { MOST_LOCKED } from '../locked-jets.js';
import { drawBand, makePill } from './aim.js';
import { make } from './library.js';

const NEAR = 56;           // pixels from the dot at which the mouse brings up the ring
const MOVES_FROM = 4, FINGER_MOVES_FROM = 8; // pixels; less than that is a click
const SNAPS = Math.PI / 12;  // Shift turns in steps of 15 degrees
const STEP = Math.PI / 6;  // where the handle or the pill has no room, it goes around the dot by this much
const WEAKEST = 0.01;      // a locked jet never stops firing because of a short pull
const TURN = 24, PILL = [140, 32], BUTTONS = 50; // pixels, as in style.css: the handle, the pill, and the buttons under that
const CIRCLE = 28, AWAY = 33, CLEAR = 13; // pixels: the pill while it is small, from the dot to its middle, and at least to its edge
const GLIDE_MS = 70;       // the pill follows the jet
const NEW_MS = 1500;       // a new one doesn't shrink before this
const MARGIN = 8, INSIDE = 4; // pixels to the edge of the screen, for the pill and for the dot

const coarse = matchMedia('(pointer: coarse)'), still = matchMedia('(prefers-reduced-motion: reduce)');
const ringSize = () => coarse.matches ? 46 : 34; // pixels from the dot to the handle, as in style.css

export function setupLockedJets(game, stage, showHint) {
    const layer = document.getElementById('locked-jets'), dock = document.getElementById('dock'), firstPill = document.getElementById('aim-info');
    const views = new Map(); // one for each jet, by its id
    let open = null;         // { id, touch, line }: the one that was clicked or tapped, and if its pull line shows
    let drag = null;         // { id, what, pointer, node, ... }, what is 'dot', 'turn' or 'end'
    let mouse = null;
    let box = null;          // where the stage is, in this frame

    // --- What one jet looks like ---

    function copyOf(id) {
        const node = document.getElementById(id).cloneNode(true);
        node.removeAttribute('id');
        node.removeAttribute('style'); // where it was while aiming
        node.hidden = false;
        return node;
    }

    function makeView() {
        const all = make('div', 'locked-jet'), ring = make('i', 'locked-ring'), turn = make('div', 'locked-turn'), info = make('div', 'locked-info');
        const band = copyOf('aim-band'), end = copyOf('aim-end'), dot = copyOf('aim-nozzle'), pill = copyOf('aim-info');
        pill.querySelector('svg').insertAdjacentHTML('afterend', '<svg class="locked-small" viewBox="0 0 28 28"><circle cx="14" cy="14" r="12.5"/><path class="aim-charge" d="M14 1.500A12.500 12.500 0 0 1 14 26.500A12.500 12.500 0 0 1 14 1.500" pathLength="100"/></svg>');
        const buttons = make('div', 'locked-buttons'), aim = make('button', '', 'Aim'), stop = make('button', '', 'Stop');
        turn.innerHTML = '<svg><use href="#icon-turn"/></svg>';
        aim.type = stop.type = 'button';
        aim.dataset.does = 'aim';
        stop.dataset.does = 'stop';
        buttons.append(aim, stop);
        info.append(pill, buttons);
        all.append(ring, band, turn, dot, end, info);
        layer.append(all);
        return { all, ring, band, end, turn, dot, info, aim, write: makePill(pill), since: performance.now(), last: '',
            x: 0, y: 0, endX: 0, endY: 0, turnX: 0, turnY: 0, aside: 0, pillTurn: 0, toX: 0, toY: 0, offX: null, offY: null, movedAt: 0 };
    }

    // Is there room for a box, on the stage and beside the dock?
    function fits(x, y, width, height, margin) {
        if (x < box.left + margin || y < box.top + margin || x + width > box.right - margin || y + height > box.bottom - margin) return false;
        const d = dock.getBoundingClientRect();
        return x + width < d.left - margin || x > d.right + margin || y + height < d.top - margin || y > d.bottom + margin;
    }

    // The handle is on the side that one pulls to. Where that is off the screen, it stands aside.
    function asideOf(view, back) {
        const far = ringSize(), half = TURN / 2;
        return [0, 1, -1, 2, -2, 3, -3, 4, -4].map(steps => steps * STEP).find(aside =>
            fits(view.x + Math.cos(back + aside) * far - half, view.y + Math.sin(back + aside) * far - half, TURN, TURN, 0)) ?? 0;
    }

    // Beside the stream, and rather above it than under it, because most of what is shot falls.
    // The circle is right behind the dot. Returns where it or the pill is, from the dot.
    function placePill(view, angle, small, buttons) {
        const [width, height] = small ? [CIRCLE, CIRCLE] : [PILL[0], PILL[1] + buttons];
        const d = dock.getBoundingClientRect(), clear = small ? CLEAR : ringSize() + (view.aside === 0 ? 4 : TURN / 2), inside = (v, size, low, high) => Math.max(low + MARGIN, Math.min(high - MARGIN - size, v));
        const placeAt = turn => {
            const ux = Math.cos(angle + turn), uy = Math.sin(angle + turn), away = small ? AWAY : Math.abs(ux) * width / 2 + Math.abs(uy) * height / 2 + clear + 4;
            const y = inside(view.y + uy * away - height / 2, height, box.top, box.bottom), besideDock = view.x < d.left && y + height > d.top - MARGIN && y < d.bottom + MARGIN;
            const x = inside(view.x + ux * away - width / 2, width, box.left, besideDock ? Math.min(box.right, d.left) : box.right);
            const besideX = Math.max(x - view.x, 0, view.x - x - width), besideY = Math.max(y - view.y, 0, view.y - y - height);
            return Math.hypot(besideX, besideY) >= clear && fits(x, y, width, height, MARGIN - 1) && { turn, x: x - view.x, y: y - view.y };
        };
        const up = Math.cos(angle) >= 0 ? -STEP : STEP;
        // It stays on its side while the jet is turned.
        const turns = [...drag?.view === view ? [view.pillTurn] : [], ...(small ? [6, 5, -5, 4, -4, 3, -3, 2, -2] : [3, -3, 4, -4, 2, -2, 5, -5, 6]).map(steps => steps * up)];
        for (const turn of turns) {
            const place = placeAt(turn);
            if (!place) continue;
            view.pillTurn = turn;
            return [place.x, place.y];
        }
        return [view.toX, view.toY];
    }

    function draw(view, jet, near) {
        const { x, y, shown } = game.jetOnScreen(jet, box);
        view.all.hidden = !shown;
        if (!shown) return;
        const now = performance.now(), isOpen = open?.id === jet.id, line = isOpen && open.line, shows = near || isOpen;
        const touch = isOpen && open.touch, material = BY_ID[jet.type], small = !shows && now - view.since >= NEW_MS;
        const settled = view.offX !== null && view.offX === view.toX && view.offY === view.toY;
        const state = [jet.x, jet.up, jet.angle, jet.force, x, y, shows, line, touch, small, drag?.view === view, box.left, box.top, box.right, box.bottom].join();
        if (state === view.last && settled) return;
        view.last = state;

        view.x = x;
        view.y = y;
        const at = (px, py) => `translate(${px}px, ${py}px) translate(-50%, -50%)`, color = cssColor(material);
        view.all.classList.toggle('near', shows);
        view.all.classList.toggle('line', line);
        view.all.classList.toggle('touched', touch);
        view.all.classList.toggle('small', small);
        view.dot.style.setProperty('--color', color);
        view.dot.style.transform = view.ring.style.transform = at(x, y);

        const back = jet.angle + Math.PI, far = ringSize();
        if (drag?.view !== view) view.aside = asideOf(view, back);
        view.turnX = x + Math.cos(back + view.aside) * far;
        view.turnY = y + Math.sin(back + view.aside) * far;
        view.turn.style.transform = at(view.turnX, view.turnY);

        if (line) {
            const length = pullFor(jet.force, fullAt(view, back)), room = roomFor(view, back);
            const seen = Math.min(length, Math.max(room, 2 * NO_FORCE_PX));
            drawBand(view.band, view.end, x, y, back, seen, jet.force, color);
            view.endX = x + Math.cos(back) * seen;
            view.endY = y + Math.sin(back) * seen;
            view.length = length;
        }

        view.write(material, jet.force, jet.spread);
        view.aim.setAttribute('aria-pressed', line);
        [view.toX, view.toY] = placePill(view, jet.angle, small, touch ? BUTTONS : 0);
        const glide = view.offX === null || still.matches ? 1 : 1 - Math.exp((view.movedAt - now) / GLIDE_MS);
        const follow = (from, to) => glide === 1 || Math.abs(to - from) < 0.5 ? to : from + (to - from) * glide;
        view.offX = follow(view.offX, view.toX);
        view.offY = follow(view.offY, view.toY);
        view.movedAt = now;
        view.info.style.transform = `translate(${x + view.offX}px, ${y + view.offY}px)`;
    }

    const fullAt = (view, way) => fullPull(innerWidth, innerHeight, view.x, view.y, Math.cos(way), Math.sin(way));
    // How long the line can be until its end leaves the stage.
    function roomFor(view, way) {
        const ux = Math.cos(way), uy = Math.sin(way), to = (from, low, high, u) => u > 0.001 ? (high - from) / u : u < -0.001 ? (low - from) / u : Infinity;
        return Math.min(to(view.x, box.left + INSIDE, box.right - INSIDE, ux), to(view.y, box.top + INSIDE, box.bottom - INSIDE, uy));
    }

    game.addEventListener('frame', () => {
        const { jets } = game.world;
        if (jets.length === 0 && views.size === 0) return;
        box = stage.getBoundingClientRect();
        for (const [id, view] of views) if (!jets.some(jet => jet.id === id)) {
            view.all.remove();
            views.delete(id);
            if (open?.id === id) open = null;
            if (drag?.id === id) cancel();
        }
        // Only the one that is closest to the mouse gets a ring, and none while something is drawn.
        let nearest = drag?.id, least = NEAR;
        if (mouse && !drag && !game.aim && !game.tools.stroke) for (const jet of jets) {
            const at = game.jetOnScreen(jet, box), far = Math.hypot(at.x - mouse.x, at.y - mouse.y);
            if (at.shown && far < least) { least = far; nearest = jet.id; }
        }
        for (const jet of jets) {
            if (!views.has(jet.id)) views.set(jet.id, Object.assign(makeView(), { id: jet.id }));
            draw(views.get(jet.id), jet, jet.id === nearest);
        }
    });

    // --- Mouse and fingers ---

    const viewAt = target => [...views.values()].find(view => view.all.contains(target));
    const jetOf = id => game.world.jets.find(jet => jet.id === id);

    window.addEventListener('pointermove', e => {
        mouse = e.pointerType !== 'touch' && (stage.contains(e.target) || layer.contains(e.target)) ? { x: e.clientX, y: e.clientY } : null;
    });
    document.documentElement.addEventListener('pointerleave', () => { mouse = null; });
    // A press anywhere else puts the line and the buttons away, and goes on to where it landed.
    window.addEventListener('pointerdown', e => { if (open && viewAt(e.target)?.id !== open.id) open = null; }, { capture: true });
    window.addEventListener('keydown', e => { if (e.key === 'Escape') open = null; });

    layer.addEventListener('pointerdown', e => {
        const view = viewAt(e.target);
        if (e.button !== 0 || drag || !view || view.info.contains(e.target)) return;
        // They can lie over each other, so the closest one counts and not the one on top.
        const line = open?.id === view.id && open.line, handles = [['dot', view.x, view.y]];
        if (line) handles.push(['end', view.endX, view.endY]);
        else if (view.all.classList.contains('near')) handles.push(['turn', view.turnX, view.turnY]);
        const far = ([, x, y]) => Math.hypot(x - e.clientX, y - e.clientY);
        const [what] = handles.reduce((a, b) => far(b) < far(a) ? b : a), { angle } = jetOf(view.id);
        drag = { id: view.id, view, what, pointer: e.pointerId, node: e.target, fromX: e.clientX, fromY: e.clientY, touch: e.pointerType === 'touch', moved: false };
        // What is held stays under the same point of the pointer, so that nothing jumps.
        if (what === 'turn') drag.off = angle - Math.atan2(e.clientY - view.y, e.clientX - view.x);
        else {
            const back = angle + Math.PI;
            drag.offX = view.x + (what === 'end' ? Math.cos(back) * view.length : 0) - e.clientX;
            drag.offY = view.y + (what === 'end' ? Math.sin(back) * view.length : 0) - e.clientY;
        }
        e.target.setPointerCapture(e.pointerId);
        layer.classList.add('dragging');
    });

    layer.addEventListener('pointermove', e => {
        if (e.pointerId !== drag?.pointer) return;
        if (!drag.moved) {
            if (Math.hypot(e.clientX - drag.fromX, e.clientY - drag.fromY) < (drag.touch ? FINGER_MOVES_FROM : MOVES_FROM)) return;
            drag.moved = true;
            game.beforeJetChange();
            drag.jets = game.world.jets;
            if (drag.touch && open?.id !== drag.id) open = { id: drag.id, touch: true, line: false };
        }
        if (game.world.jets !== drag.jets) return cancel(); // undo, or a second finger, was faster
        change(drag, e);
        drag.jets = game.world.jets;
    });

    function change({ id, view, what, off, offX, offY }, e) {
        const snap = angle => e.shiftKey ? Math.round(angle / SNAPS) * SNAPS : angle;
        if (what === 'turn') return game.changeJet(id, { angle: snap(Math.atan2(e.clientY - view.y, e.clientX - view.x) + off) });
        const x = e.clientX + offX, y = e.clientY + offY;
        if (what === 'dot') return game.changeJet(id, game.jetPlaceAt(...game.clearOfDock(x, y, box), box));
        // Like aiming: Shift keeps the force, and too short a pull has no direction.
        const dx = x - view.x, dy = y - view.y, pull = Math.hypot(dx, dy), back = Math.atan2(dy, dx);
        if (pull <= NO_FORCE_PX) return e.shiftKey || game.changeJet(id, { force: WEAKEST });
        game.changeJet(id, e.shiftKey ? { angle: back + Math.PI } : { angle: back + Math.PI, force: Math.max(WEAKEST, forceFor(pull, fullAt(view, back))) });
    }

    // The dock would cover a dot, and then nobody could take hold of it again.
    game.clearOfDock = (x, y, { left, right, top, bottom }) => {
        x = Math.max(left + INSIDE, Math.min(right - INSIDE, x));
        y = Math.max(top + INSIDE, Math.min(bottom - INSIDE, y));
        const d = dock.getBoundingClientRect(), edge = 12;
        const under = d.left > innerWidth / 2 && x > d.left - edge && x < d.right + edge && y > d.top - edge && y < d.bottom + edge;
        return [under ? d.left - edge : x, y];
    };

    function cancel() {
        drag = null;
        layer.classList.remove('dragging');
    }
    const letGo = e => {
        if (e.pointerId !== drag?.pointer) return;
        const { id, what, moved, touch } = drag;
        cancel();
        if (moved) return game.changed();
        if (what !== 'dot' || e.type !== 'pointerup') return;
        if (touch) open = open?.id === id ? { ...open, line: !open.line } : { id, touch, line: false };
        else open = open?.id === id ? null : { id, touch, line: true };
    };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) layer.addEventListener(type, letGo);

    // Right after a drag, the browser may take a quick tap for the end of that and send no click. So
    // a finger counts when it lets go, and not by its click.
    layer.addEventListener('pointerup', e => {
        const button = e.pointerType === 'touch' && e.target.closest('button');
        if (button && button.contains(document.elementFromPoint(e.clientX, e.clientY))) press(button);
    });
    layer.addEventListener('click', e => {
        const button = e.pointerType !== 'touch' && e.target.closest('button');
        if (button) press(button);
    });
    function press(button) {
        const { does } = button.dataset, view = viewAt(button);
        if (does === 'stop') game.stopJet(view.id);
        else if (does === 'aim' && open) open = { ...open, line: !open.line };
    }
    layer.addEventListener('contextmenu', e => {
        e.preventDefault();
        const view = viewAt(e.target);
        if (view && e.pointerType !== 'touch' && !drag) game.stopJet(view.id); // a long press is how a finger drags
    });
    // The wheel does what it does beside the dot.
    layer.addEventListener('wheel', e => {
        e.preventDefault();
        stage.dispatchEvent(new WheelEvent('wheel', e));
    }, { passive: false });

    // --- Locking ---

    function lock() {
        const { aim } = game, from = firstPill.getBoundingClientRect(), jet = game.lockAim();
        if (jet === 'full') return showHint(`${MOST_LOCKED} locked jets are the most there can be`);
        if (typeof jet === 'string') return showHint('Nothing is firing yet');
        const touch = aim ? aim.touch : coarse.matches;
        showHint(touch ? 'Locked. Tap the dot to change or stop it' : 'Locked. Right click the dot to stop it');
        box = stage.getBoundingClientRect();
        const view = Object.assign(makeView(), { id: jet.id }), { x, y } = game.jetOnScreen(jet, box);
        // The pill glides over from where it was while aiming.
        if (from.width > 0) Object.assign(view, { offX: from.left - x, offY: from.top - y, movedAt: performance.now() });
        views.set(jet.id, view);
    }

    return {
        lock,
        // The key L. Without a shot, only Shift + L stops anything, so that an L that comes too late
        // doesn't. Returns false when there was nothing for it to do.
        press(shift) {
            const locks = game.mayLock, { length } = game.world.jets;
            if (locks && (game.aim || game.lastShot.jet || !shift || length === 0)) lock();
            else if (length === 0) return false;
            else if (shift) {
                game.stopJets();
                showHint('All jets stopped. Ctrl + Z brings them back');
            } else showHint('Press Shift + L to stop all jets');
            return true;
        }
    };
}
