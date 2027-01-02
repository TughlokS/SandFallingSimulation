// The cards about a material. With a mouse they show while Shift is held: a small one over
// the world, and a large one beside the library. A finger holds a material in the library, and
// can then move over the others.

import { TYPE, BY_KEY, BY_ID } from '../elements.js';
import { RARITIES, KINDS, ladder, traits } from './card-facts.js';
import { READ_MS, degrees } from './cursor.js';
import { make, iconOf } from './library.js';
import { makeHeatScale } from './heat-scale.js';
import { edgeScroll } from './slide-menu.js';

const SHIFT_MS = 150;   // a quick Shift + click never shows it
const HOLD_MS = 400;    // of a finger
const SLIP_PX = 10;     // a finger that moves further is scrolling
const STEADY_MS = 240;  // under the mouse, before the card changes to another material
const EMPTY_MS = 500;   // the same for nothing at all, or it would flicker in a stream of drops
const BETWEEN_MS = 200; // the mouse may cross a gap between two materials without losing the card
const STEP = 10;        // pixels it comes up by
const SWAP_MS = 180, LEAVE_MS = 140;     // LEAVE_MS: a bit longer than the transition in style.css
const GLIDE_MS = 40;    // it follows the mouse this closely
const LIGHT_MS = 150, LIGHT_FROM = 120;  // of the light on the foil, which starts beside the card
const LARGE = 224;      // pixels, the width of the large card, as in style.css
const GAP = 12, BESIDE = 26, ABOVE_FINGER = 18, MARGIN = 8; // pixels

const still = matchMedia('(prefers-reduced-motion: reduce)');

const glyph = group => {
    const box = make('span', 'glyph');
    box.innerHTML = `<svg><use href="#icon-${group}"/></svg>`;
    return box;
};

const inside = (v, size, screen) => Math.max(MARGIN, Math.min(screen - size - MARGIN, v));

