# Falling Sand

A falling sand game in plain JavaScript, with no build step.

## Run it

The page uses JavaScript modules, so it needs a local web server:

```
py -m http.server 8000
```

Then open http://localhost:8000.

Run the tests with `npm test` (Node 20 or newer, nothing to install).

## Where things are

| Path | What it does |
| --- | --- |
| `src/elements.js` | One table with every element: color, density, state and lifetime |
| `src/game.js` | The main loop and everything a tool or button can do |
| `src/sim/world.js` | The grid, the 32x32 chunks, snapshots and resizing |
| `src/sim/step.js` | One physics step. The other files in `sim/` hold the rules for each kind of element. |
| `src/render/renderer.js` | Draws the chunks that changed |
| `src/input/` | Pointer, keyboard and drawing tools |
| `src/history/` | Undo and redo, and frame-by-frame playback |
| `src/ui/` | Toolbar, element panel and cursor |
| `tests/` | Physics, drawing and history tests |

## Rules worth knowing

- Physics always runs 60 steps a second, whatever the monitor's refresh rate.
- A chunk sleeps when nothing in it can change. A rule that waits on chance must keep its chunk awake with `w.nextAwake[c] = 1`, or it may never run again.
- Change cells through `World.set`, `World.move` or `World.paint`, which wake the right chunks.
- Undo stores the scene from just before each action, so it also takes back whatever moved since then.

## Shortcuts

| Key | Action |
| --- | --- |
| B, E, F, I | Brush, eraser, fill, picker |
| `[` and `]`, or Ctrl + wheel | Brush size |
| Wheel | Next or previous element |
| Hold D | Clear the canvas |
| Ctrl + Z, Ctrl + Y | Undo, redo |
| Space, Left, Right | Pause, previous frame, next frame |
| Shift + click, Shift + drag | Line from the last point, straight stroke |
| Ctrl + G | Grid |
