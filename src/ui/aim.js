// The rubber band, the edges of the spread and the values while aiming the jet.

import { BY_KEY, cssColor } from '../elements.js';
import { describe, spreadFor } from '../sim/jet.js';
import { degrees, describeCell, READ_MS } from './cursor.js';

const short = v => v < 10 ? v.toFixed(1) : `${Math.round(v)}`;
const voltage = v => v < 1e6 ? `${short(v / 1e3)} kV` : `${short(v / 1e6)} MV`;

const GAP = 26, MARGIN = 8; // pixels between the values and the cursor, and to the edge of the screen

export function setupAim(game) {
    const $ = id => document.getElementById(id);
    const edges = [...document.querySelectorAll('.aim-edge')];
    const band = $('aim-band'), nozzle = $('aim-nozzle'), end = $('aim-end'), info = $('aim-info'), controls = $('controls');
    const force = $('aim-force'), heat = $('aim-heat'), speed = $('aim-speed'), effect = $('aim-effect'), hits = $('aim-hits');
    let shown = false, readAt = 0;

    const put = (node, text) => { if (node.textContent !== text) node.textContent = text; };

    function drawBand(aim, material) {
        const dx = aim.toX - aim.fromX, dy = aim.toY - aim.fromY, from = `translate(${aim.fromX}px, ${aim.fromY}px)`;
        const color = cssColor(material), length = Math.min(aim.full, Math.hypot(dx, dy)), angle = Math.atan2(dy, dx);
        band.style.setProperty('--color', color);
        nozzle.style.setProperty('--color', color);
        nozzle.style.transform = `${from} translate(-50%, -50%)`;
        // Like a real band, it gets thinner as it stretches. It ends at full force, also when
        // the cursor goes on.
        band.style.width = `${length}px`;
        band.style.height = `${6 - 4 * aim.force}px`;
        band.style.opacity = 0.35 + 0.65 * aim.force;
        band.style.transform = `${from} rotate(${angle}rad) translateY(-50%)`;
        end.style.setProperty('--color', color);
        end.style.transform = `translate(${aim.fromX + Math.cos(angle) * length}px, ${aim.fromY + Math.sin(angle) * length}px) translate(-50%, -50%)`;
        end.classList.toggle('full', aim.force === 1);

        const shooting = game.tool === 'jet' && aim.force > 0;
        edges.forEach((edge, k) => {
            edge.hidden = !shooting;
            if (!shooting) return;
            const side = (k ? 1 : -1) * spreadFor(material.shot, aim.force, game.spread);
            edge.style.transform = `${from} rotate(${Math.atan2(-dy, -dx) + side}rad)`;
        });
    }

    function write(aim, material) {
        put(force, aim.force > 0 ? `${Math.max(1, Math.round(aim.force * 100))}` : '0');
        if (game.tool !== 'jet' || aim.force === 0) {
            put(heat, material.label);
            put(speed, game.tool === 'jet' ? 'Pull back to aim' : 'Solid, let go to draw it');
            put(effect, '');
            put(hits, '');
            readAt = 0;
            return;
        }
        const jet = describe(material.id, aim.force, game.spread), bolt = jet.volts !== undefined;
        put(heat, bolt ? voltage(jet.volts) : degrees(jet.celsius));
        const reach = bolt && jet.reach < Infinity && `about ${short(jet.reach)} m`; // the full beam has no end
        const carries = bolt && (jet.celsius === null ? `Reaches ${reach}` : `${degrees(jet.celsius)}${reach ? `, reaches ${reach}` : ''}`);
        put(speed, `${bolt ? carries : `${short(jet.metersPerSecond)} m/s`}${aim.locked ? ' \u00b7 locked' : ''}`);
        put(effect, jet.effect);
        const now = performance.now();
        if (now - readAt < READ_MS) return;
        readAt = now;
        const at = game.aimedAt();
        put(hits, at ? describeCell(at) : 'Hits nothing');
    }

    // On the side the cursor was pulled to, because the jet leaves on the other one.
    function besideCursor(aim, w, h) {
        const dx = aim.toX - aim.fromX, dy = aim.toY - aim.fromY;
        // The side that was asked for, or the other one when there is no room.
        const place = (at, size, screen, after) => {
            const far = at + GAP, near = at - GAP - size;
            return (after ? far + size < screen - MARGIN : near < MARGIN) ? far : near;
        };
        return Math.abs(dx) >= Math.abs(dy)
            ? [aim.toX - w / 2, place(aim.toY, h, innerHeight, dy >= 0)]
            : [place(aim.toX, w, innerWidth, dx >= 0), aim.toY - h / 2];
    }

    // Fingers hide what is under them, and a short pull leaves no room beside them. So on
    // touch screens the values sit at the top, or at the bottom when the hand is up there.
    function awayFromFinger(aim, w, h) {
        const bar = controls.getBoundingClientRect(), stage = game.stage.getBoundingClientRect();
        const barOnTop = bar.top < innerHeight / 2;
        const top = barOnTop ? bar.bottom + MARGIN : MARGIN;
        const busy = Math.min(aim.fromY, aim.toY) < top + h + GAP;
        return [(innerWidth - w) / 2, busy ? (barOnTop ? stage.bottom : bar.top) - MARGIN - h : top];
    }

    game.addEventListener('frame', () => {
        const aim = game.aim;
        if (!aim !== !shown) {
            shown = !!aim;
            for (const node of [band, nozzle, end, info, ...edges]) node.hidden = !shown;
            document.body.classList.toggle('aiming', shown);
        }
        if (!aim) return;
        const material = BY_KEY[game.element];
        drawBand(aim, material);
        write(aim, material);
        const w = info.offsetWidth, h = info.offsetHeight;
        const [x, y] = (aim.touch ? awayFromFinger : besideCursor)(aim, w, h);
        const inside = (v, size, screen) => Math.round(Math.max(MARGIN, Math.min(screen - size - MARGIN, v)));
        info.style.transform = `translate(${inside(x, w, innerWidth)}px, ${inside(y, h, innerHeight)}px)`;
    });
}
