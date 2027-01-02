# Falling Sand

A sandbox in the browser where every grain has its own temperature. Draw with 19 materials, then heat them, freeze them, soak them, blow them up or cut them with lightning, and see what they do to each other.

**[Play it](https://tughloks.github.io/SandFallingSimulation/)**, on a computer or a phone. There is nothing to install.

![A burning wooden house between a lava fall that steams in a lake and a steel mast that is hit by lightning](docs/screenshot.png)

## The sandbox

There is no goal and no score. You get an empty world, a floor, and materials that behave a lot like the real ones:

- **Heat matters.** Every cell has a temperature, and heat flows from one to the next. Wood catches fire when it is hot enough, steel melts at 1,450 °C, and water has to take up the heat before it boils. Nothing changes in an instant, though heat travels faster here than in real life.
- **Things soak.** Sand, gravel, ash and wood take up water and oil. Damp wood is hard to light, oily sand burns on its surface, and wet sand holds steep walls.
- **Things fall and flow.** Gravity, momentum and water pressure are close to life. Powders pile up, liquids find their level, gases rise or crawl along the ground.
- **You can shoot.** The jet fires almost any loose material. Pull back like a slingshot: a longer pull makes it faster and hotter. Water at full force wears down stone, and lightning at full force cuts steel.
- **You can go back.** Undo and redo, pause, and step through it frame by frame.

## Materials

| Group | |
| --- | --- |
| Special | <img src="icons/fire.svg" width="20" alt=""> Fire &nbsp; <img src="icons/electricity.svg" width="20" alt=""> Electricity &nbsp; <img src="icons/light.svg" width="20" alt=""> Light &nbsp; <img src="icons/nanobot.svg" width="20" alt=""> Nano Bot |
| Gases | <img src="icons/smoke.svg" width="20" alt=""> Smoke &nbsp; <img src="icons/steam.svg" width="20" alt=""> Steam &nbsp; <img src="icons/nitrogen.svg" width="20" alt=""> Nitrogen |
| Liquids | <img src="icons/water.svg" width="20" alt=""> Water &nbsp; <img src="icons/acid.svg" width="20" alt=""> Acid &nbsp; <img src="icons/oil.svg" width="20" alt=""> Oil &nbsp; <img src="icons/lava.svg" width="20" alt=""> Lava &nbsp; <img src="icons/molten-metal.svg" width="20" alt=""> Molten Metal |
| Powders | <img src="icons/sand.svg" width="20" alt=""> Sand &nbsp; <img src="icons/gravel.svg" width="20" alt=""> Gravel |
| Solids | <img src="icons/stone.svg" width="20" alt=""> Stone &nbsp; <img src="icons/steel.svg" width="20" alt=""> Steel &nbsp; <img src="icons/wood.svg" width="20" alt=""> Wood &nbsp; <img src="icons/glass.svg" width="20" alt=""> Glass &nbsp; <img src="icons/ice.svg" width="20" alt=""> Ice |

Four more only form by themselves: ash, wet sand, sludge and oiled wood. The picker can take them from the world.

The library has a search and filters for what is hot, cold, burns, conducts, soaks or can be shot.

## Things to try

1. Pour lava into water, and watch it turn to stone under the steam.
2. Set oil on fire, then pour water on it.
3. Build a glass jar and fill it with lava. Then cool the jar with nitrogen.
4. Put one end of a steel bar in lava and ice on the other end.
5. Let sand soak up oil, and light it.
6. Shoot electricity at a steel mast that stands in a lake.
7. Release nano bots on a wooden house, and drop one flame on them.
8. Build a room of steel with a glass window, and shoot light into it.
9. Press H at any time to see the heat.

## Controls

| Key | Action |
| --- | --- |
| B, E, F, I | Brush, eraser, fill, picker. Hold the picker on a phone to read the temperature under your finger. |
| ? | All shortcuts at a glance, also behind the three dots. A click beside the panel closes it, and meanwhile the shortcuts work, so you can try them. |
| G | Grid |
| Ctrl + wheel | Zoom toward the mouse, as with the slider of the grid. The floor stays at the bottom. The edges of the screen are the walls. What is outside of them stands still, and zooming back out shows the whole scene again. A pinch on a touchpad does it too. |
| Middle drag | Move the view sideways while part of the scene is hidden. The walls move along. |
| H | Heat view: blue is cold, red to white is hot |
| Right click | The setting of the tool in hand: brush size, eraser size or jet spread. Wheel and arrows change it. A click or tap on the lit tool opens it too, or press a tool and slide to change it in one move. Sizes and the material are kept for the next visit. |
| `[` and `]`, or Alt + wheel | The same setting without the panel |
| Wheel | Next or previous material, in the order of the library. A strip with all of them shows which one comes next. With the eraser in hand, choosing a material brings the brush back, here and everywhere else. |
| Middle click | Take the material under the mouse |
| X | Back to the last material, and again to return |
| Material button | Tap it for the library, or hold it, slide to a material and let go. A double tap goes back to the last material. In the library, Enter takes the first match and Esc closes it. |
| Hold Ctrl | The jet, until you let go. Then the tool from before is back. A shot goes on without Ctrl until you let go of the mouse. The Shoot button keeps the jet on until you choose another tool. Press to pin the nozzle, then pull back like a slingshot. The jet fires the opposite way, and a longer pull means more force. The border of the pill beside the mouse fills up with the force. It also shows how hot the jet is, and a tag shows what it hits. |
| L or right click while aiming | Lock the jet: it goes on firing by itself, with the same material, force and direction. Up to four at once. Drag the dot to move it, and drag the handle on its ring to turn it (Shift turns in neat steps). Click the dot to get the pull line back and change the force. Right click the dot to stop it. Undo takes back each of these. |
| Shift + L | Stop all locked jets. Ctrl + Z brings them back. In the middle of a shot it locks, like L. |
| Hold Shift | A card about the material under the mouse: how hot it is, and when it melts, boils, burns or freezes. Over empty space it is about the material in hand, and in the library about the one you point at. |
| Shift while aiming | Keep the force and only turn |
| Hold D | Clear the canvas. The button in More takes two taps. |
| Ctrl + Z, Ctrl + Y | Undo, redo |
| Space, Left, Right | Pause, previous frame, next frame |
| Shift + click, Shift + drag | Line from the last point, straight stroke |

Closing the tab takes the scene with it. Where there is one, the browser asks first, as Ctrl + W is easily hit while Ctrl holds the jet. Many phones never ask.

On a phone, one finger draws. Hold the material button, slide to a material and let go. What doesn't fit on the bar is behind the three dots, and holding a button shows its name. Holding a material in the library shows a card about it, and moving the finger over the others shows theirs. While you aim the jet, a tap with a second finger locks it. Tap its dot to turn, aim or stop it, and drag the dot to move it.

## What reacts with what

| Material | Reactions |
| --- | --- |
| Water | Puts out fire and burning wood, and leaves the wood damp. Now and then an ember survives inside. Soaks about 17 levels into sand and 4 into wood, turns ash into sludge, and runs through gravel. Boils at 100 °C and freezes at 0 °C. Poured on burning oil it makes a fireball. |
| Oil | Soaks about 11 levels into sand, 8 into ash and 19 into wood, and runs through gravel. Lights at 60 °C from a flame. Oily sand burns on its surface and keeps the oil below. Water pushes some of it out again. |
| Ice | Starts at -80 °C and freezes the water around it. Melts in the air in about half a minute, and much faster on anything hot. |
| Fire | Lights oil at once and dry wood after about a second. Damp wood has to dry first. Makes stone, gravel and glass glow. Dries wet sand and sludge, and boils acid. Steam, sand and mud choke it. |
| Hot stone and gravel | Light wood and oil, and boil water. Can crack when water hits them. |
| Lava | Starts at 1,250 °C and turns to stone as it cools, faster in water. Melts sand into glass and lights what burns, swallows ash. Some of it turns to gravel in water. |
| Steel | Carries heat and electricity far. Too tough for sand and water jets, and an explosion only heats it. A strong fire jet melts it into Molten Metal at 1,450 °C. No steam jet breaks it, unless it is below -50 °C and brittle. Acid and nano bots eat it slowly. |
| Molten Metal | Starts at 1,600 °C, sinks through lava, and turns back into steel as it cools, at once in water. Turns sand to glass and lights what burns, but melts no stone or glass (`spares`). |
| Nitrogen | A heavy gas at -190 °C that flows along the ground. Freezes water, puts out fire, turns steam to water and lava to stone, and cracks glass and hot stone. |
| Electricity | Lightning from the jet, or strikes that come down from the brush: one at a time for a small brush, up to six for the largest, each in its own moment. Painted while the game is paused, it waits as small sparks, at most twelve, and strikes from them when the game goes on or moves one frame forward. Where one lands, powder and water fly away, and it breaks through up to seven cells of wood and sets the rest on fire. Bolts bend toward steel and liquids, more the better those conduct and the gentler the jet is, and run on through them: far through steel, a little through acid, lava, water and mud. Lights wood and oil, sets off nano bots, and at high force turns sand to glass and melts stone. Every bolt has its own energy: it dims, forks and ends in threads as it spends it, and crawls along a wall it hits. A strike into dry sand leaves a thin tube of glass. The jet's bolts and its laser do the same where they land, with small blasts at low force and the brush's full ones near the top. From about 55% force on, the bolts get straighter and closer bit by bit, until they are one beam with branches that shoot out of it. At full force it has no end in the air, is as hot as the air in real lightning, 27,800 °C, and cuts even steel by turning it to vapor. A narrow spread joins them sooner, a wide one never. |
| Light | Flies straight through the air and out of the picture. Goes through glass, water, acid and ice and gets weaker there, and smoke and steam scatter it. Bounces off steel, which keeps 92% of it, and off Molten Metal, but the strongest light is too much for them: at full force nothing comes back. Everything else soaks it up and gets warm. Cooler than fire up to about 84% force, then its heat shoots up to 30,000 °C: it melts stone from about 80%, and at full force it turns what it hits to vapor and cuts through everything. Loose light from the brush only warms a little. Gentle light keeps nano bots going, and strong light sets them off. |
| Acid | Eats most things except glass. Water dilutes it until it is harmless, ash neutralizes it, heat boils it into fumes. |
| Sand | Smothers burning oil and wood. Trickles a few levels into gravel and ash. Sand and stone grind each other down in a jet. |
| Gravel | Lets water and oil through. A wall of it leaks, and a wall of sand does not. |
| Wet sand | Sand that is at least half full of water. Holds steep walls. Dries in the air, and faster next to heat. |
| Sludge | Thick mud that smothers fire. Dries back into ash. |
| Glass | Shatters when gravel or a jet hits it, or when it is hot and gets wet. Melts at 1,400 °C, so a glass jar holds lava. |
| Nano bots | Eat almost anything. Fire sets off a whole swarm in a chain. Lava and acid can kill them. |
| Smoke and steam | In a thick cloud together they rain weak acid. |

## Run it yourself

It is plain JavaScript with no build step, but the page uses modules, so it needs a local web server:

```
py serve.py
```

Then open http://localhost:8000. Any other static server works too, but Python's own `http.server` can refuse some files when a browser asks for many at once.

To play on a phone on the same Wi-Fi, run `py serve.py --phone` and open the address it prints.

Run the tests with `npm test` (Node 20 or newer, nothing to install).

How the code is laid out, and the rules it relies on, are in [docs/development.md](docs/development.md). The design of the interface is in [ui_design_spec.md](ui_design_spec.md).
