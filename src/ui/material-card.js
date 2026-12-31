// The cards about a material. With a mouse they show while Shift is held: a small one over
// the world, and a large one beside the library. A finger holds a material in the library.

import { TYPE, BY_KEY, BY_ID } from '../elements.js';
import { RARITIES, KINDS, ladder, traits } from './card-facts.js';
import { READ_MS, degrees } from './cursor.js';
import { make, iconOf } from './library.js';

const SHIFT_MS = 150;   // a quick Shift + click never shows it
const HOLD_MS = 400;    // of a finger
const SLIP_PX = 10;     // a finger that moves further is scrolling
const STEADY_MS = 240;  // under the mouse, before the card changes to another material
const EMPTY_MS = 500;   // the same for nothing at all, or it would flicker in a stream of drops
const LARGE = 224;      // pixels, the width of the large card, as in style.css
const GAP = 12, BESIDE = 26, ABOVE_FINGER = 18, MARGIN = 8; // pixels

const glyph = group => {
    const box = make('span', 'glyph');
    box.innerHTML = `<svg><use href="#icon-${group}"/></svg>`;
    return box;
};

export function setupMaterialCard(game, stage, menu) {
    const card = document.getElementById('material-card'), face = card.querySelector('.face');
    const panel = document.getElementById('library'), scroller = document.getElementById('library-groups');
    let written = '', numbers = [], width = 0, height = 0;

    function write(material, large, reading) {
        const rows = ladder(material, reading);
        // The temperature changes all the time, so only its text does.
        const says = `${material.key} ${large} ${rows.map(r => r.text)}`;
        if (says === written) return rows.forEach(({ celsius }, i) => {
            const text = degrees(celsius);
            if (numbers[i].textContent !== text) numbers[i].textContent = text;
        });
        written = says;
        card.className = large ? 'large' : 'small';
        card.dataset.rarity = material.rarity;
        card.style.setProperty('--tint', material.color.join(', '));

        const img = make('img');
        img.src = iconOf(material);
        img.alt = '';
        const name = make('b', 'name', material.label), kind = make('span', 'kind', KINDS[material.group]);
        kind.prepend(glyph(material.group));
        const pips = make('span', 'pips');
        pips.append(...RARITIES.map((_, i) => make('i', i < material.rarity ? 'on' : '')));
        const list = make('div', 'rows');
        list.append(...rows.map(({ celsius, text, now }) => {
            const row = make('div', now ? 'now' : '');
            row.append(make('i'), make('b', '', degrees(celsius)), make('span', '', text));
            return row;
        }));
        numbers = [...list.querySelectorAll('b')];
        if (large) {
            const chips = make('div', 'chips'), foot = make('div', 'foot'), head = make('div', 'head');
            chips.append(...traits(material).map(name => make('span', '', name)));
            head.append(name, kind);
            foot.append(make('span', '', RARITIES[material.rarity - 1]), pips);
            face.replaceChildren(img, head, list, chips, foot);
        } else {
            const head = make('div', 'head'), names = make('div');
            names.append(name, kind);
            head.append(img, names, pips);
            face.replaceChildren(head, list);
        }
    }

    function show(material, large, reading, sweep) {
        const appears = card.hidden;
        card.hidden = false;
        const before = written;
        write(material, large, reading);
        if (appears) document.body.classList.add('card-shown');
        if (appears || sweep) face.classList.toggle('sweep', !!sweep);
        if (appears || written !== before) { width = card.offsetWidth; height = card.offsetHeight; }
    }
    function hide() {
        if (card.hidden) return;
        card.hidden = true;
        document.body.classList.remove('card-shown');
    }
    const inside = (v, size, screen) => Math.round(Math.max(MARGIN, Math.min(screen - size - MARGIN, v)));
    const place = (x, y) => {
        card.style.transform = `translate(${inside(x, width, innerWidth)}px, ${inside(y, height, innerHeight)}px)`;
    };
    // Above a tile, or under it where there is no room.
    function placeAt(tile) {
        const box = tile.getBoundingClientRect(), above = box.top - ABOVE_FINGER - height;
        place(box.left + (box.width - width) / 2, above < MARGIN ? box.bottom + ABOVE_FINGER : above);
    }

    // --- Shift and the mouse ---

    let at = null, shiftAt = Infinity; // Infinity: Shift is up, or something else was pressed since
    let over = null, next = null, nextAt = 0, reading = null, readAt = 0;
    const letGo = () => { shiftAt = Infinity; over = null; hide(); };

    window.addEventListener('pointermove', e => {
        if (e.pointerType !== 'touch') at = { x: e.clientX, y: e.clientY, target: e.target };
    });
    document.documentElement.addEventListener('pointerleave', () => { at = null; });
    window.addEventListener('keydown', e => {
        if (e.key !== 'Shift') letGo();
        else if (!e.repeat && !game.aim && !game.tools.stroke) shiftAt = performance.now();
    }, { capture: true });
    window.addEventListener('keyup', e => { if (e.key === 'Shift') letGo(); });
    window.addEventListener('pointerdown', letGo, { capture: true });
    window.addEventListener('blur', letGo);

    // What the card over the world is about. What the mouse only passes, and what falls
    // through under it, doesn't count.
    function look(now) {
        if (over && now - readAt < READ_MS) return;
        readAt = now;
        const cell = game.temperatureAt(at.x, at.y), type = cell?.type ?? TYPE.EMPTY;
        if (type !== next) { next = type; nextAt = now; }
        const wait = type === TYPE.EMPTY ? EMPTY_MS : STEADY_MS;
        if (over && type !== over.type && now - nextAt < wait) return;
        over = { type };
        reading = type === TYPE.EMPTY ? null : cell;
    }

    game.addEventListener('frame', () => {
        const now = performance.now();
        if (now - shiftAt < SHIFT_MS || shiftAt === Infinity) return;
        const tile = menu.open && at?.target.closest?.('.material');
        if (tile && !tile.hidden) {
            over = null;
            const box = panel.getBoundingClientRect(), material = BY_KEY[tile.dataset.element];
            const large = box.left - GAP - LARGE >= MARGIN;
            show(material, large, null);
            if (large) place(box.left - GAP - width, box.top);
            else placeAt(tile);
        } else if (at && stage.contains(at.target)) {
            look(now);
            show(reading ? BY_ID[over.type] : BY_KEY[game.element], false, reading);
            const right = at.x + BESIDE + width + MARGIN < innerWidth;
            place(right ? at.x + BESIDE : at.x - BESIDE - width, at.y - height / 2);
        } else return hide();
        // The light on the foil goes along with the mouse.
        card.style.setProperty('--shine', `${100 - 100 * at.x / innerWidth}%`);
    });

    // --- A finger ---

    let finger = null, timer = 0, held = false;
    function rest(tile) {
        clearTimeout(timer);
        hide();
        held = false;
        if (!tile) return;
        timer = setTimeout(() => {
            held = true;
            show(BY_KEY[tile.dataset.element], false, null, true);
            placeAt(tile);
        }, HOLD_MS);
    }
    const lift = () => { finger = null; clearTimeout(timer); hide(); };

    panel.addEventListener('pointerdown', e => {
        held = false;
        if (e.pointerType !== 'touch') return;
        const tile = e.target.closest('.material');
        rest(tile);
        finger = tile && { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    panel.addEventListener('pointermove', e => {
        if (e.pointerId === finger?.id && !held && Math.hypot(e.clientX - finger.x, e.clientY - finger.y) > SLIP_PX) lift();
    });
    // On window, because the finger can leave the panel, or have come in from the dock.
    for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, e => { if (e.pointerType === 'touch') lift(); });
    scroller.addEventListener('scroll', () => { if (!held) clearTimeout(timer); });
    // Letting go after reading picks nothing.
    panel.addEventListener('click', e => {
        if (held && e.target.closest('.material')) { e.stopPropagation(); e.preventDefault(); }
        held = false;
    }, { capture: true });
    // Sliding in from the material button.
    panel.addEventListener('slide', e => rest(e.detail.touch ? e.detail.tile : null));
}
