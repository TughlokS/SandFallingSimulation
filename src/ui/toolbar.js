// The dock: the tool buttons with their sliders, playback, and More.

import { SETTINGS } from '../tool-state.js';
import { fitSlider, moveSlider } from './tool-menu.js';
import { slideMenu } from './slide-menu.js';

const CLEAR_HOLD_MS = 500;  // of the D key
const CLEAR_AGAIN_MS = 3000; // time for the second tap
// Where there is no room for the whole dock, More holds the rest. style.css has the same rule.
const COMPACT = '(max-width: 700px) and (orientation: portrait), (max-height: 650px)';
const $ = id => document.getElementById(id);

export function showHint(text) {
    const hint = $('hint');
    hint.textContent = text;
    hint.classList.add('visible');
    clearTimeout(showHint.timer);
    showHint.timer = setTimeout(() => hint.classList.remove('visible'), 1600);
}

// Holding D for half a second clears the canvas.
export function createClearHold(game) {
    const hint = $('hint');
    let raf = 0;
    const stop = () => {
        if (!raf) return;
        cancelAnimationFrame(raf);
        raf = 0;
        hint.classList.remove('clearing');
        showHint('Hold D to clear');
    };
    const start = () => {
        if (raf) return;
        const since = performance.now();
        showHint('Hold D to clear');
        hint.classList.add('clearing');
        const tick = now => {
            const progress = Math.min(1, Math.max(0, now - since) / CLEAR_HOLD_MS);
            hint.style.setProperty('--progress', progress);
            if (progress < 1) { raf = requestAnimationFrame(tick); return; }
            raf = 0;
            hint.classList.remove('clearing', 'visible');
            game.clear();
        };
        raf = requestAnimationFrame(tick);
    };
    return { start, stop };
}

// The clear button needs a second tap, because holding it only shows its name.
function setupClear(game, cleared) {
    const button = $('clear');
    let timer = 0;
    const disarm = () => {
        if (!button.classList.contains('armed')) return;
        clearTimeout(timer);
        $('hint').classList.remove('visible');
        button.classList.remove('armed');
        button.setAttribute('aria-label', 'Clear');
    };
    button.addEventListener('click', () => {
        if (button.classList.contains('armed')) {
            disarm();
            cleared();
            return game.clear();
        }
        button.classList.add('armed');
        button.setAttribute('aria-label', 'Clear everything');
        showHint('Tap again to clear');
        timer = setTimeout(disarm, CLEAR_AGAIN_MS);
    });
    return disarm;
}

// Moves the buttons that don't fit into More, and back.
function setupPlaces(changed) {
    const bar = $('dock-bar'), more = $('more'), all = [...bar.children];
    const spare = all.filter(node => node.classList.contains('spare'));
    const compact = matchMedia(COMPACT);
    const place = () => {
        if (compact.matches) more.prepend(...spare);
        else bar.append(...all);
        changed();
    };
    compact.addEventListener('change', place);
    place();
}

// Not with the disabled attribute: those buttons don't hear the mouse, and couldn't show a name.
const disable = (button, off) => button.setAttribute('aria-disabled', off);

