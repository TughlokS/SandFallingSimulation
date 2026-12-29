// Ties the simulation, history, drawing tools and screen together.

import { World } from './sim/world.js';
import { step } from './sim/step.js';
import { Renderer } from './render/renderer.js';
import { UndoHistory } from './history/undo.js';
import { Playback } from './history/playback.js';
import { TYPE, BY_KEY, BY_ID } from './elements.js';
import { stamp, line, fill, canFill, pick } from './input/tools.js';

const STEP_MS = 1000 / 60;     // physics always runs 60 steps a second
const MAX_FRAME_MS = 100;      // after a pause or a hidden tab, don't try to catch up
const STEP_BUDGET_MS = 12;     // on slow devices, slow down instead of freezing
const REPEAT_DELAY_MS = 100;   // hold this long before a still brush keeps pouring
export const MIN_SIZE = 1, MAX_SIZE = 50;

export class Game extends EventTarget {
    constructor(stage, canvas) {
        super();
        this.stage = stage;
        this.canvas = canvas;
        this.tool = 'brush';
        this.element = 'sand';
        this.sizes = { brush: 5, eraser: 10 };
        this.cellSize = 4;
        this.showGrid = false;
        this.paused = false;
        this.stroke = null;
        this.lastPoint = null; // where the last stroke ended, for Shift+click lines

        const { columns, rows } = this.visibleCells();
        this.world = new World(columns, rows, (Math.random() * 0x7fffffff) | 0);
        this.renderer = new Renderer(canvas, this.world);
        this.undoHistory = new UndoHistory(this.world);
        this.playback = new Playback(this.world);
        this.placeCanvas();

        this.lastTime = performance.now();
        this.owed = 0;
        requestAnimationFrame(t => this.frame(t));
    }

    changed() { this.dispatchEvent(new Event('change')); }

    // --- Loop ---

    frame(now) {
        let elapsed = Math.min(MAX_FRAME_MS, Math.max(0, now - this.lastTime));
        // On a 60 Hz screen, frame times wobble a little. Without this, some frames
        // would run no step and others two, which looks like stutter.
        if (Math.abs(elapsed - STEP_MS) < 2) elapsed = STEP_MS;
        this.lastTime = now;
        if (!this.paused) {
            this.owed += elapsed;
            const start = performance.now();
            while (this.owed >= STEP_MS) {
                this.owed -= STEP_MS;
                this.pourWhileHeld();
                step(this.world);
                this.playback.save();
                if (performance.now() - start > STEP_BUDGET_MS) this.owed %= STEP_MS;
            }
        }
        this.renderer.draw();
        this.dispatchEvent(new Event('frame'));
        requestAnimationFrame(t => this.frame(t));
    }

    // --- Size of the world ---

    visibleCells() {
        return {
            columns: Math.max(1, Math.ceil(this.stage.clientWidth / this.cellSize)),
            rows: Math.max(1, Math.ceil(this.stage.clientHeight / this.cellSize))
        };
    }

    // Match the world to the screen. Parts that would cut off particles are kept
    // outside the visible area, so they come back when there is room again.
    fit() {
        const w = this.world;
        let { columns, rows } = this.visibleCells();
        if (columns < w.width && w.losesParticles(columns, w.height)) columns = w.width;
        if (rows < w.height && w.losesParticles(w.width, rows)) rows = w.height;
        if (columns !== w.width || rows !== w.height) {
            this.endStroke();
            this.lastPoint = null;
            w.resize(columns, rows);
        }
        if (this.canvas.width !== w.width || this.canvas.height !== w.height) {
            this.renderer.resize();
            this.playback.reset();
        }
        this.placeCanvas();
        this.renderer.draw();
        this.changed();
    }

    // Cells are always whole pixels. The floor and left edge stay in view.
    placeCanvas() {
        this.canvas.style.width = `${this.world.width * this.cellSize}px`;
        this.canvas.style.height = `${this.world.height * this.cellSize}px`;
    }

    cellAt(clientX, clientY) {
        const box = this.stage.getBoundingClientRect();
        return {
            x: Math.floor((clientX - box.left) / this.cellSize),
            y: this.world.height - 1 - Math.floor((box.bottom - 0.01 - clientY) / this.cellSize)
        };
    }

