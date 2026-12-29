import { Game } from './game.js';
import { setupPointer } from './input/pointer.js';
import { setupKeyboard } from './input/keyboard.js';
import { setupToolbar, createClearHold, showHint } from './ui/toolbar.js';
import { setupElements } from './ui/elements-panel.js';
import { setupCursor } from './ui/cursor.js';
import { setupAim } from './ui/aim.js';
import { BY_KEY } from './elements.js';

const stage = document.getElementById('stage');
const canvas = document.getElementById('sim');
const game = new Game(stage, canvas);

setupToolbar(game);
const dialog = setupElements(game);
setupCursor(game, stage);
setupAim(game);
setupPointer(game, stage, () => showHint(`${BY_KEY[game.element].label} is solid. Pick something loose to shoot.`));
setupKeyboard(game, createClearHold(game), dialog);

new ResizeObserver(() => game.fit()).observe(stage);
game.addEventListener('cleared', () => {
    canvas.classList.remove('shake');
    void canvas.offsetWidth; // restart the animation
    canvas.classList.add('shake');
});
game.changed();

window.game = game; // handy in the browser console
