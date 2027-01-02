// Ties the simulation, history, drawing tools and screen together.

import { World } from './sim/world.js';
import { step } from './sim/step.js';
import { Crew, coresFor, browserHelper } from './sim/crew.js';
import { createRenderer } from './render/card-renderer.js';
import { UndoHistory } from './history/undo.js';
import { Playback } from './history/playback.js';
import { TYPE, BY_KEY, BY_ID } from './elements.js';
import { shoot, firstHit } from './sim/jet.js';
import { lockJet, changeJet, stopJet, stopJets, placeOf, isShown, fireJets } from './locked-jets.js';
import { ToolState, CELL_SIZE, fullPull, forceFor, NO_FORCE_PX } from './tool-state.js';
import { isNothing } from './sim/outside.js';
import { leaveSparks, strikeSparks } from './sparks.js';
import { strikeDown, strikesOf } from './sim/electric.js';
import { radiate } from './sim/light.js';
import { zoomedAt } from './view.js';
import { stamp, line, fill, canFill, nearest, thermometer } from './input/tools.js';

const TICK_MS = 1000 / 120;    // physics always runs 120 ticks a second
const MAX_FRAME_MS = 100;      // after a pause or a hidden tab, don't try to catch up
const STEP_BUDGET_MS = 12;     // on slow devices, slow down instead of freezing
const COARSE_ABOVE_MS = 5;     // when a tick takes this long, run two ticks as one step
const COARSE_BELOW_MS = 3;
// The picker takes the closest material within this many pixels.
const PICKS_WITHIN = 10, FINGER_PICKS_WITHIN = 24;
const LIGHT_BURST = 8; // ticks worth of light that a press gives at once, so that a tap is seen
const JUST_MS = 250; // a shot can still be locked this long after it was let go
const SPARKS_EVERY = 10; // cells between the sparks that a stroke leaves while the game is paused, or the size of a larger brush
const LATE = 90, MOST_LATE = 2; // ticks after which a tap with lightning gives up, and how many taps can still have strikes to come

export class Game extends EventTarget {
    // kept: what toKeep was at the last visit, or {}
    constructor(stage, canvas, kept) {
        super();
        this.stage = stage;
        this.canvas = canvas;
        this.tools = new ToolState();
        this.tools.restore(kept);
        const { min, max, start } = CELL_SIZE;
        this.cellSize = kept.cellSize >= min && kept.cellSize <= max ? Math.round(kept.cellSize) : start;
        this.from = 0;         // where the view starts, see view.js
        this.moving = false;   // the view is being dragged
        this.showGrid = false;
        this.heatView = false; // color everything by its temperature
        this.paused = false;
        this.aim = null;       // the jet being aimed, see beginAim
        this.probe = null;     // where a finger holds the picker, in screen pixels
        this.lastForce = 0.5;
        this.lastShot = null;  // { jet, at }: the shot that ended last, see lockAim
        this.late = [];        // taps with lightning that have yet to bring all their strikes
        this.lastPoint = null; // where the last stroke ended, for Shift+click lines

        const { columns, rows } = this.visibleCells();
        const cores = coresFor(new URLSearchParams(location.search).get('cores')); // ?cores=1 turns the others off
        this.world = new World(columns, rows, (Math.random() * 0x7fffffff) | 0, cores > 1);
        if (cores > 1) new Crew(this.world, cores - 1, browserHelper);
        this.renderer = createRenderer(canvas, this.world);
        this.undoHistory = new UndoHistory(this.world);
        this.playback = new Playback(this.world);
        this.played = null;    // the part of the scene that playback has, see settle
        this.settle();
        this.placeCanvas();

        this.lastTime = performance.now();
        this.owed = 0;
        this.stepCost = 0;     // average milliseconds per step
        this.coarse = false;
        requestAnimationFrame(t => this.frame(t));
    }

    get toKeep() { return { settings: this.tools.settings, element: this.element, cellSize: this.cellSize }; }

    changed() { this.dispatchEvent(new Event('change')); }

