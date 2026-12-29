# Falling Sand

A falling sand game in plain JavaScript, with no build step.

## Run it

The page uses JavaScript modules, so it needs a local web server:

```
py serve.py
```

Then open http://localhost:8000. Any other static server works too, but Python's own `http.server` can refuse some files when a browser asks for many at once.

Run the tests with `npm test` (Node 20 or newer, nothing to install).

## Where things are

| Path | What it does |
| --- | --- |
| `src/elements.js` | One table with every element: color, density, state and lifetime |
| `src/game.js` | The main loop and everything a tool or button can do |
| `src/sim/world.js` | The grid, the 32x32 chunks, snapshots and resizing |
| `src/sim/step.js` | One physics step. The other files in `sim/` hold the rules for each kind of element. |
| `src/sim/motion.js` | Gravity, falling speed and landing |
| `src/sim/jet.js` | The jet: how force becomes speed, spread and power |
| `src/sim/flying.js`, `flight.js`, `impact.js` | Particles in the air: their storage, how they move, and what they do to what they hit |
| `src/render/renderer.js` | Draws the chunks that changed |
| `src/render/streaks.js` | Draws what is in the air as streaks, flames and beams |
| `src/input/` | Pointer, keyboard and drawing tools |
| `src/history/` | Undo and redo, and frame-by-frame playback |
| `src/ui/` | Toolbar, element panel, cursor and the aiming band |
| `tests/` | Physics, drawing, history and jet tests |

## Rules worth knowing

- Physics always runs 120 ticks a second, whatever the monitor's refresh rate. When a tick takes too long, one step covers two ticks. Reactions such as burning run 60 times a second either way, and only when `w.reacting` is true.
- Gravity is 900 cells per second squared. With a cell as one centimeter, that is close to real life. `World.vy` holds falling speeds and `World.vx` the sideways speed of liquids, in sixteenths of a cell per tick.
- A chunk sleeps when nothing in it can change. A rule that waits on chance must keep its chunk awake with `w.nextAwake[c] = 1`, or it may never run again.
- Change cells through `World.set`, `World.move` or `World.paint`, which wake the right chunks.
- Shot and thrown particles are not in the grid. They live in `World.flying`, check every cell on their way, and go back into the grid when they land. That is what allows speeds of 50 cells per tick.
- How a material behaves when shot is all in its `shot` entry in `src/elements.js`, and `hard` says how well it stands up to being hit. Impact and heat grow with the square of the speed.
- Undo stores the scene from just before each action, so it also takes back whatever moved since then.

## Shortcuts

| Key | Action |
| --- | --- |
| B, E, F, I | Brush, eraser, fill, picker |
| `[` and `]`, or Ctrl + wheel | Brush size |
| Wheel | Next or previous element |
| Alt | Jet mode on or off. Press to pin the nozzle, then pull back like a slingshot. The jet fires the opposite way, and a longer pull means more force. |
| Shift while aiming | Keep the force and only turn |
| Hold D | Clear the canvas |
| Ctrl + Z, Ctrl + Y | Undo, redo |
| Space, Left, Right | Pause, previous frame, next frame |
| Shift + click, Shift + drag | Line from the last point, straight stroke |
| Ctrl + G | Grid |
