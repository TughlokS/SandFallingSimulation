# UI design

## 1. Look

Minimal and dark. The only things with color are the world and the small pictures of the materials, tools and buttons.

- **Surfaces:** solid `#1d1f23`, no border, no shadow, no blur. Blurring a moving canvas costs time in every frame. Only the cards about a material and the jet's pill have a border and a glow, see 4.4, and the names of the buttons float on a shadow, see 2.
- **States:** hover `#2a2d33`, chosen `#363a42`, under a sliding finger `#525966`, danger `#e5484d`.
- **Text:** `#f2f3f5`, and `#a4a9b3` for what matters less. Figtree, stored in `fonts/`.
- **Icons:** small vector pictures with soft gradients and light from the upper left. The tools and buttons are symbols in `index.html`, 48 units wide, and the materials are files in `icons/`. Only what is no button is still drawn with lines: the turning arrow at a locked jet and the marks of the groups on the cards. Everything is on the page itself, so the game works offline.
- **Corners:** 16px for the dock, 20px for the library, 10px for buttons.

## 2. The dock

One dock holds everything. Every icon on it is 24px in a button of 44px, or 48px on a phone, without a name.

| | Dock | More |
| --- | --- | --- |
| Desktop | Material, brush, eraser, fill, picker, shoot, undo, redo, step back, pause, step forward, More | Grid, heat view, shortcuts, clear |
| Phone, and windows up to 650px high | Material, brush, eraser, shoot, undo, pause, More | Fill, picker, redo, step back, step forward, grid, heat view, clear |

- **Desktop:** it floats on the right, 40px from the edge, in the middle of the height, and ends right after its last button.
- **Phone, upright:** a bar along the bottom edge. It doesn't float, and the world ends above it, so nothing on the ground is covered. The buttons sit at least 24px above the edge, and 8px above the home bar where the phone says how high it is. Screens under 500px high have no home bar and keep 6px.
- **Phone, on its side:** the same bar along the right edge.
- **Names** pop up next to the mouse at once, with the key for it. They are light text on `#2a2d33` with 10px corners, a thin light edge and a soft shadow, because they lie over the dock and the world. The key sits on a small gray square, `#434853`. A finger has to hold a button for 0.3 s, and then the name shows above it.
- **Rulers:** a click or tap on a chosen tool opens its ruler, and the next one closes it. A right click opens it on any tool. Pressing a tool and sliding turns the ruler in the same move, and letting go puts it away. See 4.5.
- **Clear** takes two taps within 3 s. The first one turns it red. Sliding to it counts as the first tap, so a slip can't wipe the world.
- **Shortcuts,** only with a mouse: a button in More, or the ? key, opens a panel in the middle with every shortcut, in six small groups in three columns, about 850 by 370px. In a smaller window it has two columns or one, and scrolls. It has the surface of the library and no shadow. A click beside it, Esc or ? closes it, and that click draws nothing. The game and the shortcuts go on behind it.
- **More** stays open while its buttons are tapped, so step back can be pressed many times. The next press anywhere else closes it, and already draws.

## 3. The library

- Every material has its picture and its name, under the headings Special, Gases, Liquids, Powders and Solids. Each group also has a tab.
- **Hold, slide, let go:** pressing the material button opens the library at once. The tile under the finger lights up, and its name takes the place of the search field, because the finger covers it. Letting go picks it and closes the library. Letting go outside changes nothing.
- **Tap:** the library stays open. A tap on a material picks it. A tap beside the library only closes it, and doesn't draw.
- **Double tap** on the material button, or X, goes back to the last material. Materials that were only passed with the wheel don't count.
- **Wheel:** turning it over the world goes to the next or the previous material. A strip beside the dock shows all of them in that order, with 24px icons and names, and the one in hand lit up. It goes away 0.5 s after the last turn. Where not all of them fit, it scrolls along. The mouse draws through it.
- **Middle click** over the world takes the material under the mouse, if the mouse moves no more than 4px. Over empty space everything stays as it was.
- Choosing a material in any of these ways puts the eraser away for the brush. Fill and the jet stay in hand.
- **Search** looks at the start of every word in the name, other words for it (`aka`), the group, the filters, and what it turns into. With a mouse, the field is ready to type in. On a phone it isn't, or the keyboard would come up.
- **Filters:** Hot, Cold, Burns, Conducts, Soaks and Shoots. They come from the values in `src/elements.js`. With several on, a material has to fit all of them.
- All materials fit without scrolling on most phones. Where they don't, sliding to the end of the list scrolls it.

