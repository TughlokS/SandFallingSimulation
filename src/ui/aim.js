// The rubber band and the values beside the cursor while aiming the jet.

import { BY_KEY, cssColor } from '../elements.js';
import { describe, spreadFor } from '../sim/jet.js';

export function setupAim(game) {
    const $ = id => document.getElementById(id);
    const edges = [...document.querySelectorAll('.aim-edge')];
    const band = $('aim-band'), nozzle = $('aim-nozzle'), info = $('aim-info');
    const name = $('aim-name'), force = $('aim-force'), detail = $('aim-detail'), effect = $('aim-effect');
    let shown = false;

    const put = (node, text) => { if (node.textContent !== text) node.textContent = text; };

    game.addEventListener('frame', () => {
        const aim = game.aim;
        if (!aim !== !shown) {
            shown = !!aim;
            for (const node of [band, nozzle, info, ...edges]) node.hidden = !shown;
            document.body.classList.toggle('aiming', shown);
        }
        if (!aim) return;
        const dx = aim.toX - aim.fromX, dy = aim.toY - aim.fromY;
        const color = cssColor(BY_KEY[game.element]);
        band.style.setProperty('--color', color);
        nozzle.style.setProperty('--color', color);
        nozzle.style.transform = `translate(${aim.fromX}px, ${aim.fromY}px) translate(-50%, -50%)`;
        // Like a real band, it gets thinner as it stretches.
        band.style.width = `${Math.hypot(dx, dy)}px`;
        band.style.height = `${6 - 4 * aim.force}px`;
        band.style.opacity = 0.35 + 0.65 * aim.force;
        band.style.transform = `translate(${aim.fromX}px, ${aim.fromY}px) rotate(${Math.atan2(dy, dx)}rad) translateY(-50%)`;

        const shooting = game.tool === 'jet' && aim.force > 0;
        edges.forEach((edge, k) => {
            edge.hidden = !shooting;
            if (!shooting) return;
            const side = (k ? 1 : -1) * spreadFor(BY_KEY[game.element].shot, aim.force, game.spread);
            edge.style.transform = `translate(${aim.fromX}px, ${aim.fromY}px) rotate(${Math.atan2(-dy, -dx) + side}rad)`;
        });
        if (game.tool !== 'jet') {
            put(name, BY_KEY[game.element].label);
            put(detail, 'Solid, let go to draw it');
            put(effect, '');
        } else if (aim.force > 0) {
            const jet = describe(BY_KEY[game.element].id, aim.force);
            const degrees = Math.round(Math.atan2(dy, -dx) * 180 / Math.PI + 360) % 360;
            const speed = jet.metersPerSecond;
            put(name, jet.name);
            put(force, `${Math.max(1, Math.round(aim.force * 100))}`);
            put(detail, `${speed < 10 ? speed.toFixed(1) : Math.round(speed)} m/s · ${degrees}°${aim.locked ? ' · locked' : ''}`);
            put(effect, jet.effect);
        } else {
            put(name, BY_KEY[game.element].label);
            put(force, '0');
            put(detail, 'Pull back to aim');
            put(effect, '');
        }
        // On the side the cursor was pulled to, because the jet leaves on the other one.
        // Fingers hide what is under them, so on touch screens the values sit above the finger.
        const w = info.offsetWidth, h = info.offsetHeight, gap = 26;
        const beside = at => {
            const right = at + gap, left = at - gap - w;
            const fits = dx >= 0 ? right + w < innerWidth - 8 : left < 8;
            return fits ? right : left;
        };
        const sideways = Math.abs(dx) >= Math.abs(dy);
        let x = sideways ? aim.toX - w / 2 : beside(aim.toX), y;
        if (aim.touch) {
            y = aim.toY - h - 64;
            if (y < 8) y = aim.toY + 64;
            else if (dy > 0) {
                // Pulled down, the jet goes up past the values, so they move aside. Where
                // the screen is too narrow for that, they stay below the nozzle.
                x = dx >= 0 ? aim.fromX + gap : aim.fromX - gap - w;
                if (x < 8 || x + w > innerWidth - 8) y = Math.max(y, aim.fromY + 14);
            }
        } else if (sideways) {
            const below = aim.toY + gap, above = aim.toY - gap - h;
            y = (dy >= 0 ? below + h < innerHeight - 8 : above < 8) ? below : above;
        } else {
            y = aim.toY - h / 2;
        }
        x = Math.max(8, Math.min(innerWidth - w - 8, x));
        y = Math.max(8, Math.min(innerHeight - h - 8, y));
        info.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    });
}
