# UI design

## 1. Look

Minimal and dark. The world is the only thing with color, besides the pictures of the materials.

- **Surfaces:** solid `#1d1f23`, no border, no shadow, no blur. Blurring a moving canvas costs time in every frame.
- **States:** hover `#2a2d33`, chosen `#363a42`, under a sliding finger `#525966`, danger `#e5484d`.
- **Text:** `#f2f3f5`, and `#a4a9b3` for what matters less. Figtree, stored in `fonts/`.
- **Icons:** tools are 1.7px lines in `index.html`. Materials are vector pictures in `icons/`. Everything is on the page itself, so the game works offline.
- **Corners:** 16px for the dock, 20px for the library, 10px for buttons.

## 2. The dock

One dock holds everything. Every icon on it is 24px in a button of 44px, or 48px on a phone, without a name.

| | Dock | More |
| --- | --- | --- |
| Desktop | Material, brush, eraser, fill, picker, shoot, undo, redo, step back, pause, step forward, More | Grid, heat view, clear |
| Phone, and windows up to 650px high | Material, brush, eraser, shoot, undo, pause, More | Fill, picker, redo, step back, step forward, grid, heat view, clear |

- **Desktop:** it floats on the right, 40px from the edge, in the middle of the height, and ends right after its last button.
- **Phone, upright:** a bar along the bottom edge. It doesn't float, and the world ends above it, so nothing on the ground is covered. The buttons sit at least 24px above the edge, and 8px above the home bar where the phone says how high it is. Screens under 500px high have no home bar and keep 6px.
- **Phone, on its side:** the same bar along the right edge.
- **Names** pop up next to the mouse at once, with the key for it. A finger has to hold a button for 0.3 s, and then the name shows above it.
- **Sliders:** a click or tap on a chosen tool opens its slider, and the next one closes it. A right click opens it on any tool.
- **Clear** takes two taps within 3 s. The first one turns it red. Sliding to it counts as the first tap, so a slip can't wipe the world.
- **More** stays open while its buttons are tapped, so step back can be pressed many times. The next press anywhere else closes it, and already draws.

## 3. The library

- Every material has its picture and its name, under the headings Special, Gases, Liquids, Powders and Solids. Each group also has a tab.
- **Hold, slide, let go:** pressing the material button opens the library at once. The tile under the finger lights up, and its name takes the place of the search field, because the finger covers it. Letting go picks it and closes the library. Letting go outside changes nothing.
- **Tap:** the library stays open. A tap on a material picks it. A tap beside the library only closes it, and doesn't draw.
- **Double tap** on the material button goes back to the last material. Materials that were only passed with the wheel don't count.
- **Wheel:** turning it over the world goes to the next or the previous material. A strip beside the dock shows all of them in that order, with 24px icons and names, and the one in hand lit up. It goes away 0.5 s after the last turn. Where not all of them fit, it scrolls along. The mouse draws through it.
- **Search** looks at the start of every word in the name, other words for it (`aka`), the group, the filters, and what it turns into. With a mouse, the field is ready to type in. On a phone it isn't, or the keyboard would come up.
- **Filters:** Hot, Cold, Burns, Conducts, Soaks and Shoots. They come from the values in `src/elements.js`. With several on, a material has to fit all of them.
- All materials fit without scrolling on most phones. Where they don't, sliding to the end of the list scrolls it.

## 4. Drawing and aiming

### 4.1 Aiming the jet

- Holding Ctrl is the jet, and letting go brings back the tool from before. In the middle of a shot, that waits until the shot ends. The Shoot button keeps the jet on until another tool is chosen. The button is lit while the jet is on, also while a solid material is chosen. Solids can't be shot, so the brush draws them until the next loose material.
- A press pins the nozzle: an 18px ring filled with the material's color.
- The jet fires away from the pull, like a slingshot, for as long as the press lasts.
- A band stretches from the nozzle toward the pointer. It goes from 6px and faint to 2px and bright as the force rises, and stops where the force is full, also when the pointer goes on. It ends in a hollow 16px ring, and a dot in the material's color fills the ring at full force.
- Full force is a seventh of the window's shorter side, between 72px and 180px. Toward an edge that is closer than that, the room that is left is enough, but never less than 40px. The first 8px do nothing.
- Two dashed lines show how far the jet spreads.
- A panel shows the force in large digits, then the temperature of the jet, its speed, what it can do, and what it is about to hit and how hot that is. Electricity shows its voltage and about how far it reaches instead of temperature and speed, and also its temperature once it is a beam. The full beam goes on until it hits something, so it shows no reach. The panel sits beside the pointer on the side away from the jet. On touch screens it sits at the top, or at the bottom while the hand is up there. It never leaves the screen.

### 4.2 Tool settings

- A right click on the canvas opens a small panel beside the pointer with the one setting of the tool in hand: brush size, eraser size or jet spread. The wheel and the arrow keys move its slider. Esc or a click anywhere closes it, and that click already draws.

### 4.3 The cursor

- A ring shows the size of the brush or eraser, red for the eraser. The other tools show their icon.
- The label beside it shows the tool, the picture of the material, the size, and what is under the cursor and how hot it is.

## 5. Approaches that were not chosen

- **Five group buttons** along the edge, each with its own small panel: one press less for each material, but more on the screen all the time.
- **A library that is always open** beside the world: nothing to open, but it takes a third of the screen.
- **Pixel art icons:** they match the world, but look busy next to a minimal dock.
