// The rubber band, the edges of the spread, the pill with the force and the temperature,
// and the tag where the jet hits.

import { BY_KEY, BY_ID, AMBIENT, cssColor } from '../elements.js';
import { describe, spreadFor } from '../sim/jet.js';
import { degrees, READ_MS } from './cursor.js';
import { iconOf } from './library.js';

const GAP = 26, MARGIN = 8;   // pixels between the pill and the cursor, and to the edge of the screen
const LEAD = 70;              // pixels from what is hit to its tag
const FOLLOW_MS = 60;         // the tag glides after what is hit, which jumps from cell to cell
const MISSED_MS = 300;        // it stays this long after the last hit, or it would flicker
const BRIGHT = 170;           // the border of the pill is at least this bright, also for oil

// The color of a material, light enough to show on a dark pill.
function brightColor({ color }) {
    const most = Math.max(...color);
    return most >= BRIGHT ? cssColor({ color }) : cssColor({ color: color.map(c => c + BRIGHT - most) });
}

export function setupAim(game) {
    const $ = id => document.getElementById(id);
    const edges = [...document.querySelectorAll('.aim-edge')];
    const band = $('aim-band'), nozzle = $('aim-nozzle'), end = $('aim-end');
    const info = $('aim-info'), charge = $('aim-charge'), force = $('aim-force'), heat = $('aim-heat');
    const tag = $('aim-hit'), line = $('aim-line'), dock = $('dock');
    const pictureOf = box => box.querySelector('img');
    let shown = false, holds = null, readAt = 0, hit = null, seen = null, hitAt = 0, movedAt = 0;

    // The dock stands on the right, or it is the bottom of a phone.
    const rightEdge = () => dock.offsetWidth < innerWidth / 2 ? dock.offsetLeft : innerWidth;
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
        if (holds !== material) {
            holds = material;
            pictureOf(info).src = iconOf(material);
            info.dataset.rarity = material.rarity;
            info.style.setProperty('--color', brightColor(material));
        }
        const shoots = game.tool === 'jet', percent = !shoots || aim.force === 0 ? 0 : Math.max(1, Math.round(aim.force * 100));
        put(force, shoots ? `${percent}` : '');
        charge.style.strokeDasharray = percent === 100 ? 'none' : `${percent} 200`; // none: full, without a seam
        // Loose bolts have no temperature of their own, so theirs is that of a spark.
        put(heat, !shoots ? 'Can\u2019t be shot' : percent === 0 ? 'Pull back'
            : degrees(describe(material.id, aim.force, game.spread).celsius ?? material.heat?.start ?? AMBIENT));
    }

    // What the jet hits, on a line that leads away from the jet. Only with a mouse: on a
    // phone there is no room for it.
    function drawHit(aim) {
        const now = performance.now();
        if (aim.touch || game.tool !== 'jet' || aim.force === 0) hit = null;
        else if (now - readAt >= READ_MS) {
            readAt = now;
            const at = game.aimedAt();
            if (at) {
                hitAt = now;
                if (!hit) seen = null;
                hit = at;
                pictureOf(tag).src = iconOf(BY_ID[at.type]);
                put(tag.querySelector('span'), `${degrees(at.celsius)}${at.state && `, ${at.state}`}`);
            } else if (now - hitAt > MISSED_MS) hit = null;
        }
        tag.hidden = line.hidden = !hit;
        if (!hit) return;
        const glide = seen ? 1 - Math.exp((movedAt - now) / FOLLOW_MS) : 1;
        seen ??= { x: hit.clientX, y: hit.clientY };
        seen.x += (hit.clientX - seen.x) * glide;
        seen.y += (hit.clientY - seen.y) * glide;
        movedAt = now;

        const w = tag.offsetWidth, h = tag.offsetHeight, right = rightEdge();
        const fits = side => side > 0 ? seen.x + LEAD + w + MARGIN <= right : seen.x - LEAD - w >= MARGIN;
        const onward = aim.toX <= aim.fromX ? 1 : -1, side = fits(onward) || !fits(-onward) ? onward : -onward;
        // On the side the jet comes from, it has to stand clear of it.
        const x = Math.max(MARGIN, Math.min(right - MARGIN - w, side > 0 ? seen.x + LEAD : seen.x - LEAD - w));
        const lift = side === onward ? 0 : LEAD * (seen.y > innerHeight / 2 ? -1 : 1);
        const y = Math.max(MARGIN + h / 2, Math.min(innerHeight - MARGIN - h / 2, seen.y + lift));
        tag.style.transform = `translate(${x}px, ${y - h / 2}px)`;
        const dx = (side > 0 ? x : x + w) - seen.x, dy = y - seen.y;
        line.style.width = `${Math.hypot(dx, dy)}px`;
        line.style.transform = `translate(${seen.x}px, ${seen.y}px) rotate(${Math.atan2(dy, dx)}rad)`;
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
        const stage = game.stage.getBoundingClientRect();
        const busy = Math.min(aim.fromY, aim.toY) < MARGIN + h + GAP;
        return [(stage.width - w) / 2, busy ? stage.bottom - MARGIN - h : MARGIN];
    }

    game.addEventListener('frame', () => {
        const aim = game.aim;
        if (!aim !== !shown) {
            shown = !!aim;
            for (const node of [band, nozzle, end, info, ...edges]) node.hidden = !shown;
            document.body.classList.toggle('aiming', shown);
            hit = null;
            tag.hidden = line.hidden = true;
        }
        if (!aim) return;
        const material = BY_KEY[game.element];
        drawBand(aim, material);
        write(aim, material);
        drawHit(aim);
        const w = info.offsetWidth, h = info.offsetHeight;
        const [x, y] = (aim.touch ? awayFromFinger : besideCursor)(aim, w, h);
        const inside = (v, size, screen) => Math.round(Math.max(MARGIN, Math.min(screen - size - MARGIN, v)));
        info.style.transform = `translate(${inside(x, w, rightEdge())}px, ${inside(y, h, innerHeight)}px)`;
    });
}