    // --- Loop ---

    frame(now) {
        requestAnimationFrame(t => this.frame(t)); // first, so an error costs one frame and not the game
        let elapsed = Math.min(MAX_FRAME_MS, Math.max(0, now - this.lastTime));
        // On 60 and 120 Hz screens, frame times wobble a little. Without this, some
        // frames would run a tick less and others one more, which looks like stutter.
        if (Math.abs(elapsed - TICK_MS) < 1) elapsed = TICK_MS;
        else if (Math.abs(elapsed - TICK_MS * 2) < 2) elapsed = TICK_MS * 2;
        this.lastTime = now;
        if (!this.paused) {
            this.owed += elapsed;
            const start = performance.now();
            const ticks = this.coarse ? 2 : 1, stepMs = TICK_MS * ticks;
            let last = start;
            // The small allowance absorbs rounding, so 1/60 s is always two ticks.
            while (this.owed >= stepMs - 0.01) {
                this.owed -= stepMs;
                strikeSparks(this.world, ticks);
                this.pourWhileHeld(ticks);
                this.shootWhileHeld(ticks);
                this.fireLocked(ticks);
                this.advance(ticks);
                const time = performance.now();
                this.stepCost += (time - last - this.stepCost) * 0.1;
                last = time;
                if (time - start > STEP_BUDGET_MS) this.owed = Math.max(0, this.owed % stepMs);
            }
            this.coarse = this.stepCost > (this.coarse ? COARSE_BELOW_MS : COARSE_ABOVE_MS);
        }
        this.renderer.draw();
        this.dispatchEvent(new Event('frame'));
    }

    // Playback keeps one frame for every 1/60 s.
    advance(ticks) {
        step(this.world, ticks);
        if (ticks === 2 || !this.world.reacting) this.save();
    }

    // --- Size of the world ---

    visibleCells() {
        return {
            columns: Math.max(1, Math.ceil(this.stage.clientWidth / this.cellSize)),
            rows: Math.max(1, Math.ceil(this.stage.clientHeight / this.cellSize))
        };
    }

    // Match the world to the screen, whose edges are its walls. What has no room waits outside of it,
    // see sim/outside.js, so zooming back out shows the same scene.
    fit() {
        this.endStroke(); // its cells are somewhere else on the screen now
        const w = this.world, { columns, rows } = this.visibleCells();
        this.showFrom(this.from, columns, rows);
        if (this.canvas.width !== w.width || this.canvas.height !== w.height) this.renderer.resize();
        this.settle();
        this.placeCanvas();
        this.renderer.draw();
        this.changed();
    }

    // Cells are always whole pixels. The floor and the left edge stay in view.
    placeCanvas() {
        this.canvas.style.width = `${this.world.width * this.cellSize}px`;
        this.canvas.style.height = `${this.world.height * this.cellSize}px`;
    }

    // --- The view: which part of the scene is on the screen, see view.js ---

    // While something is drawn, shot or measured, the view stays where it is.
    get busy() { return this.aim !== null || this.tools.stroke !== null || this.probe !== null; }
    get canMoveView() { return !this.busy && this.world.wide > this.world.width; }

    showFrom(from, columns, rows) {
        const w = this.world, { left, height } = w;
        this.from = Math.max(0, Math.min(Math.max(w.wide, columns) - columns, from));
        if (!w.show(Math.round(this.from), columns, rows)) return;
        this.late.length = 0;
        if (this.lastPoint) { this.lastPoint.x += left - w.left; this.lastPoint.y += rows - height; }
    }

    moveView(from) {
        this.moving = true;
        this.showFrom(from, this.world.width, this.world.height);
    }

    // Rewinding can't go back to another part of the scene, so it starts anew. Not at every step of a
    // drag, because that takes long.
    settle() {
        this.moving = false;
        const { left, width, height } = this.world, shown = `${left} ${width} ${height}`;
        if (shown === this.played) return;
        this.played = shown;
        this.playback.reset();
    }
    save() { if (!this.moving) this.playback.save(); }

