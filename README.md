# Falling Sand

A falling sand game in plain JavaScript, with no build step.

## Run it

The page uses JavaScript modules, so it needs a local web server:

```
py serve.py
```

Then open http://localhost:8000. Any other static server works too, but Python's own `http.server` can refuse some files when a browser asks for many at once.

To play on a phone on the same Wi-Fi, run `py serve.py --phone` and open the address it prints.

Run the tests with `npm test` (Node 20 or newer, nothing to install).

## Where things are

| Path | What it does |
| --- | --- |
| `src/elements.js` | One table with every element: color, density, state, lifetime, heat, and what soaks into it |
| `src/game.js` | The main loop and everything a tool or button can do |
| `src/tool-state.js` | Which tool is in hand, its settings, and how far to pull for full force |
| `src/sim/world.js` | The grid, the 32x32 chunks, snapshots and resizing |
| `src/sim/step.js` | One physics step. The other files in `sim/` hold the rules for each kind of element. |
| `src/sim/motion.js` | Gravity, falling speed and landing |
| `src/sim/thermal.js` | Temperature: how heat flows, and what melts, freezes, boils or lights |
| `src/sim/soak.js` | Water and oil inside sand, gravel, ash and wood, and grains that trickle into coarser ones |
| `src/sim/burning.js`, `acid.js`, `mud.js`, `glass.js`, `blast.js` | The other reactions: fire, acid, how wet sand and sludge move, breaking glass, explosions |
| `src/sim/jet.js` | The jet: how force becomes speed, spread and power |
| `src/sim/electric.js` | Lightning, sparks, and charge that runs through what conducts |
| `src/sim/flying.js`, `flight.js`, `impact.js` | Particles in the air: their storage, how they move, and what they do to what they hit |
| `src/render/renderer.js` | Draws the chunks that changed |
| `src/render/streaks.js` | Draws what is in the air as streaks, flames and beams |
| `src/input/` | Pointer, keyboard and drawing tools |
| `src/history/` | Undo and redo, and frame-by-frame playback |
| `src/ui/toolbar.js`, `tips.js` | The dock: tools, playback and More, and the names that pop up |
| `src/ui/library.js`, `library-search.js` | The library of materials, and what its search and filters find |
| `src/ui/slide-menu.js` | Hold, slide and let go, or tap: how the library and More open |
| `src/ui/` | Also the cursor, the panel a right click opens, and the aiming band |
| `icons/` | One picture per material, named after its key |
| `tests/` | One file per subject. `pairs.test.js` and `rest-pairs-*.test.js` try every material on every other one. `speed.js` measures time per tick. |

## Rules worth knowing

- A new material needs its entry in `src/elements.js` and a picture in `icons/`. The library, its search and its filters read the rest from the table.
- Physics always runs 120 ticks a second, whatever the monitor's refresh rate. When a tick takes too long, one step covers two ticks. Reactions such as burning run 60 times a second either way, and only when `w.reacting` is true.
- Gravity is 900 cells per second squared. With a cell as one centimeter, that is close to real life. `World.vy` holds falling speeds and `World.vx` the sideways speed of liquids, in sixteenths of a cell per tick.
- A chunk sleeps when nothing in it can change. A rule that waits on chance must keep its chunk awake with `w.nextAwake[c] = 1`, or it may never run again.
- Change cells through `World.set`, `World.move` or `World.paint`, which wake the right chunks.
- Shot and thrown particles are not in the grid. They live in `World.flying`, check every cell on their way, and go back into the grid when they land. That is what allows speeds of 50 cells per tick.
- How a material behaves when shot is all in its `shot` entry in `src/elements.js`, and `hard` says how well it stands up to being hit. Impact and heat grow with the square of the speed. A jet gets hot from friction (`rub`), with much more heat than in real life. What has no `shot` entry is solid, and the brush draws it while the jet is on.
- `World.temp` holds the temperature of every cell in °C. The room is 20 °C, air always is, and heat runs 120 times faster than in real life. Nothing changes the moment it is hot enough: it stays at its melting or boiling point until it has taken up the heat for the change. The stored temperature runs past that point to keep count, and `World.seen` gives the real one.
- Heat in steel also jumps six cells at once (`hops`), or a bar would warm up far too slowly.
- `World.charge` counts down after a charge ran through a cell. First the cell is lit, then it stays dark for a while (`RESTS`), and until the end it takes no other charge, so every charge runs out. Keep both together above 40 ticks: large areas that flash more than three times a second can set off seizures. It lasts a moment, so undo and playback don't keep it. What conducts, and how well, is in the `wire` entry.
- Only chunks marked in `World.warm` pass heat on, 30 times a second each. Set a cell's temperature through `World.set`, or call `World.markWarm` after writing to `temp`. How a material takes heat is in its `heat` entry in `src/elements.js`.
- What sand, gravel, ash and wood have soaked up is in `World.life`: 0 is dry, below 0 is water down to -256, and further down is oil. 240 units make one particle. Write it with `store` in `src/sim/soak.js`, which also turns sand into wet sand and so on. How much a material holds and how many levels a liquid sinks is in its `soak` entry. Chunks marked in `World.seeping` are visited 15 times a second.
- For everything else `World.life` is the time left for fire, gas, nano bots and burning wood or oil, and the strength from 1 to 8 for acid. Below 0, oil was just put out and a nano bot's fuse is lit. An oily grain that burns has its oil above 256.
- A jet or an explosion that heats something adds joules, and never makes it hotter than itself. A cell that turns into something else may lose heat, but never gains any.
- Reactions run on chance, so tests repeat them with several random seeds. `SEED=1 npm test` tries others.
- Undo stores the scene from just before each action, so it also takes back whatever moved since then.

