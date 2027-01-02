import { Game } from './game.js';
import { recall, rememberChanges } from './remember.js';
import { setupPointer } from './input/pointer.js';
import { setupKeyboard } from './input/keyboard.js';
import { setupToolbar, createClearHold, showHint } from './ui/toolbar.js';
import { setupLibrary } from './ui/library.js';
import { setupWheelStrip } from './ui/wheel-strip.js';
import { setupTips } from './ui/tips.js';
import { setupCursor } from './ui/cursor.js';
import { setupMaterialCard } from './ui/material-card.js';
import { setupAim } from './ui/aim.js';
import { setupLockedJets } from './ui/locked-jets.js';
import { setupShortcuts } from './ui/shortcuts.js';
import { setupToolMenu } from './ui/tool-menu.js';

const stage = document.getElementById('stage');
const canvas = document.getElementById('sim');
const game = new Game(stage, canvas, recall());
rememberChanges(game);

setupToolbar(game);
const library = setupLibrary(game);
setupTips(document.getElementById('dock'));
setupCursor(game, stage);
setupMaterialCard(game, stage, library);
setupAim(game);
const lockedJets = setupLockedJets(game, stage, showHint);
setupPointer(game, stage, setupWheelStrip(game), lockedJets.lock);
setupToolMenu(game, stage, showHint);
setupKeyboard(game, createClearHold(game), library, lockedJets, setupShortcuts(), showHint);

new ResizeObserver(() => game.fit(game.isEmpty)).observe(stage);
game.addEventListener('cleared', () => {
    canvas.classList.remove('shake');
    void canvas.offsetWidth; // restart the animation
    canvas.classList.add('shake');
});
game.addEventListener('cantshoot', () => showHint('Solids can\u2019t be shot'));
game.addEventListener('nothingpicked', () => showHint('Nothing to pick here'));
// Over the dock and the panels, this would zoom the whole page. The stage has its own zoom.
window.addEventListener('wheel', e => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
// Ctrl is the jet, so Ctrl + W is easily hit. No page can block that key, but the browser asks first.
window.addEventListener('beforeunload', e => { if (!game.isEmpty) e.preventDefault(); });
game.changed();

window.game = game; // handy in the browser console
