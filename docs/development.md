# Development

How to run and test the game is in the [README](../README.md).

## Where things are

| Path | What it does |
| --- | --- |
| `src/elements.js` | One table with every element: color, density, state, lifetime, heat, and what soaks into it |
| `src/game.js` | The main loop and everything a tool or button can do |
| `src/tool-state.js` | Which tool is in hand, its settings, and how far to pull for full force |
| `src/view.js` | Where the view starts after a zoom, and the steps of the zoom |
| `src/locked-jets.js` | Jets that fire by themselves: lock, change and stop them. `fireJets` fires all jets, also the one at the mouse |
| `src/sparks.js` | Lightning that is painted while the game is paused, and strikes when it goes on |
| `src/remember.js` | Keeps sizes, the cell size and the material in the browser for the next visit |
| `src/sim/world.js` | The grid, the 32x32 chunks, snapshots and resizing |
| `src/sim/outside.js`, `chunks.js` | What the screen doesn't show, which waits until it does, and what chunks are |
| `src/sim/step.js` | One physics step. The other files in `sim/` hold the rules for each kind of element. |
| `src/sim/crew.js`, `crew-worker.js` | Several cores for one world: who does which row, and what the helpers run |
| `src/sim/motion.js` | Gravity, falling speed and landing |
| `src/sim/thermal.js` | Temperature: how heat flows, and what melts, freezes, boils or lights |
| `src/sim/soak.js` | Water and oil inside sand, gravel, ash and wood, and grains that trickle into coarser ones |
| `src/sim/burning.js`, `acid.js`, `mud.js`, `glass.js`, `blast.js` | The other reactions: fire, acid, how wet sand and sludge move, breaking glass, explosions |
| `src/sim/jet.js` | The jet: how force becomes speed, spread and power |
| `src/sim/clash-power.js` | How strong each jet is, and what several that meet do to each other. Only formulas |
| `src/sim/referee.js` | Where the streams of several jets meet, and what goes on from there |
| `src/sim/clash.js` | `World.clash`: which jet each drop comes from, where jets meet now, and the fair share when the air is full |
| `src/sim/electric.js` | Lightning from the jet and the brush, sparks, and charge that runs through what conducts |
| `src/sim/light.js` | Light: where it goes through, how it bounces, and what it heats |
| `src/sim/flying.js`, `flight.js`, `impact.js` | Particles in the air: their storage, how they move, and what they do to what they hit |
| `src/render/card-renderer.js` | Draws the chunks that changed with the graphics card |
| `src/render/renderer.js` | The same without one, for browsers that have none |
| `src/render/colors.js` | The color of every cell, as tables that both ways of drawing read |
| `src/render/streaks.js` | Draws what is in the air as streaks, flames and beams |
| `src/render/shine.js` | The soft light that hot things cast around them, without a graphics card |
| `src/input/` | Pointer, keyboard and drawing tools |
| `src/history/` | Undo and redo, and frame-by-frame playback. After a change to `save.c`, run `sh src/history/build.sh` (needs clang and wasm-ld). |
| `src/ui/toolbar.js`, `tips.js` | The dock: tools, playback and More, and the names that pop up |
| `src/ui/library.js`, `library-search.js` | The library of materials, and what its search and filters find |
| `src/ui/material-card.js`, `card-facts.js` | The cards about a material, and what they say |
| `src/ui/ruler.js`, `ruler-shapes.js` | The slider of every setting and the bubble with sand beside it, and what they show |
| `src/ui/slide-menu.js` | Hold, slide and let go, or tap: how the library and More open |
| `src/ui/locked-jets.js` | The dot, ring, circle and pill of a locked jet, and dragging them |
| `src/ui/heat-scale.js` | The line with the colors of the heat view, in the label at the mouse and on the card |
| `src/ui/shortcuts.js` | The panel with all shortcuts. A new shortcut goes in here and in the table of the README |
| `src/ui/` | Also the cursor, the panel a right click opens, and the aiming band with its pill |
| `serve.py`, `_headers` | The server for your computer, and the headers for Cloudflare |
| `icons/` | One picture per material, named after its key |
| `tests/` | One file per subject. `pairs.test.js` and `rest-pairs-*.test.js` try every material on every other one. `speed.js` measures time per tick. |
| `tests/single-jets.js`, `single-jets.json` | What every jet did alone before jets could clash, and the script that wrote it down |
| `perf/balance.mjs` | Plays every pair of jets by the formulas, and says which one wins or loses everything |
| `perf/clash-setups.js`, `clash.mjs` | Fixed setups of jets that meet, and what a clash costs |