// One card, large or small. It fades in and out where it stands, glides when it has to
// move, and fades from one material to the next.
function makeCard(large) {
    const card = make('div', `material-card ${large ? 'large' : 'small'}`), shell = make('div', 'shell');
    card.hidden = true;
    card.setAttribute('aria-hidden', 'true');
    card.append(shell);
    document.body.append(card);
    const scale = makeHeatScale(); // only for a reading in the heat view
    let written = '', numbers = [], width = 0, height = 0, on = false, leaving = 0;
    let x = 0, y = 0, shine = 0, movedAt = 0, placed = false;

    function draw(material, rows, sweep, scaled) {
        const img = make('img');
        img.src = iconOf(material);
        img.alt = '';
        img.decoding = 'sync';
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

        const face = make('div', sweep ? 'face foil sweep' : 'face foil'), skin = make('div', 'skin');
        if (large) {
            const chips = make('div', 'chips'), foot = make('div', 'foot'), head = make('div', 'head');
            chips.append(...traits(material).map(name => make('span', '', name)));
            head.append(name, kind);
            foot.append(make('span', '', RARITIES[material.rarity - 1]), pips);
            face.append(img, head, list, chips, foot);
        } else {
            const head = make('div', 'head'), names = make('div');
            names.append(name, kind);
            head.append(img, names, pips);
            face.append(head, list);
            if (scaled) face.append(scale.node);
        }
        skin.dataset.rarity = material.rarity;
        skin.style.setProperty('--tint', material.color.join(', '));
        skin.append(face);
        return skin;
    }

    function write(material, reading, sweep) {
        const rows = ladder(material, reading);
        // The temperature changes all the time, so only its text does.
        const scaled = reading !== null && reading.scaled, says = `${material.key} ${rows.map(r => r.text)} ${scaled}`;
        if (scaled) scale.show(reading.celsius);
        if (says === written) return rows.forEach(({ celsius }, i) => {
            const text = degrees(celsius);
            if (numbers[i].textContent !== text) numbers[i].textContent = text;
        });
        written = says;
        const skin = draw(material, rows, sweep, scaled);
        if (!on) shell.replaceChildren(skin);
        else {
            shell.append(skin);
            skin.animate({ opacity: [0, 1] }, { duration: SWAP_MS, easing: 'ease-out' })
                .onfinish = () => { while (skin.previousSibling) skin.previousSibling.remove(); };
        }
        height = skin.offsetHeight;
        shell.style.height = `${height}px`;
        skin.style.height = '100%'; // it grows and shrinks along with the card
    }

    return {
        // where(width, height) says where it stands: x and y, and from, the way to what it is
        // about. light is where the light on the foil is, 0 to 100, or nothing for a sweep.
        show(material, reading, where, light) {
            if (!on) {
                clearTimeout(leaving);
                if (card.hidden) { written = ''; placed = false; }
                card.hidden = false;
                width = card.offsetWidth;
            }
            write(material, reading, light === undefined);
            const to = where(width, height), now = performance.now();
            const toX = inside(to.x, width, innerWidth), toY = inside(to.y, height, innerHeight);
            const glide = tau => placed && !still.matches ? 1 - Math.exp((movedAt - now) / tau) : 1;
            const near = (from, to, part) => Math.abs(to - from) < 0.3 ? to : from + (to - from) * part;
            x = near(x, Math.round(toX), glide(GLIDE_MS));
            y = near(y, Math.round(toY), glide(GLIDE_MS));
            card.style.transform = `translate(${x}px, ${y}px)`;
            if (light !== undefined) {
                // It catches the light when it comes up.
                if (!placed && !still.matches) shine = LIGHT_FROM;
                shine = near(shine, light, placed || still.matches ? glide(LIGHT_MS) : 0);
                card.style.setProperty('--shine', `${shine.toFixed(1)}%`);
            }
            movedAt = now;
            if (!placed) { // start there at once, and not on the way to it
                shell.style.transition = 'none';
                card.style.setProperty('--from', to.from);
                shell.offsetWidth;
                shell.style.transition = '';
            }
            placed = on = true;
            card.classList.add('on');
        },
        hide() {
            if (!on) return;
            on = false;
            card.classList.remove('on');
            leaving = setTimeout(() => { card.hidden = true; shell.replaceChildren(); shell.style.height = ''; }, LEAVE_MS);
        }
    };
}

