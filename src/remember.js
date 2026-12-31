// Keeps sizes, the cell size and the material for the next visit, in this browser only.

const KEY = 'falling-sand';

export function recall() {
    try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; } // some browsers keep nothing
}

export function rememberChanges(game) {
    let kept = JSON.stringify(game.toKeep);
    game.addEventListener('change', () => {
        const now = JSON.stringify(game.toKeep);
        if (now === kept) return;
        kept = now;
        try { localStorage.setItem(KEY, now); } catch { /* it only lasts for this visit */ }
    });
}
