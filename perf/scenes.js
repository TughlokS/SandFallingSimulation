// The full screens that PLAN.md has times for. Used by index.html, rules.mjs and profile.mjs.
// "falling" is a screen with 80% of its cells filled at random, so nearly everything moves.

export const W = 1720, H = 650; // a 3440 x 1300 window at 0.5x cells

const EIGHT = ['sand', 'water', 'molten-metal', 'nanobot', 'stone', 'oil', 'lava', 'wood'];
const each = (w, share, keyAt) => {
    for (let y = 0, i = 0; y < w.height; y++) for (let x = 0; x < w.width; x++, i++) {
        const key = share === 1 || w.rand() < share ? keyAt(x, y) : null;
        if (key) w.paint(i, x, y, key);
    }
};
const all = (key, share) => (w, id) => each(w, share, () => id(key));

export const SCENES = {
    'nano bots, packed': all('nanobot', 1),
    'nano bots, loose': all('nanobot', 0.8),
    'molten metal, packed': all('molten-metal', 1),
    'molten metal, falling': all('molten-metal', 0.8),
    'steam, packed': all('steam', 1),
    'eight materials, falling': (w, id) => each(w, 0.8, (x, y) => id(EIGHT[(x / w.width * 4 | 0) + (y > w.height / 2 ? 4 : 0)])),
    'water, falling': all('water', 0.8),
    'sand, falling': all('sand', 0.8),
    // For step 6. The top half is one solid piece of sand.
    'sand, one big block': (w, id) => each(w, 1, (x, y) => y < w.height / 2 ? id('sand') : null)
};
