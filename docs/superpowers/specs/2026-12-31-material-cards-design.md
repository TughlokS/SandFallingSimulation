# Material cards and the jet pill

Picked by Tughlok from drawings on 2026-12-31.

**Why:** see what a material does without trying it, and aim the jet without a big panel in the way. The cards should feel like something to collect, in the look the game already has.

## What it does

- **Computer, Shift held:** a small card (foil edge) about the material under the mouse, with the temperature it has now. Over empty space it is about the material in hand. In the library it is a large card (full art) beside the panel, about the tile under the mouse.
- **Phone, a material held in the library:** the small card, above the finger. Letting go then picks nothing. A finger that slides in from the material button and rests on a tile gets the card too, and letting go still picks.
- **Jet:** a pill whose border fills up with the force. It has the picture, the force from 0 to 100 and the temperature of what is fired. On a computer a tag shows what the jet hits and how hot that is. Phones don't get the tag.

## Rules

- The card must never be in the way of Shift + click lines or Shift while aiming. Any press of the mouse or of another key puts it away until Shift is pressed again.
- What is on a card comes from `src/elements.js`, never from a second list. Only the rarity is new in there.
- Rarity is a look: nothing is locked or collected.
- Nothing flashes. A card changes to another material only after that has been under the mouse for a moment.

## Approaches

- **One card for everything:** simpler, but the large one hides too much of the world, and the small one wastes the room beside the library.
- **Both, by place (picked).**
- **Jet:** a small foil card, a round gauge, power cells and an upright tube were drawn too. The pill covers the least and shows the force without reading a number.
