# Speed plan for a full screen at 0.5x

A full screen of nano bots or molten metal should run at 0.5x cells without lag, and play as it does today. Real time means that all work for 1/60 of a second is done in 16.7 ms. At 0.5x, Tughlok's 3440 px screen holds 1.1 million cells.

The rules for working on this are in [CLAUDE.md](CLAUDE.md). A session takes one item from the checklist, meets its pass conditions, and updates this file.

## Checklist

Status is one of: not started, in progress, waiting for Tughlok's test, done, dropped.

| Item | Status | Pull request | Result on Tughlok's PC |
| --- | --- | --- | --- |
| [1. Graphics card colors the picture](#1-graphics-card-colors-the-picture) | done | [13](https://github.com/TughlokS/SandFallingSimulation/pull/13) | picture takes 0.3 to 2.0 ms instead of 9 to 45 |
| [2a. Stop working where nothing can happen](#2a-stop-working-where-nothing-can-happen) | done | [15](https://github.com/TughlokS/SandFallingSimulation/pull/15) | moving takes 12 ms instead of 77 for packed nano bots, 27 instead of 83 for loose ones, 6 instead of 17 for packed molten metal, 15 instead of 76 for packed steam |
| [3. Cheap rewind and undo](#3-cheap-rewind-and-undo) | done | [14](https://github.com/TughlokS/SandFallingSimulation/pull/14) | rewind takes 1.2 to 2.3 ms instead of 7 to 24 |
| [4. Several cores](#4-several-cores) | waiting for Tughlok's test | [19](https://github.com/TughlokS/SandFallingSimulation/pull/19) | moving takes 5 ms instead of 12 for packed nano bots, 9 instead of 27 for loose ones, 25 instead of 65 for falling molten metal, 7 instead of 15 for packed steam, 18 instead of 45 to 48 for falling sand and water |
| [5a. WebAssembly: falling powders, and the setup](#5a-falling-powders-and-the-setup) | not started | | |
| [5b. WebAssembly: water, oil and acid](#5b-water-oil-and-acid) | not started | | |
| [5c. WebAssembly: lava and molten metal](#5c-lava-and-molten-metal) | not started | | |
| [5d. WebAssembly: nano bots](#5d-nano-bots) | not started | | |
| [2b. Swarm rests as one](#2b-swarm-rests-as-one) | not started, only if nano bots are still slow | | |
| [5e. WebAssembly: gases](#5e-gases) | not started | | |
| [5f. WebAssembly: heat](#5f-heat) | not started | | |
| [6. Big blocks fall as one piece](#6-big-blocks-fall-as-one-piece) | not started | | |
| [7. Heat on the graphics card](#7-heat-on-the-graphics-card) | not started, only if heat is still slow after 5f | | |

Do them in this order. 5b to 5f need 5a, and their order can change if new timings say so. 2b comes after 5d since 2026-12-31, on Tughlok's word, and only if nano bots are still slow then.

## Timings

Milliseconds of work for 1/60 of a second at 0.5x, 1720 x 650 cells. "Moving" is two ticks at once.

Measured on Tughlok's PC (24 threads, RTX 4060) on 2026-12-31, commit `7fc2e94`:

| Full screen of | Moving | Picture | Rewind | Total | Undo copy, once per stroke |
| --- | --- | --- | --- | --- | --- |
| Nano bots, packed | 85.7 | 25.4 | 10.0 | 121 | 16.8 |
| Nano bots, loose | 89.9 | 22.7 | 11.2 | 124 | 13.1 |
| Molten metal, packed | 19.7 | 24.7 | 9.6 | 54 | 25.2 |
| Molten metal, falling | 64.8 | 21.0 | 16.5 | 102 | 15.6 |
| Steam, packed | 77.4 | 15.5 | 9.5 | 102 | 8.6 |
| Eight materials, falling | 54.2 | 12.1 | 10.1 | 76 | 11.7 |
| Water, falling | 45.8 | 6.8 | 10.9 | 63 | 10.0 |
| Sand, falling | 43.5 | 6.2 | 9.8 | 60 | 10.2 |
| Sand, one big block | not measured | | | | |

After step 1, measured on Tughlok's PC on 2026-12-31. The PC was slower than in the first table, also for work that step 1 doesn't touch, so compare the two picture columns, which were measured minutes apart in Claude's browser pane:

| Full screen of | Picture without the card | Picture with it | Total with it |
| --- | --- | --- | --- |
| Nano bots, packed | 42.6 | 0.7 | 148 |
| Nano bots, loose | 36.8 | 0.7 | 142 |
| Molten metal, packed | 45.2 | 1.4 | 55 |
| Molten metal, falling | 37.7 | 1.4 | 128 |
| Steam, packed | 43.8 | 2.0 | 130 |
| Eight materials, falling | 23.1 | 1.6 | 99 |
| Water, falling | 15.7 | 0.8 | 98 |
| Sand, falling | 15.8 | 0.7 | 93 |
| Sand, one big block | 8.6 | 0.3 | 46 |

After step 3, measured on Tughlok's PC on 2026-12-31, still the slow day. "Before" is `speed` with step 1, minutes earlier in the same browser pane. "Again" is a stroke on a scene that hardly changed since the last one:

| Full screen of | Rewind before | Rewind after | Undo copy before | First undo copy after | Again | Total after |
| --- | --- | --- | --- | --- | --- | --- |
| Nano bots, packed | 17.6 | 2.1 | 21.7 | 19.1 | 0.2 | 120 |
| Nano bots, loose | 18.7 | 2.2 | 22.0 | 18.4 | 0.0 | 131 |
| Molten metal, packed | 16.9 | 2.2 | 44.7 | 14.1 | 0.1 | 34 |
| Molten metal, falling | 24.4 | 2.3 | 29.3 | 20.1 | 0.2 | 104 |
| Steam, packed | 17.4 | 2.1 | 14.7 | 16.3 | 0.1 | 136 |
| Eight materials, falling | 15.6 | 1.9 | 18.6 | 15.6 | 0.1 | 95 |
| Water, falling | 19.0 | 2.1 | 17.0 | 7.9 | 0.0 | 87 |
| Sand, falling | 17.6 | 1.9 | 16.9 | 8.6 | 0.0 | 67 |
| Sand, one big block | 7.3 | 1.2 | 9.1 | 7.9 | 0.0 | 49 |

From here on the timings fill the rewind memory once before they start, because the first use of new memory is slow. That took part of the time in the "before" column: on a cloud machine, about a tenth of today's rewind time.

After step 2a, with steps 1 and 3, measured on Tughlok's PC on 2026-12-31. The PC was as fast as in the first table again. "Before" is `speed` with steps 1 and 3 (`266e521`). Both ran twice in turn in Claude's browser pane, and these are the means:

| Full screen of | Moving before | Moving after | Total before | Total after |
| --- | --- | --- | --- | --- |
| Nano bots, packed | 77.4 | 11.9 | 80 | 14 |
| Nano bots, loose | 82.9 | 26.7 | 85 | 29 |
| Molten metal, packed | 17.3 | 6.1 | 20 | 7 |
| Molten metal, falling | 62.8 | 65.0 | 65 | 68 |
| Steam, packed | 76.1 | 15.2 | 79 | 18 |
| Eight materials, falling | 53.9 | 52.3 | 56 | 55 |
| Water, falling | 48.5 | 48.6 | 51 | 51 |
| Sand, falling | 44.2 | 45.1 | 46 | 47 |
| Sand, one big block | 23.7 | 23.9 | 25 | 25 |

After step 4, measured on Tughlok's PC on 2026-12-31, commit `760737f`, in Claude's browser pane. After it only comments, the picture check and the size of the shared memory changed. "Before" is the same copy with `?cores=1`, "after" is what the game picks there, 5 cores. Single runs, minutes apart:

| Full screen of | Moving before | Moving after | Total before | Total after | Target |
| --- | --- | --- | --- | --- | --- |
| Nano bots, packed | 11.9 | 4.8 | 14.0 | 7.2 | 12 |
| Nano bots, loose | 26.5 | 8.6 | 28.5 | 10.6 | 17 |
| Molten metal, packed | 5.9 | 1.7 | 6.7 | 2.6 | 8 |
| Molten metal, falling | 64.8 | 24.9 | 67.6 | 27.4 | 31 |
| Steam, packed | 14.9 | 6.8 | 17.7 | 9.8 | 23 |
| Eight materials, falling | 48.4 | 26.1 | 50.6 | 28.3 | 28 |
| Water, falling | 48.4 | 17.6 | 50.5 | 19.5 | |
| Sand, falling | 44.7 | 17.6 | 46.6 | 19.5 | |
| Sand, one big block | 24.6 | 8.5 | 25.6 | 9.4 | |

Moving with other numbers of cores on the same PC, the same day (`9d821f6` and `dfcf726`). Means over four to seven runs, each the best of three rounds. 1 and 2 are from one run. With 10, 12 and 16 it was no faster than with 8:

| Full screen of | 1 | 2 | 4 | 5 | 6 | 7 | 8 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Nano bots, packed | 12.5 | 8.3 | 5.4 | 4.0 | 4.4 | 4.5 | 4.3 |
| Nano bots, loose | 27.4 | 17.5 | 10.1 | 9.2 | 8.9 | 7.8 | 7.7 |
| Molten metal, packed | 6.1 | 3.8 | 2.1 | 1.9 | 1.7 | 1.6 | 1.6 |
| Molten metal, falling | 65.8 | 37.3 | 22.6 | 19.1 | 22.8 | 19.0 | 21.2 |
| Steam, packed | 14.7 | 8.4 | 5.0 | 4.9 | 4.4 | 4.3 | 5.0 |
| Eight materials, falling | 49.6 | 28.5 | 21.7 | 22.9 | 25.3 | 26.6 | 32.2 |
| Water, falling | 48.1 | 28.4 | 16.9 | 16.7 | 16.1 | 15.4 | 19.8 |
| Sand, falling | 44.7 | 25.7 | 15.2 | 15.2 | 14.2 | 14.2 | 15.5 |
| Sand, one big block | 24.4 | 15.6 | 9.9 | 10.5 | 8.1 | 9.3 | 9.6 |
| All together | 293 | 174 | 109 | 104 | 106 | 103 | 117 |

Estimated totals. Only the first column is measured. The rest is that column divided by the gains in the trials, which ran on a cloud machine with 4 cores:

| Full screen of | Today | After 1 | After 2a | After 3 | After 4 | After all of 5 |
| --- | --- | --- | --- | --- | --- | --- |
| Nano bots, packed | 121 | 97 | 29 | 22 | 12 | under 12 |
| Nano bots, loose | 124 | 102 | 43 | 35 | 17 | 10 |
| Molten metal, packed | 54 | 30 | 19 | 12 | 8 | under 8 |
| Molten metal, falling | 102 | 82 | 82 | 69 | 31 | 14 |
| Steam, packed | 102 | 88 | 54 | 47 | 23 | 11 |
| Eight materials, falling | 76 | 65 | 65 | 58 | 28 | 12 |
| Water, falling | 63 | 58 | 58 | 50 | 25 | 12 |
| Sand, falling | 60 | 54 | 54 | 48 | 26 | 12 |

2b, 6 and 7 are not in it, because nothing about them has been measured.

Add a table with the date and commit here after every item. Don't overwrite old ones.

## Lightning, jets and library (2027-01-01, not a step of this plan)

Merged into `speed` on Tughlok's word ([pull request 21](https://github.com/TughlokS/SandFallingSimulation/pull/21)). `perf/behavior.mjs` against `speed`, `perf/cores.mjs 4` and `perf/behavior.mjs cores 4` find no difference, and the scenes of `perf/rules.mjs` take as long as before, as far as the noise of a cloud machine shows (up to 20% between runs).

What a tick of lightning costs there, in a world of 1720 x 650 cells, in ms, median and worst 1%:

| | Before | After |
| --- | --- | --- |
| Jet at 30%, empty world | 0.02 / 0.12 | 0.02 / 0.07 |
| Jet at 60%, empty world | 0.09 / 0.21 | 0.09 / 0.22 |
| Jet at 80%, empty world | 0.09 / 0.23 | 0.14 / 0.28 |
| Jet at 80%, over steel | 0.08 / 0.29 | 0.13 / 0.32 |
| Jet at 100%, empty world | 0.05 / 0.13 | 0.05 / 0.17 |
| Largest brush, any scene | | 0.001 / 0.15 |

The jet's lightning has the blasts of the brush since that day too. That adds up to about 0.06 ms to the worst 1% of ticks and nothing to the median, and it changes what the jet destroys. Cells lost in 2 seconds at 30%, 60% and 80% force, before and after: wood 0, 0, 150 and 68, 257, 320; sand (mostly to glass tubes) 0, 1, 714 and 14, 45, 765; stone and steel the same as before.

Known: "water puts out burning wood under water" depends on chance and fails here with the usual seeds, like on `speed`.

## Light (2027-01-01, not a step of this plan)

A new material, on its own branch from `speed`. Tughlok tried it and had it published on 2027-01-01 (pull request 23 into `speed`, then `speed` into `main`). `perf/behavior.mjs` against `speed` (5c9a95d) and `perf/behavior.mjs cores 4` find no difference, so the other materials act as before. The scenes of `perf/rules.mjs` take as long as before, within 6%, and `perf/same-picture.html` finds no difference between the two ways of drawing light.

What two ticks at once cost in a world of 1720 x 650 cells on one core of a cloud machine, whole game, in ms, median and worst 5%:

| | Light | Lightning |
| --- | --- | --- |
| Jet at 50% into deep water | 0.4 / 0.7 | 0.5 / 4.9 |
| Jet at 100% into deep water | 5.8 / 9.5 | 11.8 / 20.2 |
| Jet at 50% in a closed steel room | 2.0 / 4.0 | |

Drawing it costs, without the graphics card, in ms for a picture, median: 2.1 for a wide open beam, 1.7 for the largest brush held down, and 5.4 for a closed steel room with 1,440 pieces. Lightning at 80% costs 1.2.

The look changed after Tughlok's first try-out, as thin lines didn't read as light. A beam of up to about 80% doesn't flicker at all in `perf/flicker.html`. For the held brush that page shows far more than there is: its own checks take so long that up to six ticks pass between two pictures. At the usual two ticks, about one of 777 blocks is brighter for a single picture, from rays that pass by.

Known: "water puts out burning wood under water" still fails with the usual seeds, as above.

## Glow of hot things (2027-01-01, not a step of this plan)

Hot things show the real colors of heat and light up the cells around them, on a branch of its own from `speed`. Tughlok tried it and had it published on 2027-01-01 (pull request 25 into `speed`, then `speed` into `main`). Only the picture changes: nothing in `src/sim/` was touched. `perf/same-picture.html` finds no difference between the two ways of drawing, and `perf/flicker.html` finds no stale cells in its scenes with lava, steel and hot things at rest.

Milliseconds for one picture of 1720 x 650 cells with everything drawn again, median, on Tughlok's PC in the app's browser pane, before and after. "Waited for" includes waiting for the card after every picture, which the game never does, and varies a lot between runs.

| Whole screen of | Game's thread, with the card | Card waited for | Without a card |
| --- | --- | --- | --- |
| steel at 1400 °C | 0.6, 0.6 | 8.0, 9.0 | 17, 32 |
| steel bars at 1400 °C | 1.2, 0.7 | 3.5, 4.8 | 4, 15 |
| lava | 0.5, 0.5 | 2.3, 5.2 | 22, 34 |
| cold stone | 0.3, 0.3 | 2.9, 4.8 | 6, 6 |

Cold stone costs the same either way, so its difference shows how far runs are apart. Not timed on a phone.

## Locked jets (2027-01-02, not a step of this plan)

Up to four jets that go on firing by themselves, on a branch of their own from `speed`. Tughlok tried them and had them published on 2027-01-02, together with the small changes (pull request 27 into `speed`, then `speed` into `main`). No falling speed, temperature or reaction changes, and without a locked jet nothing in the air gets more room than before.

What it costs on a full screen at 0.5x cells, whole game for 1/60 of a second on one core of a cloud machine, in ms:

| | |
| --- | --- |
| One jet of sand at full force | 2.4 to 3.1 |
| Four of sand | 5.5 to 8.4 |
| Four of water | 4.3 to 8.1 |
| Sand, water, fire and lava | 5.1 to 8.1 |
| Four of fire | 3 |
| Four of lightning | 0.7 |
| Four of light | 0.6 |

Drawing what flies takes 4.2 ms for four jets of sand without a graphics card, and 1.7 for one. Not timed on Tughlok's PC or on a phone.

Known: rewinding reaches less far back while strong jets fire, about 1 s with four of them instead of 10 s, because its memory has a limit and every piece in the air is saved. "Water puts out burning wood under water" still fails with the usual seeds, as above.

## Small changes (2027-01-02, not a step of this plan)

Sixteen small changes that Tughlok collected, built on the branch of the locked jets. Tughlok tried them and had them published on 2027-01-02 (pull request 27 into `speed`, then `speed` into `main`). No falling speed, temperature or reaction changes.

- **Keys and mouse:** G shows the grid (Ctrl + G before), L only locks and Shift + L stops all jets, X goes back to the last material, a middle click picks, and ? opens a panel with all shortcuts. Alt shows nothing any more, but Alt + wheel stays. Choosing a material puts the eraser away.
- **Messages:** solids can't be shot, all jets stopped, and the browser asks before a tab with a scene closes.
- **Looks:** colorful icons for all tools, new pictures for smoke, steam and nitrogen, dark names on the buttons, a small color scale in the heat view, and locked jets that show only a circle away from the mouse.
- **Lightning in a pause** waits as sparks and strikes when the game goes on.

Zooming with Ctrl + wheel and dragging the view came after it, see below.

Nothing here runs inside of a step, so there are no new timings. 416 of 417 tests pass. "Water puts out burning wood under water" still fails with the usual seeds, with the same 40 of 64 pieces left as in step 2a.

## Zoom at the mouse (2027-01-02, not a step of this plan)

Number 10 of the small changes, on top of the others, as a pull request of its own. Tughlok tried it and had it published on 2027-01-02 (pull request 28 into `speed`, then `speed` into `main`). No falling speed, temperature or reaction changes.

- **Ctrl + wheel** changes the cell size one step at a time, and sideways what is under the mouse stays there. The floor stays at the bottom. A pinch on a touchpad adds up to the same steps. It changed the tool size before, and Ctrl + wheel the material.
- **Middle drag** moves the view sideways while part of the scene is hidden.
- **The walls follow the screen**, as Tughlok asked after trying it. What is outside stands still until the view gets there again, and nothing of it is lost. That also holds for a smaller window, undo and redo.
- **Locked jets** keep their place in the scene. Before, the edge of the window and the dock could push them. Outside of the view they wait.

The world is only as large as the screen, so the physics is the same as before and costs the same. Timed on a cloud machine without a graphics card, in a 3440 x 1440 window full of sand, in ms: one step of a drag at 0.75x 5, a zoom step from 0.5x 53, from 0.75x 25, and all the way back out to 0.5x 65. At 0.5x everything fits, so nothing can be dragged there.

426 of 427 tests pass. "Water puts out burning wood under water" still fails as before.

Good to know:

- Rewinding starts anew after a zoom and after a drag.
- A view that was dragged starts at a whole cell, so a drag goes in steps of one cell.
- A locked jet under the dock fires from there, while its dot stands beside the dock.

## Colliding jets (2027-01-02, not a step of this plan)

Jets that meet push, heat, cool and change each other, always with the same winner. Tughlok agreed to build it beside the speed plan, in 12 steps that collect on `claude/project-thread-wdp3rn`. Nothing of it is in `speed` or live. Drawn materials and single jets stay as they are.

| Step | Status |
| --- | --- |
| 1. Power cards and formulas | built, no change in the game yet |
| 2. The referee | built, no change in the game yet |
| 3. Drops know their jet | built, looks and plays as before |

**Step 1** is `src/sim/clash-power.js`: the power card of a jet, what jets that meet do to each other, where two of them meet, and what goes on. `node perf/balance.mjs` plays all 105 pairs in 30 setups each. Its wins are the same as in the plan, and so are all 105 meeting points.

- **Timings** on a cloud machine, one core: the cards of five jets take 0.001 ms, and what five of them do to each other 0.003 ms.
- **More force never makes a jet do worse.** In 200,000 random setups of three and four jets, none turned from ahead to behind as it got stronger. Its own push fell in 11 of 3.6 million steps, by at most 3.4%, with wide fans.
- **Changed in the plan:** wear from several jets doesn't add up any more, only the largest part counts. Before, wet sand between sand and gravel had 639 of its push left at 80% force and 290 at full force. Now it has 944 and 1,196. Nothing changes for two jets.
- **Good to know:** a jet that gets stronger can free one enemy from another, for example when it boils the water that cooled the lava. Those against it then gain more than 0.5% of all push there, in 0.4% of the steps.

**Step 2** is `src/sim/referee.js`: the line of each jet, all places where lines meet, and what goes on from there as a line of its own. All 120 pairs at two forces and two distances meet where the formula says.

- **Timings** on a cloud machine, one core, median of 2,000 ticks (`node perf/clash.mjs`): any five jets on a screen of 1720 x 650 cells take 0.09 to 0.13 ms, depending on how busy the machine is, two jets 0.02, and four through one point 0.06 to 0.08. The hardest setup there, five strong jets that cross in seven places, takes 0.17 to 0.25, so more than the 0.15 that the plan allows for five.
- **Order and sides:** in 250,000 random setups of 2 to 5 jets, the mirrored setup always had the same places. In any order they are the same to the last digit.
- **Rounds:** 97% need at most 4. About 1 of 1,000 setups uses all 12. Their answer is still always the same, but a meeting behind the last place can be missing.
- **Gentle jets:** the place is at most 8.6 cells from the middle of the real drops, in 631 setups at 25 and 50% force.
- **Jets through one point are one place**, however hard each one pushes. Before, they were sometimes one place, sometimes two and sometimes a ring, and 2% more force could change the winner: 12 times in 185,000 steps, now once in 220,000. That once isn't a jump: a stronger fire takes the cooling off another fire, which then wins. In 0.1% of such setups the lines are still two places.
- **Two jets straight against each other, and one across them:** all three meet where the third one crosses. If its push there is less than 2% of theirs, it changes nothing for the two. At that limit the place jumps, but the winner stays the same in 150,000 steps.
- **All drops of a jet are in its places.** When a place that had a share of them is gone, the others get it.

**Step 3** is `src/sim/clash.js`: every jet has a seat, every drop a mark that says which jet it comes from, and the places where jets meet are worked out in every tick. They belong to the scene, so undo, rewinding, zooming and dragging the view take them along. Drops don't react to them yet.

- **A single jet is the same bit by bit.** All 17 materials at 3 forces, with one and two ticks in a step and 4 seeds, end in the same world with the same random numbers as in the live version. `tests/single-jets.json` holds that recording.
- **Timings** on a cloud machine, one core, full force, 1720 x 650 cells, median per tick of 7 runs each, before and after: 1 jet 1.02 and 1.03 ms, 2 jets 1.53 and 1.62, 4 jets 4.75 and 4.87. Of that, finding the places takes 0.06 ms for two jets and 0.15 for four. It is more than `perf/clash.mjs` shows, because here the jets also fill the screen with what they shoot, and their lines have to look at it.
- **A full sky:** two equal jets differ by at most 1 drop in 120 ticks, whichever is first. This is the one thing that plays differently, and only when there is no room for all. The pieces of lightning aren't counted in that yet.
- **Places** of a jet that swings by 90 degrees through another one move by at most 8 cells per tick, and the place is never gone on the way.
- **For step 4:** the line of a stopped jet isn't used yet. Its run keeps its mark and counts the ticks since it stopped, as long as a drop flies on average (`lastsFor`). Drops that bounce off a wall lose their mark, because they are spray.
- **For step 5:** undo of what lands where the screen sleeps is tested with the drops of two jets. The products of a clash need the same check once there are some.

## How to run the timings

**On Tughlok's PC, for the targets.** Start `py serve.py` and open http://localhost:8000/perf/ . It takes about 20 seconds and shows the table above. `?only=nano` runs only the scenes with "nano" in their name. `?draw=plain` draws without the graphics card, and `?cores=1` uses one core. Both also work in the game itself. `?cores=1,4,8` compares how long moving takes with each number of cores. With the card, `picture` only counts what the game's own thread spends.

**Anywhere, to compare two versions on one machine.** Never compare numbers from two machines.

```
git worktree add ../baseline bd88b0f
node perf/rules.mjs . ../baseline              moving only, all scenes; add a word to filter
node perf/history.mjs . ../baseline            rewind and undo, all scenes; add a word to filter
node perf/profile.mjs "nano bots, packed"      which functions take the time
node perf/behavior.mjs ../baseline             does it still behave the same (about a minute)
node perf/cores.mjs 4                          do sand and water fall as far with four cores (about two minutes)
node perf/behavior.mjs cores 4                 everything else with four cores (about eight minutes; add a part to split it)
npm test
```

In any browser, http://localhost:8000/perf/same-picture.html draws scenes with and without the graphics card and compares every cell. Run it after every change to colors or streaks.

http://localhost:8000/perf/flicker.html plays the game itself on one core and on five, and looks at every picture in a row: whether it is right, whether anything changed after a step was over, and whether several cores give the same pictures as one. `late` and `stale` have to be 0. It takes about 10 minutes, or less with `?only=jet`. Keep the tab in front, because browsers pause it otherwise. Run it after every change to how pictures get to the screen, or to `src/sim/crew.js`.

Cloud machines are noisy: the same code can differ by half between runs. That is why `rules.mjs` takes the best of three processes.

If a target can't be checked on Tughlok's PC in the session, write the cloud numbers down as such and leave the item at "waiting for Tughlok's test".

## Conditions for every item

1. **Tests.** `npm test` passes, all 315 and any new ones. Two tests in `tests/reactions.test.js` depend on chance, also in today's code: with 32 other seeds, "water puts out burning wood under water" failed 13 times and "sand smothers burning oil, burning wood and flames" 5 times. If a change makes one of them fail, run both versions with the same 32 seeds (`SEED=100` and up). It passes if the new version fails no more often than chance explains. Don't loosen or skip a test.
2. **Behavior.** `node perf/behavior.mjs ../baseline` reports nothing as CHANGED. It checks the falling speed and top speed of every powder and liquid that falls, with one tick and two ticks a step. It also checks how long wood and oil burn, how fast a fire spreads, and how fast a swarm eats wood, all with one tick and two. Its `rules` part has one small scene for each other rule that moves something or passes heat on. Its worlds are small, so this doesn't cover several cores or the slower heat passes of worlds over 600,000 cells. For several cores, run `node perf/cores.mjs 4` and `node perf/behavior.mjs cores 4` as well, after every change to a rule or to `src/sim/crew.js`.
3. **Nothing gets slower.** No scene in `perf/` takes more than 5% longer than before the item, beyond noise.
4. **Same speed of play.** Things fall equally far per second at every refresh rate, and with one tick or two per step.
5. **Still works everywhere.** Phones, and browsers without the new feature, fall back to what the game does today.
6. **Test copy.** Tughlok has tried it. The easiest is their local folder "Falling Sand" with the server running. Then the pull request goes into `speed`.

The behavior check was itself checked on 2026-12-31. Identical code passes, with three sets of random numbers. It fails for doubled gravity, everything falling 3% slower, 3% slower with two ticks a step only, sand's top speed 10% or 40% lower, and sand that vanishes. Before that day it missed a lower top speed, because nothing fell long enough to reach it.

Later that day its fires and swarms were replaced, because they scattered too much. Each now runs 96 times instead of 24, in scenes where luck matters less. These changes were made on purpose in copies of the game. The new check caught all of them, and the old one missed the four it was tried on:

| Change | Old check | New check |
| --- | --- | --- |
| Wood burns 5% longer | missed | caught, 4.9% and 5.1% |
| Oil burns 5% longer | missed | caught, 5.4% |
| Flames heat the wood beside them 10% less | not tried | caught, fire spreads 6 to 8% slower |
| Bots bite 5% less often | missed | caught, 2 to 3% less wood gone |
| Bots bite 5% more often | missed | caught, 3% more wood gone |
| Bots run out 5% sooner | not tried | caught, 7% fewer bots |

Identical code still passes, with three sets of random numbers. When the last ember of a wood fire dies still scatters: that line only catches changes of about 9%.

The part `rules` came last that day, because changes to the rules that steps 2a, 4 and 5 rewrite still slipped through. With 18 changes of 10 to 20%, one at a time, the check caught 3 before and 16 after: how water, lava, sludge, smoke, nitrogen and steam move, what sinks how fast, acid, spitting lava, and heat inside and between materials. The two it misses hardly change anything: a 10% lower top speed for water flowing sideways, and 10% less pressure in water, which moves a dam break by 1%. It does catch 25% less pressure. Not covered: jets, explosions, charge and glass, which only the tests check. When a line looks changed, the check runs that part again with new random numbers and judges both runs together, since one of more than 100 lines looks changed by luck now and then. Steps 1, 2a and 3 passed this version, on commit `fe6de3a`.

It also showed that everything that sinks in a liquid sank 20 to 50% slower with two ticks a step, which the game uses as soon as a tick takes 5 ms (slow devices, and full screens on any PC). That was so before the speed work too. Fixed on Tughlok's word, in commit `bd88b0f`: what sinks gets its second try after everything had its first.

- With one tick a step nothing changed: 60 random scenes are the same cell for cell.
- With two, 0.5 seconds take sand 26 cells deep in water, as with one (15 before). All pairs match within a few percent when loose. In thick layers, liquids in other liquids are still 2 to 8% slower, acid in water 12%.
- Burning oil under sand now also ends the same: 239 of 312 pieces are left with two ticks, 221 with one, 286 before.
- It costs nothing where nothing sinks. A full screen of 30% sand sinking in water takes 116 ms a step instead of 91 to 97, on a cloud machine, because more really moves.
- So **the commit to compare with is `bd88b0f` from now on**, not `7fc2e94`: against that one, the two lines about sinking always say CHANGED.

The differences Tughlok has accepted (2026-12-31), and the only ones allowed:

- Done: with two ticks a step, things sink in liquids as fast as with one.
- 2b: in a loose swarm, bots deep inside stop jiggling until something comes near.
- 6: a big load holds its shape more while it falls.
- 7: melting, boiling and lighting may come up to 1/30 of a second later.

## The steps

Targets are for Tughlok's PC. Where a target is called a goal, no trial backs it.

### 1. Graphics card colors the picture

Give a WebGL2 shader the raw arrays (`cells`, `shade`, `life`, `temp`) and let it do what `liveColor`, `glow`, `stain` and `paintHeat` in `src/render/renderer.js` do. Keep the current painter as a fallback. Streaks and charge from `src/render/streaks.js` are drawn into the pixels today, so they need a way on top.

- **Target:** `picture` is 1 ms or less in every scene.
- **Tests:** all, and `tests/render.test.js` still covers the fallback. Add a check that both ways give the same colors, up to rounding and the random shimmer.
- **Must not change:** colors of every material, glow, stains, shimmer, streaks, lightning, the heat view, the brush bubble, sharp cell edges at every cell size.

**What was built (2026-12-31).** `src/render/card-renderer.js` colors on the card, `renderer.js` is the way without it, and both read the tables in `colors.js`. Without WebGL2 or a real graphics card, the game picks the old way by itself.

- **Check:** `perf/same-picture.html` finds the same picture on the RTX 4060: every material, shade, life and temperature at random, all jets, lightning, a burning swarm and the heat view.
- **Flash, found and fixed on 2026-12-31:** with everything at rest, a jet or lightning turned the scene black for single pictures, 98 times in four short shots on Tughlok's PC. Chrome empties the screen at the first thing drawn in a frame, and that came after the scene was already copied there. `same-picture.html` can't see it, because it draws twice in one frame. `flicker.html` can.
- **Target:** 1 ms is met in five of nine scenes. The others took 1.4 to 2.0 ms on a day when the PC took up to twice as long for the same work as in the first table. At that table's speed they would be at about 1 ms.
- **Without the card** nothing got slower. It draws the same pixels as before, except for flying nano bots: a color ran over 255, so some of them turned blue. They are pink now both ways.
- **What was slow at first:** without `gl.flush()` at the end, each frame waited for the one before it, 1 ms or more. Tables exported one by one from `colors.js` made the old way up to a quarter slower, so they are in one object.
- **For the other steps:** a chunk is only sent and colored when `redraw` says so. A rule that lets lava or molten metal sleep has to keep setting `redraw`, or its shimmer stops. If `cells`, `shade`, `life` or `temp` move to other memory, the card takes them from there at the next draw.
- **Not tested:** a real phone, Safari and Firefox. Frames per second at 200 Hz couldn't be measured in the browser pane.

### 2a. Stop working where nothing can happen

Every 32 x 32 block knows which materials are in and around it. Bots look for food, flames and charge only when some are near. Lava and molten metal deep in a pool stop keeping their block awake, and only their heat goes on. Gas looks for a free cell before it uses random numbers.

- **Target:** `moving` is at most 19 ms for packed nano bots, 32 for loose ones, 8 for packed molten metal and 43 for packed steam.
- **Tests:** all, above all `rest*.test.js`, `melting`, `steel` and `nitrogen`. Add tests that a sleeping pool wakes up when its wall is removed, when something lands in it, and when it cools.
- **Must not change:** how pools flow, cool, set and spit; how bots find food; how gas rises. Pools still shimmer while they sleep.

The trial counts the materials of all blocks anew on every step. Keep the lists up to date on writes instead, if that is faster.

**What was built (2026-12-31).** `World.kinds` has a bit for every material in a block. Every write adds to it, so it never leaves anything out. Blocks with bots, gas, lava or molten metal are counted anew while they are awake, to forget what is gone. All four targets are met.

- **Check:** in 325 random busy scenes with every material, sleeping pools and the bots' search for food gave exactly the same result as `7fc2e94`, bit by bit, with one tick and two. For that, gas and the way bots wander used the old code, because the new code takes fewer random numbers. Those two were compared by their means instead (height, spread, age, drops from a roof, acid rain, ice under nitrogen, chain explosions), and `behavior.mjs` finds nothing changed.
- **Tests:** `tests/idle.test.js` has 16 new ones. One runs a pool that may sleep next to one that is kept awake, and compares them cell by cell. Another checks after undo, rewind and resize that `World.kinds` leaves nothing out.
- **Chance:** `water puts out burning wood under water` now fails with the usual random numbers: 40 of 64 pieces of wood are left in one run, and it wants more than 40. Steam takes fewer random numbers, so this run got others. With 64 other seeds it fails 21 times, and 25 times in the code from before, so nothing got worse. The other test that depends on chance failed 8 times, and 14 before.
- **Pools** at the edge of the screen sleep too, which the trial left out. A sleeping pool is not saved for rewind 60 times a second any more, only when its heat is. That is why its total fell by more than its moving.
- **What was slow at first:** a few more instructions in `World.move` made falling water 8% slower. A move inside one block now wakes only that block, which makes up for it.
- **For the other steps:** whatever writes to `cells` directly has to call `World.addKind` or `World.takeStock`, and that goes for WebAssembly and other cores too. In `World.awake`, 2 is a pool that dozes: `step` skips it until something wakes it in the same step. `perf/trials/several-cores.patch` still holds the trial's version of 2a, so take only the cores from it.
- **Not better:** everything that falls. Falling molten metal, water and sand measured 0 to 4% slower, which is within the noise. One charge anywhere on the screen makes all bots look around again, as before.

### 3. Cheap rewind and undo

Save a frame for rewind with a small WebAssembly routine, and let undo copy only the blocks that changed since the last copy.

- **Target:** `rewind` is 4 ms or less in every scene. Goal for the undo copy: 4 ms or less when a stroke starts on a scene that hardly changed since the last one.
- **Tests:** all, above all `tools.test.js`, and undo and rewind in `heat`, `soak`, `nitrogen` and `jet`.
- **Must not change:** undo, redo and stepping bring back exactly the same scene. The history is never shorter than today.
- **Memory:** Tughlok decided on 2026-12-31 to keep rewind at its 72 MB. With a full moving screen that is about 10 frames (0.2 seconds), as before. One second would take about 420 MB.

**What was built (2026-12-31).** `src/history/save.c` compares a chunk with what was shown last, eight cells at a time. Its compiled form is inside `save-wasm.js`, so it needs no loading, and `sh src/history/build.sh` makes it. Browsers without it use the JavaScript version. Undo entries share the chunks that didn't change between them.

- **Target:** met in every scene, for rewind and for the undo copy on a scene at rest.
- **Same scene:** with the same random numbers, all nine scenes run cell for cell like commit `7fc2e94`, with undo, redo and stepping in between, and keep as many frames. `tests/history.test.js` checks that shared undo copies equal whole ones, and that both ways to save a frame give the same data.
- **Length of undo:** never shorter. On scenes that don't change much it is longer, up to the limit of 100 entries. The 64 MB count only the particles, so the notes on where they are can add 2 to 3% when the memory is full.
- **Not faster:** the first undo copy after everything moved. It is still a hitch of 8 to 20 ms when a stroke starts in a full moving screen. In JavaScript as it is; a compiled version would help if it bothers anyone.
- **Slightly slower:** pressing undo and resizing the window, by up to 4 ms per press on a cloud machine with a full screen.
- **For the other steps:** undo only copies chunks marked in `changed`, `warm` or `nextAwake`, or with `copied` at 0. A rule that changes cells in a sleeping chunk has to set one of them, or undo brings back an old state. `tests/history.test.js` is there to catch a missing mark. Rewind copies the world's arrays into its own memory, about a quarter of its time. After 5a it could read them directly.
- **Not tested:** a real phone, Safari and Firefox.

### 4. Several cores

Cut the world into upright stripes 128 cells wide. All even stripes run at once, then all odd ones. Each stripe still goes from the bottom row to the top. Heat already runs in four groups of blocks that don't touch, so each group can be shared out as it is. The page's own thread works too and waits for the others, so the rest of the game stays as it is. Start from `perf/trials/several-cores.patch`, which also holds 2a.

- **Target:** totals of at most 12 ms for packed nano bots, 17 for loose ones, 8 for packed molten metal, 31 for falling molten metal, 23 for steam and 28 for eight materials.
- **Tests:** all, on one core. Then every scene from `behavior.mjs` in a world wide enough for stripes, one core against several.
- **Must not change:** in the trial, sand fell about 4% less far on the way down, and water 1 to 7% further. Both have to be within 1% of one core. No particle gets lost. No seams show where stripes meet. Explosions, glass, flying particles and soaked liquid work across stripes.
- **Needs:** the headers `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`, from `serve.py` and from a `_headers` file on Cloudflare. GitHub Pages can't send them, so the game stays on one core there. Narrow worlds, such as phones, do too.

The trial leaves out what has to be shared between cores: the list `w.sinking` of what gets a second try, flying particles, the counters for soaked and steamed liquid, and charge.

**What was built (2026-12-31).** Not stripes. `src/sim/crew.js` lets every core take one row, and each row follows the one below it, 144 cells behind. Nothing reaches that far, so everything happens in the same order as with one core. The way through a row still changes by chance, and a row that goes against the others is done in pieces, cut only where no two grains want the same gap (`canCut` in `step.js`).

- **Why not stripes:** packed sand fell 3 to 5% less far with them, with one tick a step. With one core, the grain right above a gap never gets it first, and along the edge of a stripe it can. Tiles with sloping sides still lost 1 to 3%. Giving 8 or more rows in a row the same direction lost 2 to 3%.
- **Sand and water:** all 32 measurements are within 0.3% of one core, and could be off by 0.6% at most, counting chance. `perf/cores.mjs` measures it: loose, packed, falling on a table and off it, and sinking, with one tick and two. It fails when a difference could be 0.9%. With falling made 1% slower on purpose it reported 20 of the 32 as too far off, all eight loose ones at 1.1 to 1.2%.
- **The rest:** every scene of `behavior.mjs` in wide worlds, one core against four, shows nothing changed.
- **Always the same:** with the same random numbers, 2, 3 and 4 cores end cell for cell the same, unless something flies, soaks in or carries charge. There the order in which cores come is luck.
- **What the trial left out:** things that sink go on a list per row and get their second try in the same order. Flying particles, charge, and the counters for soaked and steamed liquid use atomic operations. While heat is shared out, cracks in glass and steam that comes out wait until all are done. `tests/cores.test.js` has 21 tests, also for undo, resize, and helpers that hang or never come.
- **Cores:** 5, or half of what the computer has if that is less. On Tughlok's PC, 5 to 7 are equally fast over all scenes, within the noise, and more is worse for mixed scenes: one slow core holds up all rows behind it. Worlds narrower than 512 cells stay on one.
- **Targets:** met, except that eight materials took 28.3 ms of 28 in that run. The best of three rounds is about 3 ms lower.
- **One core** does cell for cell the same as `bd88b0f` in 60 random scenes, and every scene takes at most 5% longer, on a cloud machine. Two things made it up to 15% slower at first: a call for every row instead of one for all, and bots that asked the shared counter for charge.
- **What was slow at first:** writing a mark that was already there, such as `nextAwake[c] = 1`, made every other core wait. Checking first took four cloud cores from about 1.5 times as fast as one to about 3 times. Use `World.stayAwake`.
- **Headers:** `serve.py` and `_headers` send them, and Cloudflare does, as seen on Tughlok's PC. Everything the site loads is its own, so nothing is blocked: page, fonts, icons and helpers all load, checked in Chrome. Without the headers the game starts as before, with one core. Anything loaded from another site later has to agree to it, or it is blocked.
- **Drawing:** the graphics card reads the shared memory in Chrome. Where a browser refuses, `card-renderer.js` copies first. `same-picture.html` finds the same picture both ways (`?copies`), on a software renderer and, for shared memory, on the RTX 4060.
- **Flicker:** none from the cores. `perf/flicker.html` ran 23 scenes on Tughlok's PC on 2026-12-31, 240 pictures each on one core and on five. Every picture was right, and nothing changed after a step was over. Side by side, the 18 scenes where nothing soaks in or boils look the same picture for picture, but for single cells of falling molten metal that are off by 1 of 255 from rounding. In the other five, chance goes its own way, but flicker as much.
- **Chance:** "water puts out burning wood under water" fails with the usual random numbers, as before on `speed`. With seeds 100 to 131 it fails 12 times in both versions.
- **Found on the way, not changed:** packed sand comes loose much later with one tick a step than with two. After 0.6 s it is 41 cells down with one, and 101 with two. It was so before step 4. But several cores make the game use one tick a step more often, so a full screen of packed sand can fall slower than it did on one core. Changing that is for Tughlok to decide.
- **For the other steps:** compiled rules have to work on one piece of a row at a time, in memory that threads share (see 5a).
- **Not tested:** a real phone, Safari and Firefox, and computers with 4 cores or fewer.

### 5. WebAssembly, one rule at a time

Only the busy rules move. Rare reactions stay in JavaScript, and so does a complete version of every rule until all of step 5 is done. The site has no build command, so the compiled file has to be in the repo, next to its source and one command that builds it.

For each item:

- **Tests:** all, with the compiled rule and with the JavaScript one. Add a test that runs both and compares the results.
- **Must not change:** what the two versions do, as `behavior.mjs` sees it. The game still starts when WebAssembly or several cores are missing.

#### 5a. Falling powders, and the setup

The build, loading, the fallback, the arrays in WebAssembly memory, the loop over the cells, and `motion.js` and `powder.js`. Decide here how it works with and without shared memory: a file built for shared memory can't use the other kind.

- **Target:** falling sand takes 12 ms or less in total. The trial was 2.6 times faster than JavaScript on one core.
- **Must not change:** slopes, sinking in liquids, trickling into coarser grains, glass broken by gravel.

#### 5b. Water, oil and acid

`flow`, `squeeze`, `glide` and `slip` in `liquid.js`.

- **Target:** falling water takes 12 ms or less in total.
- **Must not change:** splashes, waves, pressure, how fast pools level out, and that they come to rest.

#### 5c. Lava and molten metal

`updateLava` in `liquid.js`.

- **Target:** falling molten metal takes 14 ms or less in total, packed 8 or less.
- **Must not change:** flowing slower as it cools, setting, spitting, sinking through lava.

#### 5d. Nano bots

`nanobot.js`, without the explosions.

- **Target:** loose nano bots take 10 ms or less in total, packed 12 or less. The trial was twice as fast as 2a for loose bots, but left out explosions.
- **Must not change:** which food they choose, how long hard things take, what kills them.

#### 2b. Swarm rests as one

Only if nano bots are still slow after 5d. Otherwise mark it as dropped.

Store the moment each bot runs out instead of counting every bot down 60 times a second. A block deep in a swarm sleeps until its first bot is due, or until food, a flame, a charge or an explosion comes near.

- **Target (goal):** at most half of the `moving` time after 5d, for packed and loose nano bots.
- **Tests:** all, above all "fire sets off a swarm of nano bots in a chain", "a nano bot with nothing to eat explodes and is gone" and the nano bots in `electric` and `jet`. Add tests that undo, rewind, resize and pause keep every bot's time left.
- **Must not change:** bots still run out one by one after 1.5 to 3 seconds without food, never a whole block at once. Eating, chain explosions, and fire or charge setting off a swarm. Bots at the edge or near anything else still wander.

#### 5e. Gases

`gas.js`: smoke, steam and nitrogen. The table counts on this for steam, but no trial was made.

- **Target:** packed steam takes 11 ms or less in total.
- **Must not change:** rising, drifting, thinning out, dripping from cool roofs, acid rain, nitrogen on the floor.

#### 5f. Heat

`conduct` and `hop` in `thermal.js`. No trial was made.

- **Target (goal):** heat takes at most half as long as before. After it, every scene in the table is under 16.7 ms and eight materials take 12 or less.
- **Must not change:** all temperatures. The tests in `heat` and `steel` that check that no heat is made or lost pass with both versions.

### 6. Big blocks fall as one piece

When a whole block falls at one speed, move its rows in one copy. It breaks back into grains at its edges, when it lands, and when something hits it. This is the change people can see most, so Tughlok judges a test copy before the work is finished.

- **Target (goal):** "sand, one big block" takes at most half as long as after step 5.
- **Tests:** all, above all "particles fall like real objects, with fine and coarse steps alike". Add tests for jets, explosions and walls in the way.
- **Must not change:** falling speed, crumbling edges, thin pours, and where everything lies in the end.

### 7. Heat on the graphics card

Only if heat still takes more than a quarter of the `moving` time in any scene after 5f. Otherwise mark it as dropped.

- **Target (goal):** heat takes 1 ms or less of the game's own thread.
- **Tests:** all, on the version without a graphics card. Compare both versions with the heat lines of `behavior.mjs`.
- **Must not change:** all temperatures and how fast things cool. Results come at most two reaction steps (1/30 of a second) late. Fast lava must not leave heat behind: total heat stays the same as on the processor.

## What the trials showed

What costs the most today:

- **Work that changes nothing.** 84% of the time for packed nano bots goes into `updateNanobot`, looking for things that aren't there. Lava and metal deep in a pool are visited on every tick.
- **Colors.** Everything that shimmers is colored cell by cell, about 20 ns each. Packed molten metal takes longer to color than to move.
- **One core does everything.**
- Things at rest already cost next to nothing.

What worked, on a cloud machine with 4 cores unless it says otherwise:

| Trial | Before | After |
| --- | --- | --- |
| Colors on the graphics card, game thread, on the PC | 21 to 25 ms | 0.7 ms |
| 2a, packed nano bots, one tick | 68 ms | 14 ms |
| 2a, loose nano bots, one tick | 71 ms | 25 ms |
| 2a, packed molten metal, one tick | 22 ms | 9 ms |
| 2a, packed steam, one tick | 59 ms | 32 ms |
| Four cores instead of one, all scenes | | 1.5 to 2.8 times faster |
| Falling sand in WebAssembly, one tick | 45 ms | 17 ms |
| Saving a frame for rewind in WebAssembly | 16 ms | 5 to 7 ms |

What failed or gave too little:

- **Random number state in a typed array** instead of a field: no gain.
- **One 8-byte number per cell** instead of separate arrays: about 7% in WebAssembly. Not worth changing everything for.
- **Checking gas before the random numbers** did much less for loose steam (55 to 44 ms) than for packed steam.
- **2a does nothing for falling sand.** Only steps 4 and 5 help what really moves.
- **Upright stripes for several cores.** Sand and water fell at slightly other speeds. Step 4 was built another way.

Good to know:

- WebGL takes shared memory in Chrome. [Safari can't](https://caniuse.com/wf-webgl-sab), so there it gets a copy since step 4.
- The graphics card took about 8 ms until a picture was done, with all arrays sent whole and a readback. At 200 Hz a frame lasts 5 ms, so send only what changed.
- [GitHub Pages can't send headers](https://github.com/orgs/community/discussions/13309).
- Things cross the screen half as fast at 0.5x as at 1x. Scaling gravity to match is a separate choice for Tughlok, and would need new timings.
- Not measured on the PC: WebAssembly.

## Files kept from the trials

| File | What it is |
| --- | --- |
| `perf/index.html` | Timings in the browser, the ones that count |
| `perf/rules.mjs` | Times the moving in Node, for several versions side by side |
| `perf/history.mjs` | Times rewind and undo in Node, for several versions side by side |
| `perf/profile.mjs` | Which functions take the time |
| `perf/behavior.mjs` | Compares how two versions behave |
| `perf/cores.mjs` | Compares how far sand and water fall with one core and with several |
| `perf/node-crew.mjs` | Several cores in Node, for the checks and the tests |
| `perf/scenes.js` | The full screens they all use |
| `perf/trials/smarter-rules.patch` | 2a. `git apply` it on `7fc2e94` |
| `perf/trials/several-cores.patch` | 2a and 4, on `7fc2e94`. Both are built now, and 4 in another way, so only of use for `browser.cjs`. Adds `cores/`: `times.mjs nanobot:1,sand:.8` for timings, `same.mjs` to compare one core with four, and `browser.cjs` for a real browser, with `isolated.py` as its server |
| `perf/same-picture.html` | Compares the picture with and without the graphics card |
| `perf/flicker.html` | Looks at every picture of the game for flicker, on one core and several |
| `perf/trials/grains.c`, `grains.mjs`, `grains-cores.mjs` | Steps 5a and 5d: falling sand and wandering bots, on one core and several |
| `perf/trials/build.sh` | Compiles the C files, with clang and wasm-ld |

The `.cjs` files need Playwright. The trials are throwaway code: take ideas and numbers from them, not finished work. Delete `perf/trials/` when step 5 is done.