    // --- Settings ---

    setTool(tool) { this.endStroke(); this.tool = tool; this.changed(); }
    setElement(key) { this.element = key; this.changed(); }
    get size() { return this.sizes[this.tool]; } // undefined for fill and picker

    setSize(tool, size) {
        this.sizes[tool] = Math.max(MIN_SIZE, Math.min(MAX_SIZE, size));
        this.changed();
    }

    setCellSize(size) {
        if (size === this.cellSize) return;
        this.cellSize = size;
        this.fit();
    }

    toggleGrid() { this.showGrid = !this.showGrid; this.changed(); }

    // --- Playback ---

    togglePause() {
        this.paused = !this.paused;
        this.owed = 0;
        this.changed();
    }

    stepBack() {
        this.endStroke();
        this.paused = true;
        this.playback.stepBack();
        this.changed();
    }

    stepForward() {
        this.paused = true;
        if (!this.playback.stepForward()) {
            step(this.world);
            this.playback.save();
        }
        this.changed();
    }

    // --- Edits ---

    undo() { this.endStroke(); if (this.undoHistory.undo()) this.fit(); }
    redo() { this.endStroke(); if (this.undoHistory.redo()) this.fit(); }

    clear() {
        if (this.world.cells.some(t => t !== TYPE.EMPTY)) {
            this.endStroke();
            this.undoHistory.record();
            this.world.clear();
        }
        this.fit();
        this.dispatchEvent(new Event('cleared'));
    }

    get paintType() { return this.tool === 'eraser' ? TYPE.EMPTY : BY_KEY[this.element].id; }

    // --- Strokes. Positions are cells. ---

    beginStroke(x, y, shift) {
        if (this.tool === 'picker') return this.pickAt(x, y);
        if (this.tool === 'fill') {
            if (!canFill(this.world, x, y, this.paintType)) return;
            this.undoHistory.record();
            fill(this.world, x, y, this.paintType);
            return this.changed();
        }
        this.undoHistory.record();
        const from = this.lastPoint;
        // Shift+click draws a line from the last point. Shift+drag draws straight
        // along one axis. Which one it is only becomes clear on the next event.
        const waiting = shift && from !== null && from.tool === this.tool;
        this.stroke = { x, y, startX: x, startY: y, since: performance.now(), moved: false, waiting, axis: null, axisX: x, axisY: y, shift };
        if (!waiting) stamp(this.world, x, y, this.size, this.paintType);
        this.changed();
    }

    moveStroke(x, y, shift) {
        const s = this.stroke;
        if (!s) return;
        if (shift && !s.shift) { s.axis = null; s.axisX = s.x; s.axisY = s.y; }
        s.shift = shift;
        if (shift) {
            const dx = Math.abs(x - s.axisX), dy = Math.abs(y - s.axisY);
            if (!s.axis) {
                if (dx < 2 && dy < 2) return;
                s.axis = dx > dy ? 'x' : 'y';
            }
            if (s.axis === 'x') y = s.axisY; else x = s.axisX;
        }
        s.waiting = false;
        if (x === s.x && y === s.y && s.moved) return;
        line(this.world, s.x, s.y, this.size, x, y, this.size, this.paintType);
        s.x = x; s.y = y; s.moved = true;
    }

    endStroke() {
        const s = this.stroke;
        if (!s) return;
        this.stroke = null;
        if (s.waiting) {
            const from = this.lastPoint;
            line(this.world, from.x, from.y, from.size, s.x, s.y, this.size, this.paintType);
        }
        this.lastPoint = { x: s.x, y: s.y, size: this.size, tool: this.tool };
        this.changed();
    }

    pourWhileHeld() {
        const s = this.stroke;
        if (!s || s.waiting || (!s.moved && performance.now() - s.since < REPEAT_DELAY_MS)) return;
        stamp(this.world, s.x, s.y, this.size, this.paintType);
    }

    pickAt(x, y) {
        const type = pick(this.world, x, y);
        if (type === null) return;
        if (type === TYPE.EMPTY) return this.setTool('eraser');
        this.element = BY_ID[type].key;
        this.setTool('brush');
    }
}