## Rules worth knowing

- How a cell gets its color is written twice: in `colors.js` and `paint` for drawing without a graphics card, and in the shader in `card-renderer.js`. Change both, then open `/perf/same-picture.html` with the server running. It compares them cell by cell. `?draw=plain` in the address of the game picks the way without the card.
- A new material needs its entry in `src/elements.js`, with a `rarity` for its card, and a picture in `icons/`. The library, its search and its filters read the rest from the table. With `byproduct` it only forms by itself: the library leaves it out, and the picker still takes it.
- Physics always runs 120 ticks a second, whatever the monitor's refresh rate. When a tick takes too long, one step covers two ticks. What sinks in a liquid then gets its second try after everything had its first (`sinksOn` in `motion.js`). Reactions such as burning run 60 times a second either way, and only when `w.reacting` is true.
- Gravity is 900 cells per second squared. With a cell as one centimeter, that is close to real life. `World.vy` holds falling speeds and `World.vx` the sideways speed of liquids, in sixteenths of a cell per tick.
- A chunk sleeps when nothing in it can change. A rule that waits on chance must keep its chunk awake with `w.stayAwake(c)`, or it may never run again.
- In wide worlds several cores work on one step. The page's thread calls them in for the big loops and waits, so code outside a step needs to know nothing of it. A rule that runs inside a step has to keep to this:
  - Reach at most 64 cells to the side (`BEHIND` in `crew.js` is twice that and a bit). Heat, soaking and the check of pool edges are shared out by rows of chunks instead, so they may reach at most into the chunk beside theirs. What gets further waits with `World.putOff`.
  - A counter or list for the whole world lives in `World.counts` or another shared array, and goes up with `Atomics`. A plain field of `World` is a copy of its own in every core.
  - Read a mark before writing it, as `World.stayAwake` does. Writing what is already there makes the other cores wait, and that cost half the gain.
  - After a change to a rule, run `node perf/cores.mjs 4` and `node perf/behavior.mjs cores 4`. `?cores=1` in the address of the game uses one core.