    // Like the slider, but sideways what is at this place on the screen stays there.
    zoomAt(steps, clientX) {
        if (this.busy) return;
        const from = this.cellSize, to = Math.max(CELL_SIZE.min, Math.min(CELL_SIZE.max, from + steps));
        if (to !== from) {
            this.from = zoomedAt(this.from, clientX - this.stage.getBoundingClientRect().left, from, to);
            this.setCellSize(to);
        }
        this.dispatchEvent(new Event('zoomed'));
    }

    // Between the screen and the world, in cells with fractions. box is where the stage is.
    toWorld(clientX, clientY, box = this.stage.getBoundingClientRect()) {
        return { x: (clientX - box.left) / this.cellSize, y: this.world.height - (box.bottom - clientY) / this.cellSize };
    }
    toScreen(x, y, box = this.stage.getBoundingClientRect()) {
        return { clientX: box.left + x * this.cellSize, clientY: box.bottom - (this.world.height - y) * this.cellSize };
    }

    cellAt(clientX, clientY) {
        const box = this.stage.getBoundingClientRect();
        return {
            x: Math.floor((clientX - box.left) / this.cellSize),
            y: this.world.height - 1 - Math.floor((box.bottom - 0.01 - clientY) / this.cellSize)
        };
    }

    // --- Settings ---

    get tool() { return this.tools.tool; }
    get jetOn() { return this.tools.jetOn; }
    get element() { return this.tools.element; }
    get size() { return this.tools.size; }
    get spread() { return this.tools.settings.jet / 100; }

    setTool(tool) { this.endStroke(); this.tools.setTool(tool); this.changed(); }

    // The jet while a key is down, and the tool from before after it. What is being drawn or
    // shot goes on until the mouse is let go.
    holdJet(held) {
        if (held === this.tools.jetHeld) return;
        this.tools.holdJet(held);
        this.changed();
    }

    setElement(key) { this.tools.choose(key, performance.now()); this.changed(); }
    swapElement() { this.tools.swap(performance.now()); this.changed(); }

    changeSetting(tool, value) { this.tools.change(tool, value); this.changed(); }
    nudge(steps) { this.tools.nudge(steps); this.changed(); }

    setCellSize(size) {
        if (size === this.cellSize) return;
        this.cellSize = size;
        this.fit();
    }

    toggleGrid() { this.showGrid = !this.showGrid; this.changed(); }

    toggleHeatView() {
        this.heatView = !this.heatView;
        this.renderer.showHeat(this.heatView);
        this.changed();
    }

    // --- Playback ---

    togglePause() {
        this.paused = !this.paused;
        this.save();
        this.owed = 0;
        this.changed();
    }

    stepBack() {
        this.endStroke();
        this.late.length = 0;
        this.paused = true;
        this.settle();
        this.playback.stepBack();
        this.changed();
    }

    stepForward() {
        this.paused = true;
        this.settle();
        if (!this.playback.stepForward()) {
            for (let k = 0; k < 2; k++) { strikeSparks(this.world, 1); this.fireLocked(1); this.advance(1); }
            this.playback.save();
        }
        this.changed();
    }

    // --- Edits ---

    undo() { this.travel('undo'); }
    redo() { this.travel('redo'); }
    travel(way) {
        this.endStroke();
        this.late.length = 0;
        const { wide } = this.world, scene = this.undoHistory[way]();
        if (!scene) return;
        // Clearing made the scene small, and now it is back: show the part that was seen then.
        if (this.world.wide !== wide) this.from = scene.left;
        this.fit();
    }

    get isEmpty() { return this.world.jets.length === 0 && this.world.sparks.length === 0 && this.world.flying.n === 0 && isNothing(this.world.outside) && this.world.cells.every(t => t === TYPE.EMPTY); }

    clear() {
        if (!this.isEmpty) {
            this.endStroke();
            this.late.length = 0;
            this.undoHistory.record();
        }
        this.world.clear(); // also when it is empty, because it can still be wider than the screen
        this.from = 0;
        this.fit();
        this.dispatchEvent(new Event('cleared'));
    }

