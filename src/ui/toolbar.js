// The tool buttons, their sliders, and the playback bar.

import { SETTINGS } from '../tool-state.js';
import { fitSlider, moveSlider } from './tool-menu.js';

const CLEAR_HOLD_MS = 500;
const $ = id => document.getElementById(id);

export function showHint(text) {
    const hint = $('hint');
    hint.textContent = text;
    hint.classList.add('visible');
    clearTimeout(showHint.timer);
    showHint.timer = setTimeout(() => hint.classList.remove('visible'), 1600);
}

// Holding the clear button or D for half a second clears the canvas.
export function createClearHold(game) {
    const button = $('clear');
    let raf = 0;
    const stop = () => {
        const early = raf !== 0;
        cancelAnimationFrame(raf);
        raf = 0;
        button.classList.remove('clearing');
        return early;
    };
    const start = () => {
        if (raf) return;
        const since = performance.now();
        const tick = now => {
            const progress = Math.min(1, Math.max(0, now - since) / CLEAR_HOLD_MS);
            button.style.setProperty('--progress', progress);
            button.classList.add('clearing');
            if (progress < 1) { raf = requestAnimationFrame(tick); return; }
            stop();
            game.clear();
        };
        raf = requestAnimationFrame(tick);
    };
    button.addEventListener('pointerdown', e => { if (e.button === 0) start(); });
    for (const type of ['pointerup', 'pointerleave', 'pointercancel']) {
        button.addEventListener(type, () => { if (stop() && type === 'pointerup') showHint('Hold to clear'); });
    }
    button.addEventListener('contextmenu', e => e.preventDefault()); // long press on touch
    button.addEventListener('click', e => { if (e.detail === 0) game.clear(); }); // keyboard and screen readers
    return { start, stop };
}

export function setupToolbar(game) {
    const tools = [...document.querySelectorAll('.tool')];
    const preview = $('size-preview');
    const isOn = name => name === 'grid' ? game.showGrid : name === 'heat' ? game.heatView
        : name === 'jet' ? game.jetOn : game.tool === name;
    const closeSliders = except => tools.forEach(t => { if (t !== except) t.classList.remove('open'); });

    for (const tool of tools) {
        const name = tool.dataset.tool;
        const button = tool.querySelector('button');
        const slider = tool.querySelector('input');
        if (name === 'clear') continue;

        button.addEventListener('click', e => {
            // Without a mouse there is no hover, so a tap on a lit button opens its slider,
            // and the next one closes it. Only the grid goes off with that. The jet stays on
            // until another tool is chosen.
            const touch = e.pointerType === 'touch' || e.pointerType === 'pen';
            const opens = touch && !!slider && isOn(name) && !tool.classList.contains('open');
            closeSliders();
            tool.classList.toggle('open', opens);
            if (name === 'grid') { if (!opens) game.toggleGrid(); }
            else if (name === 'heat') game.toggleHeatView();
            else if (name === 'jet') { if (!touch || !game.jetOn) game.toggleJet(); }
            else game.setTool(name);
        });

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

    // Clicking a button with a mouse shouldn't take keyboard focus, or Space would
    // press that button again instead of pausing.
    document.addEventListener('mousedown', e => {
        if (e.target.closest('button') && !e.target.closest('dialog')) e.preventDefault();
    });

    $('undo').addEventListener('click', () => game.undo());
    $('redo').addEventListener('click', () => game.redo());
    $('step-back').addEventListener('click', () => game.stepBack());
    $('step-forward').addEventListener('click', () => game.stepForward());
    $('play').addEventListener('click', () => game.togglePause());

    game.addEventListener('change', () => {
        for (const tool of tools) {
            const name = tool.dataset.tool;
            if (name === 'clear') continue;
            tool.querySelector('button').setAttribute('aria-pressed', isOn(name));
            const slider = tool.querySelector('input');
            if (name === 'grid') slider.value = game.cellSize;
            else if (slider) moveSlider(slider, SETTINGS[name], game.tools.settings[name]);
        }
        $('undo').disabled = !game.undoHistory.canUndo;
        $('redo').disabled = !game.undoHistory.canRedo;
        const play = $('play');
        play.classList.toggle('paused', game.paused);
        play.setAttribute('aria-label', game.paused ? 'Play' : 'Pause');
        play.title = `${game.paused ? 'Play' : 'Pause'} (Space)`;
        const grid = $('grid-lines');
        grid.hidden = !game.showGrid;
        grid.style.setProperty('--cell', `${game.cellSize}px`);
    });

    // History grows on every step, so this one is checked each frame.
    const back = $('step-back');
    game.addEventListener('frame', () => {
        const empty = !game.playback.canStepBack;
        if (back.disabled !== empty) back.disabled = empty;
    });
}