- Several cores need the headers in `serve.py` and `_headers`. With them the browser blocks everything from other sites that doesn't agree to it, so keep fonts, pictures and scripts in this folder. GitHub Pages can't send headers, so the game runs on one core there, and so it does in worlds narrower than 512 cells.
- A chunk with only lava, or only molten metal, sleeps too when none of it can flow. Its heat goes on, and `step` still sets `redraw` for it so that it shimmers. `redraw` without `changed` means that no particle moved.
- `World.kinds` has a bit for every material that is in a chunk. Nano bots and gas read it with `World.kindsAround`, so they only look around when there is something to find. It may name what is gone, but it must never leave out what is there. Whatever writes to `cells` directly has to add to it, or call `World.takeStock` for the chunk. `tests/idle.test.js` checks that.
- Change cells through `World.set`, `World.move` or `World.paint`, which wake the right chunks and keep `World.kinds` up to date.
- Shot and thrown particles are not in the grid. They live in `World.flying`, check every cell on their way, and go back into the grid when they land. That is what allows speeds of 50 cells per tick.
- How a material behaves when shot is all in its `shot` entry in `src/elements.js`, and `hard` says how well it stands up to being hit. Impact and heat grow with the square of the speed. A jet gets hot from friction (`rub`), with much more heat than in real life. What has no `shot` entry is solid, and the brush draws it while the jet is on. `limit` is the share of the full power that 100% force gives: fire stays at 0.85, and a 1 there brings its full power back. `tough` keeps hot gas from wearing a material down, unless it is brittle.
- `World.temp` holds the temperature of every cell in °C. The room is 20 °C, air always is, and heat runs 120 times faster than in real life. Nothing changes the moment it is hot enough: it stays at its melting or boiling point until it has taken up the heat for the change. The stored temperature runs past that point to keep count, and `World.seen` gives the real one.
- Heat in steel also jumps six cells at once (`hops`), or a bar would warm up far too slowly.
- `World.charge` counts down after a charge ran through a cell. First the cell is lit, then it stays dark for a while (`RESTS`), and until the end it takes no other charge, so every charge runs out. Keep both together above 40 ticks: large areas that flash more than three times a second can set off seizures. It lasts a moment, so undo and playback don't keep it. What conducts, and how well, is in the `wire` entry.
- Lightning is made on the page's own thread, outside of a step, by the jet (`shoot`) and the brush (`strikeDown`). About every 40 cells a bolt looks for a conductor within 120, reading `World.kinds` first, so an empty world costs next to nothing. What it then turns by is `TURNS`, times how well that conducts, times what the force leaves of it. The line that bolts join into burns along a straight way (`focus` in `beam`), and only its picture swings until full force (`straight`). Branches that leave it have no strength, so they burn nothing. For the same reason as `RESTS`, no more than three strikes in any second start or land close to each other, whatever part of the brush or tap they come from: `World.struck` remembers them, on the page's thread only. The blasts of the jet count toward the same limit (`mayBlast`), so most of its bolts land without one. On metal they have no flash, only glowing bits, because the charge already makes the whole piece flash as often as is safe. A tap is a stroke that ends early: `Game.late` has the taps whose strikes are still to come. Where lightning lands, `crater` throws powder and liquid, and `splinter` breaks wood on its way.
- A jet adds its pieces of lightning to `World.flying`, which has room for 6,000, and 3,000 more for each locked jet. At 60% force on a wide screen they take about 3,600. What finds no room isn't drawn, so look at that number after changes to bolts.
- `World` only holds what the screen shows, so the edges of the screen are its walls. The rest of the scene waits in `World.outside`, where no time passes, see `src/sim/outside.js`. `World.show` moves the window or changes its size, and brings in what belongs there. The floor is always at the bottom, `World.left` says how far the window is from the left edge of the scene, and `World.wide` how wide the scene is. Only Clear makes it as small as the screen again. `Game.from` is where the view would start with fractions of a cell.
- What has to keep its place in the scene, such as locked jets and sparks, counts from the left edge of the scene and up from the floor. Cells, and what flies, count from the corner of the window, so `World.show` moves them. A copy of the scene has the window in it, and undo brings that back before the game goes to the part that is on the screen. Rewinding starts anew when the window changed, after a drag only once.
- Locked jets are in `World.jets`, at most four. Their place is in cells from the left edge of the scene and from the floor, because those edges stay when the window changes. Outside of the window they wait, and their dot is hidden. Where the dock would cover a dot, only the dot stands aside. Never write to one: put a changed copy in its place, as `changeJet` does. Undo and rewinding keep the list itself and not a copy of it. The jets fire outside of a step, on the page's own thread, and take turns going first, so that none gets all the room in the air. Lightning from all of them counts toward the one flash limit in `World.struck`.
- Lightning that is painted in a pause waits in `World.sparks`, at most twelve, in the same way: places from the floor, and never written to, because undo and rewinding share the list. `strikeSparks` turns them into strikes before the next step, on the page's own thread. Those within 20 cells of each other go one after the other, and all count toward `World.struck`.
- When one step covers two ticks, a jet shoots twice before anything flies. The second shot passes `late`, so that its light lands on its own ticks.
- Rewinding has 48 MB. What flies is copied for each frame, so with many pieces in the air it reaches less far back: about 3 s with one strong jet of sand instead of 10, and about 1 s with four.
- Light is never in the grid. Each piece flies in `World.flying` with its strength from 1 down in `POWER` and its temperature in `TEMP`, until it hits something, leaves the picture, falls under 3% or is two seconds old. What lets it through has a `clear` entry in `src/elements.js`, what it bounces off a `mirror` entry, and everything else soaks it up. It never heats anything beyond its own temperature. Above 4,000 °C it may turn what it hits to vapor, or the beam would end in its own pool of lava.
- Light is drawn as soft beams, see `drawLight` in `src/render/streaks.js`. The six rays of a jet keep their places, and each is drawn wide enough to reach over its neighbors, so that no single ones are seen. For that, a ray carries the angle to the next one. What lands keeps its strength for its last picture, or the beam would go dark in front of the wall. The glow at the brush and rays that fade are pieces of light that stand still and warm nothing (`LAMP`, `LANDED` and `LEFT` in `src/sim/flying.js`). When many are in the air, they get thinner and shorter, as every cell of them costs time.
- A mirror made of cells has no angle, so `face` in `src/sim/light.js` walks along the surface for seven cells each way and lays a line through it. That costs the most of all that light does, and only happens where it hits metal. Light above 4,000 °C bounces less and less, and at full force it goes into metal like into anything else (`TOO_STRONG`).
- At most 1,500 pieces of light fly at once (`MOST`), so in a closed steel room it can't push out the lightning. It flies on the page's own thread, and passing light wakes no chunk.
- What is hot glows by its temperature alone, whatever it is made of: `HEAT_COLORS` in `src/render/colors.js`, from 450 °C on. At 450 °C the table starts with the plain color, and lava and molten metal start with the color that stone and steel melt at, so nothing jumps when heat comes, goes or melts something. Keep it that way; `tests/render.test.js` checks it.
- Very hot cells also light up what is within about 20 cells, by the table `SHEDS`. That is only in the picture and warms nothing. It is written twice as well: in `shine.js`, and as the shaders `SHED`, `BLUR` and `LAY` in `card-renderer.js`.
- Only chunks marked in `World.warm` pass heat on, 30 times a second each. Set a cell's temperature through `World.set`, or call `World.markWarm` after writing to `temp`. How a material takes heat is in its `heat` entry in `src/elements.js`.
- What sand, gravel, ash and wood have soaked up is in `World.life`: 0 is dry, below 0 is water down to -256, and further down is oil. 240 units make one particle. Write it with `store` in `src/sim/soak.js`, which also turns sand into wet sand and so on. How much a material holds and how many levels a liquid sinks is in its `soak` entry. Chunks marked in `World.seeping` are visited 15 times a second.
- For everything else `World.life` is the time left for fire, gas, nano bots and burning wood or oil, and the strength from 1 to 8 for acid. Below 0, oil was just put out and a nano bot's fuse is lit. An oily grain that burns has its oil above 256.
- A jet or an explosion that heats something adds joules, and never makes it hotter than itself. A cell that turns into something else may lose heat, but never gains any.
- Reactions run on chance, so tests repeat them with several random seeds. `SEED=1 npm test` tries others.
- Undo stores the scene from just before each action, so it also takes back whatever moved since then. Its copies share the chunks that didn't change in between, so whatever changes a cell has to mark its chunk in `World.nextAwake`, `changed` or `warm`. Where one of those marks is cleared without a copy, set `World.copied` to 0.
- Rewind saves with WebAssembly and has the same rule in JavaScript, `Playback.saveSlowly`. Change both together with `World.packCell`.
- Who wins when jets meet is decided by the formulas in `src/sim/clash-power.js` alone, from the power card of each jet. Keep the world, random numbers, clocks and counts of drops out of it, so that the same setup always has the same winner. After a change to a number there, or to a `shot` or `heat` entry, run `node perf/balance.mjs` and `tests/clash-power.test.js`: they compare every pair with the plan.
- Where jets meet is worked out in every tick from the middle line of each stream (`traceLine`) and its card, never from drops. `traceLine` and the readout at the cursor (`firstHit`) fly along the same way, `follow` in `src/sim/jet.js`. Flight rules that change in `fly1` have to change there too.
- `judge` in `src/sim/referee.js` sorts the lines by place and angle first, so the order of the jets doesn't even change a rounding. Whatever else decides something there has to be the same for any order and when mirrored, such as the distance along a line. `tests/referee.test.js` checks both with 2,000 setups. A place is solved once nothing comes before it on its lines. Jets whose lines cross in the same spot (`cross`) are always one place, wherever the stronger ones push the others: if force could split them, a bit more of it would change the winner. When lines block each other in a ring, or a place turns out to cut the line that made it, the places share the drops (`shares`).
- After a change to the referee, run `node perf/clash.mjs`. Any five jets on a large screen may take 0.15 ms per tick.
- Every drop in the air has a mark (`MARK` in `src/sim/flying.js`) that says which jet it comes from: the number of its run from 1 to 255, plus 256 times a bit for each seat whose jet it has met. 0 belongs to no jet and never clashes: spray, explosions, what bounced off a wall, and everything from the brush. `add` sets it to 0, and only `shoot` sets another one. What turns a drop into spray has to set it back to 0, as `bounce` does.
- A jet has one of seven seats in `World.clash` as long as it is there. A locked one has its number in `seat`. Each time it fires without a break is a run. Another material, or a jump by more than 10 degrees in a tick, starts a new run on the same seat, and the old one fades. Nobody has to say that a jet stopped: a run that `fireJets` didn't ask for in a step fades by itself. It ends when its last drops have flown as long as a stream lasts (`lastsFor`), and then its drops lose their mark. So there is never a mark without a run, and a number can be used again.
- `Clash.tick` runs before anything flies, in every tick. It works out `World.clash.places`, where the jets that fire meet. No drop reads them yet. Nothing ever writes to a place, so copies of the scene share them. Undo, rewinding, moving the window and Clear take the clash along: what is new in it has to go through `save`, `load` and `move`.
- When `World.flying` is too full for all jets, `fairShare` gives each the same share of its drops, and `drops` counts the parts of a drop that each still gets. So none gains from going first. One that is alone fills up what is there, as before. The pieces of lightning aren't counted.
- `tests/single-jets-*.test.js` compares every jet that fires alone with a recording from before, bit by bit, with its random numbers. If one fails, something in the way of a single drop changed, or an extra random number was drawn.
