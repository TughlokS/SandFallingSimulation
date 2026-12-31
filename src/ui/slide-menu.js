// A button that opens a panel, in two ways. Hold it, slide to something in the panel and let
// go to choose that. Or tap it, and the panel stays open.

const DOUBLE_TAP_MS = 350;
const SCROLL_EDGE = 36, SCROLL_SPEED = 0.6; // pixels, and pixels per millisecond

// Near the ends of a long list, a finger that slides over it scrolls it. Not on the way in,
// though: from a dock at the bottom, every slide comes in over that end. scrolled gets where
// the finger is, because another item is under it then.
export function edgeScroll(scroller, scrolled) {
    let at = null, scrolledAt = 0, wentIn = false, raf = 0;
    function scroll(now) {
        raf = 0;
        const box = scroller.getBoundingClientRect(), end = scroller.scrollHeight - scroller.clientHeight;
        const inside = at.x >= box.left && at.x <= box.right && at.y >= box.top - SCROLL_EDGE && at.y <= box.bottom + SCROLL_EDGE;
        if (inside && at.y >= box.top + SCROLL_EDGE && at.y <= box.bottom - SCROLL_EDGE) wentIn = true;
        const way = !inside || !wentIn ? 0 : at.y < box.top + SCROLL_EDGE ? -1 : at.y > box.bottom - SCROLL_EDGE ? 1 : 0;
        if (!way || (way < 0 ? scroller.scrollTop <= 0 : scroller.scrollTop >= end - 1)) return;
        // A frame can start before the move that asked for it.
        scroller.scrollTop += way * SCROLL_SPEED * Math.max(0, Math.min(50, now - scrolledAt));
        scrolledAt = now;
        scrolled(at.x, at.y);
        raf = requestAnimationFrame(scroll);
    }
    return {
        start() { wentIn = false; },
        move(x, y) {
            if (scroller.scrollHeight <= scroller.clientHeight) return;
            at = { x, y };
            if (raf) return;
            scrolledAt = performance.now();
            raf = requestAnimationFrame(scroll);
        },
        stop() { cancelAnimationFrame(raf); raf = 0; }
    };
}

// items: selector of what can be chosen
// choose: gets the chosen item
// over: gets the item under a sliding finger, or null
// opened, closed, stays: when the panel opens, closes, and stays open after a tap
// doubleTap: what two quick taps on the button do
// scroller: the part of the panel that scrolls
// blocks: a click beside the panel only closes it, and doesn't draw
export function slideMenu({ button, panel, items, choose, over, opened, closed, stays, doubleTap, scroller, blocks = false }) {
    let pointer = null, wasOpen = false, double = false, tappedAt = -Infinity, target = null;
    // byKey: a key opened it, and no pointer. touch: a finger did.
    const menu = { open: false, byKey: false, touch: false, close, show };

    function show() {
        if (menu.open) return;
        menu.open = true;
        panel.hidden = false;
        button.setAttribute('aria-expanded', 'true');
        opened?.();
    }
    function close() {
        if (!menu.open) return;
        slideOver(null);
        edge?.stop();
        menu.open = false;
        pointer = null;
        panel.hidden = true;
        button.setAttribute('aria-expanded', 'false');
        closed?.();
    }

    function slideOver(item) {
        if (item === target) return;
        target?.classList.remove('over');
        item?.classList.add('over');
        target = item;
        over?.(item);
    }
    const itemAt = (x, y) => {
        const item = document.elementFromPoint(x, y)?.closest(items);
        return item && panel.contains(item) ? item : null;
    };

    const edge = scroller && edgeScroll(scroller, (x, y) => slideOver(itemAt(x, y)));

    button.addEventListener('pointerdown', e => {
        if (e.button !== 0 || pointer !== null) return;
        pointer = e.pointerId;
        edge?.start();
        button.setPointerCapture(pointer);
        const now = performance.now();
        double = !!doubleTap && now - tappedAt < DOUBLE_TAP_MS;
        tappedAt = double ? -Infinity : now;
        wasOpen = menu.open;
        menu.byKey = false;
        menu.touch = e.pointerType === 'touch';
        show();
    });
    button.addEventListener('pointermove', e => {
        if (e.pointerId !== pointer) return;
        slideOver(itemAt(e.clientX, e.clientY));
        edge?.move(e.clientX, e.clientY);
    });
    button.addEventListener('pointerup', e => {
        if (e.pointerId !== pointer) return;
        pointer = null;
        edge?.stop();
        slideOver(null);
        const item = itemAt(e.clientX, e.clientY);
        if (item) return choose(item);
        const under = document.elementFromPoint(e.clientX, e.clientY), onButton = button.contains(under);
        if (onButton && double) { close(); return doubleTap(); }
        if (onButton ? wasOpen : !panel.contains(under)) close();
        else stays?.();
    });
    button.addEventListener('pointercancel', e => { if (e.pointerId === pointer) close(); });
    // The pointer did all of this already. What is left is a press of a key.
    button.addEventListener('click', e => {
        if (e.detail !== 0) return;
        if (menu.open) return close();
        menu.byKey = true;
        show();
        stays?.();
    });

    window.addEventListener('pointerdown', e => {
        if (!menu.open || panel.contains(e.target) || button.contains(e.target)) return;
        close();
        if (blocks && e.target.closest('#stage')) e.stopPropagation();
    }, { capture: true });
    return menu;
}