## What reacts with what

| Material | Reactions |
| --- | --- |
| Water | Puts out fire and burning wood, and leaves the wood damp. Now and then an ember survives inside. Soaks about 17 levels into sand and 4 into wood, turns ash into sludge, and runs through gravel. Boils at 100 °C and freezes at 0 °C. Poured on burning oil it makes a fireball. |
| Oil | Soaks about 11 levels into sand, 8 into ash and 19 into wood, and runs through gravel. Lights at 60 °C from a flame. Oily sand burns on its surface and keeps the oil below. Water pushes some of it out again. |
| Ice | Starts at -80 °C and freezes the water around it. Melts in the air in about half a minute, and much faster on anything hot. |
| Fire | Lights oil at once and dry wood after about a second. Damp wood has to dry first. Makes stone, gravel and glass glow. Dries wet sand and sludge, and boils acid. Steam, sand and mud choke it. |
| Hot stone and gravel | Light wood and oil, and boil water. Can crack when water hits them. |
| Lava | Starts at 1,250 °C and turns to stone as it cools, faster in water. Melts sand into glass and lights what burns, swallows ash. Some of it turns to gravel in water. |
| Steel | Carries heat and electricity far. Too tough for sand and water jets, and an explosion only heats it. A strong fire jet melts it into Molten Metal at 1,450 °C. Below -50 °C it is brittle. Acid and nano bots eat it slowly. |
| Molten Metal | Starts at 1,600 °C, sinks through lava, and turns back into steel as it cools, at once in water. Turns sand to glass and lights what burns, but melts no stone or glass (`spares`). |
| Nitrogen | A heavy gas at -190 °C that flows along the ground. Freezes water, puts out fire, turns steam to water and lava to stone, and cracks glass and hot stone. |
| Electricity | Lightning from the jet, sparks from the brush. Goes for steel and liquids and runs on through them: far through steel, a little through acid, lava, water and mud. Lights wood and oil, sets off nano bots, and at high force turns sand to glass and melts stone. Every bolt has its own energy: it dims, forks and ends in threads as it spends it, and crawls along a wall it hits. From about 55% force on, the bolts join into one straight beam that frays at its end. At full force it has no end in the air, is as hot as the air in real lightning, 27,800 °C, and cuts even steel by turning it to vapor. A narrow spread joins them sooner, a wide one never. |
| Acid | Eats most things except glass. Water dilutes it until it is harmless, ash neutralizes it, heat boils it into fumes. |
| Sand | Smothers burning oil and wood. Trickles a few levels into gravel and ash. Sand and stone grind each other down in a jet. |
| Gravel | Lets water and oil through. A wall of it leaks, and a wall of sand does not. |
| Wet sand | Sand that is at least half full of water. Holds steep walls. Dries in the air, and faster next to heat. |
| Sludge | Thick mud that smothers fire. Dries back into ash. |
| Glass | Shatters when gravel or a jet hits it, or when it is hot and gets wet. Melts at 1,400 °C, so a glass jar holds lava. |
| Nano bots | Eat almost anything. Fire sets off a whole swarm in a chain. Lava and acid can kill them. |
| Smoke and steam | In a thick cloud together they rain weak acid. |

## Shortcuts

| Key | Action |
| --- | --- |
| B, E, F, I | Brush, eraser, fill, picker. Hold the picker on a phone to read the temperature under your finger. |
| H | Heat view: blue is cold, red to white is hot |
| Right click | The setting of the tool in hand: brush size, eraser size or jet spread. Wheel and arrows change it. A click or tap on the lit tool opens it too. |
| `[` and `]`, or Ctrl + wheel | The same setting without the panel |
| Wheel | Next or previous material, in the order of the library. A strip with all of them shows which one comes next |
| Material button | Tap it for the library, or hold it, slide to a material and let go. A double tap goes back to the last material. In the library, Enter takes the first match and Esc closes it. |
| Alt | Jet mode on or off. Press to pin the nozzle, then pull back like a slingshot. The jet fires the opposite way, and a longer pull means more force. The values show how hot and fast it is and what it hits. |
| Shift while aiming | Keep the force and only turn |
| Hold D | Clear the canvas. The button in More takes two taps. |
| Ctrl + Z, Ctrl + Y | Undo, redo |
| Space, Left, Right | Pause, previous frame, next frame |
| Shift + click, Shift + drag | Line from the last point, straight stroke |
| Ctrl + G | Grid |