    // Lightning isn't painted, it strikes down from the brush, or leaves sparks for later in a pause.
    get strikes() { return this.tool === 'brush' && this.paintType === TYPE.ELECTRIC; }
    // Light isn't either, it flies off.
    get shines() { return this.tool === 'brush' && this.paintType === TYPE.LIGHT; }
    get paints() { return !this.strikes && !this.shines; }
    get paintType() { return this.tool === 'eraser' ? TYPE.EMPTY : BY_KEY[this.element].id; }

    // --- Strokes. Positions are cells. ---

    beginStroke(x, y, shift) {
        if (this.tools.tellsSolid()) this.dispatchEvent(new Event('cantshoot'));
        if (this.tool === 'picker') return this.pickAt(x, y, PICKS_WITHIN);
        if (this.tool === 'fill') {
            if (!canFill(this.world, x, y, this.paintType)) return;
            this.undoHistory.record();
            fill(this.world, x, y, this.paintType);
            return this.changed();
        }
        if (this.paints) this.undoHistory.record();
        const from = this.lastPoint;
        // Shift+click draws a line from the last point. Shift+drag draws straight
        // along one axis. Which one it is only becomes clear on the next event.
        const waiting = shift && from !== null && from.tool === this.tool && this.paints;
        this.tools.stroke = { tool: this.tool, x, y, size: this.size, moved: false, waiting, axis: null, axisX: x, axisY: y, shift, waits: [], recorded: this.paints, struck: [] };
        if (this.strikes) { if (this.paused) this.leaveSparks(x, y); else this.strike(0); } // at once, or a short tap could miss it
        else if (this.shines) { if (!this.paused) this.shine(LIGHT_BURST); }
        else if (!waiting) stamp(this.world, x, y, this.size, this.paintType);
        this.changed();
    }

    moveStroke(x, y, shift) {
        const s = this.tools.stroke;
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
        if (this.paints) { this.recordOnce(s); line(this.world, s.x, s.y, this.size, x, y, this.size, this.paintType); }
        else if (this.strikes && this.paused) this.leaveSparks(x, y);
        s.x = x; s.y = y; s.moved = true;
    }

    endStroke() {
        this.endAim();
        const s = this.tools.stroke;
        if (!s) return;
        this.world.torch = null;
        if (this.strikes && !this.paused) this.late.push({ x: s.x, y: s.y, size: this.size, waits: s.waits, struck: s.struck, ticks: LATE });
        if (this.late.length > MOST_LATE) this.late.shift();
        if (s.waiting && this.paints) {
            const from = this.lastPoint;
            line(this.world, from.x, from.y, from.size, s.x, s.y, this.size, this.paintType);
        }
        this.lastPoint = { x: s.x, y: s.y, size: this.size, tool: this.tool };
        this.tools.stroke = null; // last, because it decides the tool and the size
        this.changed();
    }

    // Light doesn't shine while the game is paused, so such a stroke may change nothing.
    recordOnce(s) {
        if (!s.recorded) this.undoHistory.record();
        s.recorded = true;
    }

    // Along the way from the last ones, so that a fast stroke leaves no gaps.
    leaveSparks(x, y) {
        const s = this.tools.stroke, every = Math.max(SPARKS_EVERY, this.size);
        this.recordOnce(s);
        if (!s.spark) leaveSparks(this.world, x, y, this.size);
        s.spark ??= { x, y };
        for (let far; (far = Math.hypot(x - s.spark.x, y - s.spark.y)) >= every;) {
            s.spark = { x: s.spark.x + (x - s.spark.x) * every / far, y: s.spark.y + (y - s.spark.y) * every / far };
            leaveSparks(this.world, Math.round(s.spark.x), Math.round(s.spark.y), this.size);
        }
    }

    strike(ticks) {
        const s = this.tools.stroke;
        this.recordOnce(s);
        strikeDown(this.world, s.x, s.y, this.size, s.waits, ticks, s.struck);
        this.world.markEdits();
    }

