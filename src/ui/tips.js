// The name of a button on the dock, next to the mouse, or above a finger that holds it.

const HOLD_MS = 300;
const GAP = 10, ABOVE_FINGER = 34, MARGIN = 8; // pixels

export function setupTips(dock) {
    const tip = document.getElementById('tip'), name = tip.querySelector('span'), keys = tip.querySelector('kbd');
    let shown = null, held = null, timer = 0;

    const buttonAt = e => {
        const button = document.elementFromPoint(e.clientX, e.clientY)?.closest('button');
        return button && dock.contains(button) ? button : null;
    };
    function hide() {
        clearTimeout(timer);
        held = shown = null;
        tip.hidden = true;
    }
    function show(button, x, y, touch) {
        const text = button.dataset.tip ?? button.getAttribute('aria-label');
        if (shown !== button || name.textContent !== text) {
            shown = button;
            name.textContent = text;
            keys.textContent = touch ? '' : button.querySelector('kbd')?.textContent ?? '';
            tip.hidden = false;
        }
        const w = tip.offsetWidth, h = tip.offsetHeight;
        const left = touch ? x - w / 2 : x - GAP - w, top = y - h - (touch ? ABOVE_FINGER : GAP);
        const inside = (v, size, screen) => Math.round(Math.max(MARGIN, Math.min(screen - size - MARGIN, v)));
        tip.style.transform = `translate(${inside(left, w, innerWidth)}px, ${inside(top, h, innerHeight)}px)`;
    }

    dock.addEventListener('pointerdown', e => {
        hide();
        if (e.pointerType !== 'touch') return;
        const button = buttonAt(e);
        // The buttons that open something show what is in there right away.
        if (!button || button.hasAttribute('aria-expanded')) return;
        timer = setTimeout(() => { held = button; show(button, e.clientX, e.clientY, true); }, HOLD_MS);
    });
    dock.addEventListener('pointermove', e => {
        if (e.buttons && e.target.closest('.tool.open')) return hide(); // a ruler is being turned
        const button = buttonAt(e), touch = e.pointerType === 'touch';
        const sliding = e.target.closest('[aria-expanded="true"]');
        if (touch && !(sliding ? button?.closest('#more') : button && button === held)) {
            if (shown || button !== e.target.closest('button')) hide();
            return;
        }
        // An open slider is in the place of the name.
        if (button && !button.closest('.tool.open')) show(button, e.clientX, e.clientY, touch);
        else if (shown) hide();
    });
    for (const type of ['pointerup', 'pointercancel']) {
        dock.addEventListener(type, e => { if (e.pointerType === 'touch') hide(); });
    }
    dock.addEventListener('pointerleave', hide);
    dock.addEventListener('click', hide);

    // Without a mouse there is the Tab key.
    dock.addEventListener('focusin', e => {
        if (!e.target.matches('button:focus-visible')) return;
        const box = e.target.getBoundingClientRect();
        show(e.target, box.left, box.top + box.height / 2 + tip.offsetHeight / 2 + GAP, false);
    });
    dock.addEventListener('focusout', hide);
}