export function setupToolbar(game) {
    const tools = [...document.querySelectorAll('.tool')];
    const preview = $('size-preview');
    // What a button chooses, and not what the jet stands in for.
    const isChosen = name => name === 'grid' ? game.showGrid : name === 'jet' ? game.jetOn
        : !game.jetOn && game.tools.hand === name;
    const isOn = name => name === 'grid' ? game.showGrid : name === 'heat' ? game.heatView
        : name === 'jet' ? game.jetOn : game.tool === name;
    const closeSliders = except => tools.forEach(t => { if (t !== except) t.classList.remove('open'); });
    const openSlider = tool => {
        closeSliders(tool);
        tool.classList.add('open');
    };

    for (const tool of tools) {
        const name = tool.dataset.tool;
        const button = tool.querySelector('button');
        const slider = tool.querySelector('input');

        button.addEventListener('click', () => {
            // Choosing what is chosen already opens its slider, and the next tap closes it. Only
            // the grid goes off with that. The jet stays on until another tool is chosen.
            const wasOpen = tool.classList.contains('open');
            closeSliders();
            if (slider && isChosen(name) && !wasOpen) return openSlider(tool);
            if (name === 'grid') game.toggleGrid();
            else if (name === 'heat') game.toggleHeatView();
            else if (!isChosen(name)) game.setTool(name);
        });
        if (slider) button.addEventListener('contextmenu', e => { if (e.pointerType !== 'touch') openSlider(tool); });

        if (!slider) continue;
        const setting = SETTINGS[name]; // the grid has none, it belongs to the screen
        if (setting) fitSlider(slider, setting);
        const showPreview = () => {
            const value = Number(slider.value);
            const isGrid = name === 'grid';
            preview.dataset.shape = isGrid ? 'square' : name === 'jet' ? 'none' : 'circle';
            preview.style.setProperty('--size', `${isGrid ? value : value * game.cellSize}px`);
            preview.dataset.label = isGrid ? `${value / 4}x cells`
                : name === 'jet' ? `${setting.label}: ${setting.says(value)}` : setting.says(value);
            preview.classList.add('visible');
        };
        const hidePreview = () => preview.classList.remove('visible');
        slider.addEventListener('input', () => {
            const value = Number(slider.value);
            if (name === 'grid') game.setCellSize(value);
            else {
                if (!isOn(name)) game.setTool(name);
                game.changeSetting(name, value);
            }
            showPreview();
        });
        slider.addEventListener('pointerdown', showPreview);
        slider.addEventListener('pointerup', () => { hidePreview(); slider.blur(); });
        slider.addEventListener('pointercancel', hidePreview);
        slider.addEventListener('blur', hidePreview);
    }
    document.addEventListener('pointerdown', e => closeSliders(e.target.closest('.tool')));
    window.addEventListener('keydown', e => { if (e.key === 'Escape') { closeSliders(); more.close(); } });

    const more = slideMenu({
        button: $('more-button'), panel: $('more'), items: 'button',
        // Letting go on something is all it takes, unless that wants an answer first.
        choose: button => {
            button.click();
            if (!button.matches('.armed, .open > button')) more.close();
        },
        closed: () => { disarm(); closeSliders(); }
    });
    const disarm = setupClear(game, () => more.close());
    setupPlaces(() => { more.close(); closeSliders(); });
    $('dock').addEventListener('contextmenu', e => e.preventDefault()); // a long press shows a name

    // Clicking a button with a mouse shouldn't take keyboard focus, or Space would
    // press that button again instead of pausing.
    document.addEventListener('mousedown', e => {
        if (e.target.closest('button')) e.preventDefault();
    });

    $('undo').addEventListener('click', () => game.undo());
    $('redo').addEventListener('click', () => game.redo());
    $('step-back').addEventListener('click', () => { if (game.playback.canStepBack) game.stepBack(); });
    $('step-forward').addEventListener('click', () => game.stepForward());
    $('play').addEventListener('click', () => game.togglePause());

    game.addEventListener('change', () => {
        for (const tool of tools) {
            const name = tool.dataset.tool;
            tool.querySelector('button').setAttribute('aria-pressed', isOn(name));
            const slider = tool.querySelector('input');
            if (name === 'grid') slider.value = game.cellSize;
            else if (slider) moveSlider(slider, SETTINGS[name], game.tools.settings[name]);
        }
        disable($('undo'), !game.undoHistory.canUndo);
        disable($('redo'), !game.undoHistory.canRedo);
        // A tool that is in More still has to show somewhere.
        $('more-button').classList.toggle('lit', !!$('more').querySelector('[data-tool="fill"] [aria-pressed="true"], [data-tool="picker"] [aria-pressed="true"]'));
        const play = $('play');
        play.classList.toggle('paused', game.paused);
        play.setAttribute('aria-label', game.paused ? 'Play' : 'Pause');
        const grid = $('grid-lines');
        grid.hidden = !game.showGrid;
        grid.style.setProperty('--cell', `${game.cellSize}px`);
    });

    // History grows on every step, so this one is checked each frame.
    const back = $('step-back');
    let backOff = null;
    game.addEventListener('frame', () => {
        const empty = !game.playback.canStepBack;
        if (backOff !== empty) disable(back, backOff = empty);
    });
}
