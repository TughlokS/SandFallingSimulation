// The rubber band and the values beside the cursor while aiming the jet.

import { BY_KEY, cssColor } from '../elements.js';
import { describe } from '../sim/jet.js';

export function setupAim(game) {
    const $ = id => document.getElementById(id);
    const band = $('aim-band'), nozzle = $('aim-nozzle'), info = $('aim-info');
    const name = $('aim-name'), force = $('aim-force'), detail = $('aim-detail'), effect = $('aim-effect');
    let shown = false;

    const put = (node, text) => { if (node.textContent !== text) node.textContent = text; };

    game.addEventListener('frame', () => {
        const aim = game.aim;
        if (!aim !== !shown) {
            shown = !!aim;
            for (const node of [band, nozzle, info]) node.hidden = !shown;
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

        if (aim.force > 0) {
            const jet = describe(BY_KEY[game.element].id, aim.force);
            const degrees = Math.round(Math.atan2(-dy, dx) * 180 / Math.PI + 360) % 360;
            const speed = jet.metersPerSecond;
            put(name, jet.name);
            put(force, `${Math.max(1, Math.round(aim.force * 100))}`);
            put(detail, `${speed < 10 ? speed.toFixed(1) : Math.round(speed)} m/s · ${degrees}°${aim.locked ? ' · locked' : ''}`);
            put(effect, jet.effect);
        } else {
            put(name, BY_KEY[game.element].label);
            put(force, '0');
            put(detail, 'Drag to aim');
            put(effect, '');
        }
        // Beside the jet, never on top of it. Fingers hide what is under them, so on
        // touch screens the values sit above the finger.
        const w = info.offsetWidth, h = info.offsetHeight, gap = 26;
        let x = aim.toX - w / 2, y;
        if (aim.touch) {
            y = aim.toY - h - 64;
            if (y < 8) y = aim.toY + 64;
        } else if (Math.abs(dx) >= Math.abs(dy)) {
            y = aim.toY + gap + h < innerHeight - 8 ? aim.toY + gap : aim.toY - gap - h;
        } else {
            y = aim.toY - h / 2;
            x = aim.toX + gap + w < innerWidth - 8 ? aim.toX + gap : aim.toX - gap - w;
        }
        x = Math.max(8, Math.min(innerWidth - w - 8, x));
        y = Math.max(8, Math.min(innerHeight - h - 8, y));
        info.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    });
}