    shine(ticks) {
        const s = this.tools.stroke;
        this.recordOnce(s);
        radiate(this.world, s.x, s.y, this.size, ticks);
    }

    // Every part of the brush strikes once, also when it was only a tap.
    strikeLate(ticks) {
        if (this.late.length === 0) return;
        for (const s of this.late) {
            s.ticks -= ticks;
            strikeDown(this.world, s.x, s.y, s.size, s.waits, ticks, s.struck, true);
        }
        this.late = this.late.filter(s => s.ticks > 0 && s.struck.filter(Boolean).length < strikesOf(s.size));
        this.world.markEdits();
    }

    pourWhileHeld(ticks) {
        this.strikeLate(ticks);
        const s = this.tools.stroke;
        if (!s || s.waiting) return;
        s.size = this.size;
        this.world.torch = this.paintType === TYPE.FIRE ? s : null;
        if (this.strikes) return this.strike(ticks);
        if (this.shines) return this.shine(ticks);
        this.recordOnce(s);
        stamp(this.world, s.x, s.y, this.size, this.paintType);
    }

    // --- The jet. It works like a rubber band: the press pins the nozzle, and the
    // way and distance to the cursor set the direction and force. Positions are in
    // screen pixels, so aiming is smoother than the cells. ---

    beginAim(clientX, clientY, lock, touch) {
        this.undoHistory.record();
        this.aim = { fromX: clientX, fromY: clientY, toX: clientX, toY: clientY, full: 0, force: 0, locked: false, touch };
        this.tools.shooting = true;
        this.moveAim(clientX, clientY, lock);
        this.changed();
    }

    // Shift keeps the force, so only the direction changes.
    moveAim(clientX, clientY, lock) {
        const a = this.aim;
        if (!a) return;
        a.toX = clientX; a.toY = clientY;
        const dx = clientX - a.fromX, dy = clientY - a.fromY, pull = Math.hypot(dx, dy);
        if (pull > 0) a.full = fullPull(innerWidth, innerHeight, a.fromX, a.fromY, dx / pull, dy / pull);
        if (pull <= NO_FORCE_PX) a.force = 0;
        else if (!lock) a.force = forceFor(pull, a.full);
        else if (a.force === 0) a.force = this.lastForce;
        a.locked = lock;
        if (a.force > 0) this.lastForce = a.force;
    }

    endAim() {
        if (!this.aim) return;
        this.lastShot = { jet: this.aimedJet(), at: performance.now() };
        this.aim = null;
        this.tools.shooting = false;
        this.changed();
    }

    shootWhileHeld(ticks) {
        const a = this.aim;
        // A solid chosen in the middle of a shot only pauses it.
        if (!a || a.force === 0 || this.tool !== 'jet') return;
        const { x, y, dx, dy } = this.aimLine();
        for (let t = 0; t < ticks; t++) shoot(this.world, x, y, dx, dy, a.force, this.paintType, this.spread, t > 0);
    }

    // Where the jet starts in the world, and its direction. Like a slingshot, it fires
    // away from the pull.
    aimLine() {
        const a = this.aim;
        const dx = a.fromX - a.toX, dy = a.fromY - a.toY, length = Math.hypot(dx, dy);
        return {
            ...this.toWorld(a.fromX, a.fromY),
            dx: dx / length, dy: dy / length
        };
    }

    // What the jet is hitting, like temperatureAt, and where that is on the screen.
    aimedAt() {
        const { x, y, dx, dy } = this.aimLine();
        const at = firstHit(this.world, x, y, dx, dy, this.aim.force, this.paintType, this.spread);
        if (!at) return null;
        return { ...thermometer(this.world, at.x, at.y), ...this.toScreen(at.x + 0.5, at.y + 0.5) };
    }

    // --- Locked jets, which go on without anybody, see locked-jets.js ---