export function setupMaterialCard(game, stage, menu) {
    const small = makeCard(false), large = makeCard(true);
    const panel = document.getElementById('library'), scroller = document.getElementById('library-groups');
    let shown = null;

    // One card leaves while the other comes up.
    function show(card, ...what) {
        if (shown !== card) shown?.hide();
        shown = card;
        card.show(...what);
        document.body.classList.add('card-shown');
    }
    function hide() {
        if (!shown) return;
        shown.hide();
        shown = null;
        document.body.classList.remove('card-shown');
    }
    // Above a tile, or under it where there is no room.
    const atTile = tile => (width, height) => {
        const box = tile.getBoundingClientRect(), above = box.top - ABOVE_FINGER - height, x = box.left + (box.width - width) / 2;
        return above < MARGIN ? { x, y: box.bottom + ABOVE_FINGER, from: `0, ${-STEP}px` } : { x, y: above, from: `0, ${STEP}px` };
    };

    // --- Shift and the mouse ---

    let at = null, shiftAt = Infinity; // Infinity: Shift is up, or something else was pressed since
    let over = null, next = null, nextAt = 0, reading = null, readAt = 0, side = 'right', tileAt = 0;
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
        reading = type === TYPE.EMPTY ? null : { ...cell, scaled: game.heatView };
    }

    // It changes sides only when it has to.
    function besideMouse(width, height) {
        const fits = { right: at.x + BESIDE + width + MARGIN < innerWidth, left: at.x - BESIDE - width >= MARGIN };
        if (!shown) side = 'right';
        const other = side === 'right' ? 'left' : 'right';
        if (!fits[side] && fits[other]) side = other;
        const y = at.y - height / 2;
        return side === 'right' ? { x: at.x + BESIDE, y, from: `${-STEP}px, 0` } : { x: at.x - BESIDE - width, y, from: `${STEP}px, 0` };
    }

    game.addEventListener('frame', () => {
        const now = performance.now();
        if (now - shiftAt < SHIFT_MS || shiftAt === Infinity) return;
        const light = at && 100 - 100 * at.x / innerWidth; // the light on the foil goes along with the mouse
        const inLibrary = menu.open && at && panel.contains(at.target);
        const tile = inLibrary && at.target.closest?.('.material');
        if (tile && !tile.hidden) {
            tileAt = now;
            over = null;
            const box = panel.getBoundingClientRect(), material = BY_KEY[tile.dataset.element];
            if (box.left - GAP - LARGE < MARGIN) show(small, material, null, atTile(tile), light);
            else show(large, material, null, width => ({ x: box.left - GAP - width, y: box.top, from: `${STEP}px, 0` }), light);
        } else if (at && stage.contains(at.target)) {
            look(now);
            show(small, reading ? BY_ID[over.type] : BY_KEY[game.element], reading, besideMouse, light);
        } else if (!inLibrary || now - tileAt > BETWEEN_MS) hide();
    });

    // --- A finger ---

    // Holding a material brings up its card. From then on the finger reads: every material it
    // moves over shows its card at once, until it lets go.
    let finger = null, timer = 0, held = false, reads = false, under = null, underAt = 0;
    function read(tile) {
        if (tile === under) return;
        if (finger) {
            under?.classList.remove('over');
            tile?.classList.add('over');
        }
        if (!tile) underAt = performance.now();
        under = tile;
    }
    const readWhere = (x, y) => {
        const tile = document.elementFromPoint(x, y)?.closest('.material');
        read(tile && panel.contains(tile) ? tile : null);
    };
    const edge = edgeScroll(scroller, readWhere);
    function rest(tile) {
        clearTimeout(timer);
        if (!tile) return;
        timer = setTimeout(() => {
            reads = true;
            held = !!finger;
            read(tile);
        }, HOLD_MS);
    }
    function lift() {
        clearTimeout(timer);
        edge.stop();
        if (finger) under?.classList.remove('over');
        finger = under = null;
        reads = false;
        hide();
    }
    game.addEventListener('frame', () => {
        if (!reads) return;
        if (under) show(small, BY_KEY[under.dataset.element], null, atTile(under));
        else if (performance.now() - underAt > BETWEEN_MS) hide();
    });

    panel.addEventListener('pointerdown', e => {
        if (e.pointerType !== 'touch') { held = false; return; }
        if (finger) return; // a second one
        held = false;
        const tile = e.target.closest('.material');
        if (!tile) return;
        finger = { id: e.pointerId, x: e.clientX, y: e.clientY };
        edge.start();
        rest(tile);
    });
    panel.addEventListener('pointermove', e => {
        if (e.pointerId !== finger?.id) return;
        if (reads) {
            readWhere(e.clientX, e.clientY);
            edge.move(e.clientX, e.clientY);
        } else if (Math.hypot(e.clientX - finger.x, e.clientY - finger.y) > SLIP_PX) lift();
    });
    // A finger that reads doesn't scroll.
    panel.addEventListener('touchmove', e => { if (reads && e.cancelable) e.preventDefault(); }, { passive: false });
    // On window, because the finger can leave the panel, or have come in from the dock.
    for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, e => {
        if (e.pointerType === 'touch' && (!finger || e.pointerId === finger.id)) lift();
    });
    scroller.addEventListener('scroll', () => { if (!reads) clearTimeout(timer); });
    // Letting go after reading picks nothing.
    panel.addEventListener('click', e => {
        if (held && e.target.closest('.material')) { e.stopPropagation(); e.preventDefault(); }
        held = false;
    }, { capture: true });
    // Sliding in from the material button. Here letting go picks, and slide-menu.js marks the tile.
    panel.addEventListener('slide', ({ detail: { tile, touch } }) => {
        if (!touch) return;
        if (reads) read(tile);
        else rest(tile);
    });
}