## 4. Drawing and aiming

### 4.1 Aiming the jet

- Holding Ctrl is the jet, and letting go brings back the tool from before. In the middle of a shot, that waits until the shot ends. The Shoot button keeps the jet on until another tool is chosen. The button is lit while the jet is on, also while a solid material is chosen. Solids can't be shot, so the brush draws them until the next loose material. A message says so at the first stroke, and again only after the jet was turned on anew or the material changed.
- A press pins the nozzle: an 18px ring filled with the material's color.
- The jet fires away from the pull, like a slingshot, for as long as the press lasts.
- A band stretches from the nozzle toward the pointer. It goes from 6px and faint to 2px and bright as the force rises, and stops where the force is full, also when the pointer goes on. It ends in a hollow 16px ring, and a dot in the material's color fills the ring at full force.
- Full force is a seventh of the window's shorter side, between 72px and 180px. Toward an edge that is closer than that, the room that is left is enough, but never less than 40px. The first 8px do nothing.
- Two dashed lines show how far the jet spreads.
- A pill of 140 by 32px shows the picture of the material, the force from 0 to 100 and the temperature of what is fired. Its border is 2px thick and fills up with the force, in the material's color, starting at the middle of the top. Dark colors such as oil's are lightened. The pill sits beside the pointer on the side away from the jet. On touch screens it sits at the top, or at the bottom while the hand is up there. It never leaves the screen or goes under the dock.
- With a mouse, a line leads from what the jet hits to a tag with its picture, how hot it is and whether it melts or burns. It looks through up to six cells of the jet's own material, which coats what it hits. Phones don't get the tag.

### 4.1.1 Locked jets

- L, a right click or a tap with a second finger locks the jet that is being aimed. It also works within a quarter of a second after letting go. The pull line goes away, and the pill glides over to the dot the jet comes out of. At most four at a time. A reload or clearing ends them, and a pause holds them.
- **At rest** there is only the dot, and right behind it a 28px circle with the picture of the material. The border of the circle fills up with the force, from the top, like that of the pill. 1.5 s after locking, the pill closes to this circle within 0.18 s, and it opens again when the mouse comes near. The heat view changes none of it.
- **Within 56px of the mouse** a thin ring comes up around the dot, 34px from it (46px for fingers), with a round handle with a turning arrow on the side away from the stream. Only the closest dot has one, and the full pill, clear of the stream. Near an edge or under the dock, the handle, the pill and the circle stand aside.
- Dragging the dot moves the jet, and dragging the handle turns it with the same force. Shift turns in steps of 15 degrees. The jet goes on firing meanwhile.
- A click on the dot brings the pull line back in place of the ring. Its end changes the force and the direction, until the next click, Esc, or a press anywhere else.
- A right click on the dot stops that jet, and Shift + L stops all, with a message that Ctrl + Z brings them back. L alone only locks: without a shot it says which keys stop them. While aiming both lock, because Shift also keeps the force.
- **Phones:** a tap on the dot shows the ring and the pill, and under that two buttons, Aim for the pull line and Stop.
- Undo takes back locking, moving, turning and stopping, one drag at a time. Rewinding shows the jets as they were.

### 4.2 Tool settings

- A right click on the canvas opens a small panel beside the pointer with the ruler of the tool in hand: brush size, eraser size or jet spread. The wheel and the arrow keys turn it. Esc or a click anywhere closes it, and that click already draws.

### 4.3 The cursor

- A ring shows the size of the brush or eraser, red for the eraser. The other tools show their icon.
- The label beside it shows the tool, the picture of the material, the size, and what is under the cursor and how hot it is.
- **In the heat view** the label is about what is under it: picture, name, temperature, and under them a 3px line in the colors of the heat view with a 9px dot at that temperature. All ten colors are equally far apart on it, and below -190 °C and above 1,300 °C the dot stays at the end. Over empty space it shows the tool as always. The card of Shift gets the same line at its bottom, and the label of a finger that holds the picker too. The three dots stay lit while the heat view is on. It has no numbers, to stay small.