    // What is being shot, as a jet to lock, or null when nothing comes out.
    aimedJet() {
        if (!this.aim || this.aim.force === 0 || this.tool !== 'jet') return null;
        const { x, y, dx, dy } = this.aimLine();
        return { x: x + this.world.left, up: this.world.height - y, angle: Math.atan2(dy, dx), force: this.aim.force, type: this.paintType, spread: this.spread };
    }

    // Lets the jet that is being aimed go on by itself. Letting go of the mouse a moment too
    // early still counts. Returns the locked jet, or why there is none: 'nothing' or 'full'.
    get mayLock() { return this.aim !== null || performance.now() - this.lastShot?.at < JUST_MS; }
    lockAim() {
        const jet = this.aim ? this.aimedJet() : this.mayLock && this.lastShot.jet;
        if (!jet) return 'nothing';
        const locked = lockJet(this.world, jet);
        if (!locked) return 'full';
        this.endAim();
        this.lastShot = null;
        this.changed();
        return locked;
    }

    fireLocked(ticks) {
        if (this.world.jets.length === 0) return;
        fireJets(this.world, ticks);
    }

    // Before a jet is moved or turned, once for the whole drag. Stopping does it by itself.
    beforeJetChange() { this.undoHistory.record(); this.changed(); }
    changeJet(id, change) { changeJet(this.world, id, change); }
    stopJet(id) { this.undoHistory.record(); stopJet(this.world, id); this.changed(); }
    stopJets() { this.undoHistory.record(); stopJets(this.world); this.changed(); }

    // Between the screen and where a jet is, in both ways. box is where the stage is. shown is false
    // while it is outside of the view, and then it doesn't fire. Where the dock would cover the dot, only the dot stands aside,
    // so that it can be taken hold of.
    clearOfDock = (x, y) => [x, y]; // set by ui/locked-jets.js
    jetOnScreen(jet, box) {
        const at = placeOf(jet, this.world), { clientX, clientY } = this.toScreen(at.x, at.y, box);
        const [x, y] = this.clearOfDock(clientX, clientY, box);
        return { x, y, shown: isShown(jet, this.world) };
    }
    jetPlaceAt(clientX, clientY, box) {
        const { x, y } = this.toWorld(clientX, clientY, box);
        return { x: x + this.world.left, up: this.world.height - y };
    }

    // --- Picking and measuring ---

    // What is at a place on the screen: { type, celsius, state }, or null outside.
    temperatureAt(clientX, clientY) {
        const { x, y } = this.cellAt(clientX, clientY);
        return thermometer(this.world, x, y);
    }

    // A finger hides what is under it, so the picker shows it first and picks on release.
    moveProbe(clientX, clientY) { this.probe = { x: clientX, y: clientY }; }

    endProbe(picks) {
        const at = this.probe;
        if (!at) return;
        this.probe = null;
        const { x, y } = this.cellAt(at.x, at.y);
        if (picks) this.pickAt(x, y, FINGER_PICKS_WITHIN);
    }

    // reach is in pixels. Where there is nothing, everything stays as it was.
    pickAt(x, y, reach) {
        if (this.pickMaterialAt(x, y, reach)) this.setTool('brush');
    }

    // Like choosing it in the library, so fill and the jet stay in hand. Returns false for nothing.
    pickMaterialAt(x, y, reach = PICKS_WITHIN) {
        const at = nearest(this.world, x, y, this.cellsIn(reach));
        if (at) this.setElement(BY_ID[at.type].key);
        else this.dispatchEvent(new Event('nothingpicked'));
        return at !== null;
    }
    cellsIn(pixels) { return Math.max(1, Math.round(pixels / this.cellSize)); }

    // What the picker would take there, like temperatureAt.
    pickableAt(clientX, clientY) {
        const { x, y } = this.cellAt(clientX, clientY);
        const at = nearest(this.world, x, y, this.cellsIn(this.probe ? FINGER_PICKS_WITHIN : PICKS_WITHIN));
        if (!at) return thermometer(this.world, x, y);
        return at.celsius === undefined ? thermometer(this.world, at.x, at.y) : { type: at.type, celsius: at.celsius, state: '' };
    }
}