### 4.3.1 Lightning in a pause

- Painting lightning while the game is paused leaves a spark for each strike that the brush would make: four cells in the colors of lightning, in a zigzag, with a soft blue glow of five cells around them. A drag leaves them along its way, 10 cells apart, or as far apart as a larger brush is wide. At most 12 wait, and the oldest goes first.
- A spark stands still and doesn't blink. It is gone once its lightning has struck.

### 4.4 Cards about a material

- **Small card,** 244px wide: picture, name, kind, rarity, and the temperatures where something happens to it, from hot to cold. The filled dot is where it is now, or where it usually is.
- **Large card,** 224px wide: the same with a large picture on a light in the material's color, what it can do (the filters of the library), and the name of its rarity.
- **Holding Shift** with a mouse shows the small card about the material under it, or about the one in hand over empty space. Over a material in the library it is the large card, left of the library, or the small one where there is no room. It takes 150 ms to show, and any other key or a press of the mouse puts it away until Shift is pressed again, so it is never in the way of straight lines. It changes to another material only after 240 ms, so nothing flickers.
- **A finger** that holds a material in the library for 0.4 s gets the small card above it. From then on the finger reads: the card glides along to every material it moves over and shows that one at once. The list doesn't scroll meanwhile, except when the finger comes near its ends. Letting go picks nothing. A finger that slid in from the material button and rests gets the cards too, and letting go picks as always.
- **Motion:** a card fades in within 180 ms while it moves 10px straight away from what it is about: the mouse, the library, or the finger. It never grows, because scaled text shimmers. It fades out where it stands. The light on the foil glides in from the side as it comes up. From one material to the next the card stays, and only its content fades and its height glides. It follows the mouse with a glide of about 40 ms, and changes sides only where it has no room.
- **Rarity** goes from 1 to 5: gray, green, blue, purple, gold. It colors the edge, the glow and the light on the foil, which goes along with the mouse. On a phone that light runs over the card once. Rarity is only a look.

### 4.5 Rulers

- Every setting has the same slider: marks that glide past a fixed white line, like the zoom of a camera. The marks go along with the pointer, and one that is let go glides the rest of the way.
- **Beside the dock** it stands up, 78 by 210px, with only the number. **On an upright phone and in the right click panel** it lies across, 74px high, with the name and the value. On the phone it is as wide as the screen.
- From one end to the other is 360px. Small brushes get more room than large ones. The cell size has a short mark for every 0.25x and a long one for every whole number, over 190px.
- **The bubble** is a round piece of the world beside the ruler, at least 44px wide, with the material in hand at the size it will have: one frozen press of the brush, the hole of the eraser with a rim of it, its own spray from the jet at half force, or one grain for the cell size. Solids can't be shot, so the jet shows sand for them. With lightning, the brush shows how many bolts come down. Dark materials get a light edge. It grows with the value. From 70% of the screen on, or where there is less room, it is drawn smaller and says by how much.
- Two taps put a setting back to how it was at first. The wheel and, once it has the keyboard, the arrow keys move it by one step.
- Sizes, the cell size and the material are kept for the next visit.

## 5. Approaches that were not chosen

- **All shortcuts on the buttons while Alt is held:** the names show them already, and many shortcuts have no button. The panel has them all.
- **Faded pills at locked jets:** hard to read with particles behind them.
- **Tools as thin gray lines:** calm, but lifeless beside the pictures of the materials.
- **Numbers on the scale of the heat view:** too large for a label at the mouse.
- **Five group buttons** along the edge, each with its own small panel: one press less for each material, but more on the screen all the time.
- **A library that is always open** beside the world: nothing to open, but it takes a third of the screen.
- **Pixel art icons:** they match the world, but look busy next to a minimal dock.
- **Locked jets without a ring,** with a click on the dot to aim and a button in the dock to stop: less on the screen, but turning a jet would mean setting its force again each time.
- **A ring that is always there:** easier to find, but four of them cover what the jets do.
- **Fill bar and wedge** in place of the rulers: easier to hit with a thumb, but less precise. A fixed tile for the sand would have shown large brushes too small.
