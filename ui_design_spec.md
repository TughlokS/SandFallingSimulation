# UI/UX Master Specification: High-Fidelity Glassmorphism Interface

## 1. Design Philosophy & Aesthetic
**Style:** Modern Glassmorphism (Frosted Glass).
**Core Principles:** Minimalism, Translucency, Soft Shadows, Floating Geometry.
**Iconography:** SVG icons stored in `index.html`, so the game works offline.
**Typography:** System Sans-Serif (Inter, Roboto, or San Francisco). Clean, white text.

### 1.1 The "Glass" CSS Recipe
The AI must strictly adhere to these visual parameters to avoid a "muddy" look:
* **Surface:** `background: rgba(20, 20, 25, 0.85);` (Dark, so text stays readable over bright particles)
* **Blur:** None. Blurring a moving canvas costs time in every frame and made the first strokes stutter. The dark surface looks almost the same.
* **Border:** `border: 1px solid rgba(255, 255, 255, 0.15);` (To define edges)
* **Shadow:** `box-shadow: 0 8px 32px 0 rgba(0, 0, 0, 0.3);` (Deep depth)
* **Rounding:** `border-radius: 20px;` (Pill/Soft shape)
* **Text Color:** `#FFFFFF` (White) with slight text-shadow for contrast.

---

## 2. Layout Architecture
The app consists of three Z-Index layers:
1.  **Layer 0 (Background):** A dark, subtle gradient (e.g., Deep Slate to Black) to make the glass effect pop.
2.  **Layer 1 (Canvas):** The `HTMLCanvasElement` covering 100% Width and 100% Height (`fixed`, `top: 0`, `left: 0`).
3.  **Layer 2 (UI overlay):** Floating containers interacting via `pointer-events`.

---

## 3. Component A: The Left Toolbar (Tools)
**Position:** Fixed, Vertically Centered (`top: 50%`, `transform: translateY(-50%)`), Left: 20px.
**Shape:** Vertical Pill (Width ~60px, Height: Auto).
**Behavior:** Flex column, gap 16px, padding 16px.

### 3.1 Tool Definitions & States

**1. Brush Tool**
* **Icon:** `fa-paint-brush`
* **Active State:** Icon glows/highlights.
* **Hover Interaction:** Reveals a **Vertical Slider Popup** just to the right of the icon.
    * *Slider Logic:* Adjusts `brushSize` (integer 1-50).
* **Cursor Logic:**
    * **Hide** default system cursor.
    * **Render** a custom "Brush Reticle" (white wireframe circle) on the canvas that matches the exact pixel diameter of `brushSize`.

**2. Eraser Tool**
* **Icon:** `fa-eraser`
* **Hover Interaction:** Reveals **Vertical Slider Popup** (same component as Brush).
    * *Slider Logic:* Adjusts `eraserSize`.
* **Cursor Logic:** Same "Reticle" behavior as Brush, but perhaps a different color (e.g., Red outline).

**3. Fill Tool**
* **Icon:** `fa-fill-drip`
* **Cursor Logic:** CSS `cursor: url('path/to/bucket-icon.png'), auto;` OR a custom DOM element following the mouse. No reticle.

**4. Element Picker**
* **Icon:** `fa-eye-dropper`
* **Cursor Logic:** CSS `cursor: url('path/to/dropper-icon.png'), auto;`.

**5. Grid / Zoom Toggle**
* **Icon:** `fa-border-all`
* **Click Action:** Toggles visibility of the pixel grid overlay.
* **Hover Interaction:** Reveals **Vertical Slider Popup**.
    * *Slider Logic:* Adjusts `cellSize` (Zoom Level).
    * *Behavior:* As `cellSize` increases, the simulation grid appears to zoom in (fewer total cells fit on screen). As it decreases, the grid zooms out (more cells).

**6. Clear Canvas**
* **Icon:** `fa-trash`
* **Action:** Resets grid to 0. Add a subtle "shake" animation on click for feedback.

---

### 3.2 Aiming the jet

- Alt, or the Shoot button, switches jet mode on and off. The button stays lit while it is on, also while a solid material is chosen. Solids can't be shot, so the brush draws them until the next loose material.
- A press pins the nozzle: an 18px ring filled with the material's color.
- The jet fires away from the pull, like a slingshot, for as long as the press lasts.
- A band stretches from the nozzle toward the pointer. It goes from 6px and faint to 2px and bright as the force rises, and stops where the force is full, also when the pointer goes on. It ends in a hollow 16px ring, and a dot in the material's color fills the ring at full force.
- Full force is a seventh of the window's shorter side, between 72px and 180px. Toward an edge that is closer than that, the room that is left is enough, but never less than 40px. The first 8px do nothing.
- Two dashed lines show how far the jet spreads.
- A panel shows the force in large digits, then the temperature of the jet, its speed, what it can do, and what it is about to hit and how hot that is. Electricity shows its voltage and about how far it reaches instead of temperature and speed, and also its temperature once it is a beam. The full beam goes on until it hits something, so it shows no reach. The panel sits beside the pointer on the side away from the jet. On touch screens it sits at the top, or at the bottom while the hand is up there. It never leaves the screen.

### 3.3 Tool settings

- A right click on the canvas opens a small panel beside the pointer with the one setting of the tool in hand: brush size, eraser size or jet spread. The wheel and the arrow keys move its slider. Esc or a click anywhere closes it, and that click already draws.
- On touch screens, a tap on the lit tool opens and closes its slider.

## 4. Component B: The Right Element Bar (Materials)
**Position:** Fixed, Vertically Centered, Right: 20px.
**Shape:** Mirror of the Left Toolbar (Same width, rounded corners, glass style).
**Layout:**
* **Header:** Small label or icon indicating "Elements".
* **Scroll Area:** If elements exceed height, use a hidden scrollbar (`scrollbar-width: none`) but allow scrolling.
* **Items:** Circular color swatches representing the element (Sand=Yellow, Water=Blue).
* **Label:** The element name is always visible under its swatch.

### 4.1 Phones
* **Upright (up to 700px wide):** the elements and tools dock in two rows below the canvas, so the floor is never covered. Undo, redo and playback sit at the top.
* **Sideways, and windows up to 640px high:** the side panels stay, with smaller buttons, and playback moves to the bottom center.
* **Sizes:** tap the active tool again to open its slider. Touch targets are at least 44px when upright.

---

## 5. Component C: The Sliders (Micro-Interaction)
To maintain the "Minimal" aesthetic, sliders are **not** visible by default.
* **Trigger:** They fade in (`opacity: 0` -> `1`) when hovering the parent tool icon.
* **Position:** Absolute, slightly offset to the right of the tool icon.
* **Style:**
    * Track: Thin white semi-transparent line.
    * Thumb: Solid white circle, no border.
    * Background: A small, dark glass container behind the slider to ensure visibility.

---

## 6. Global Cursor Management
The application must intercept mouse movement on the canvas.
* `pointer-events`: Ensure the UI elements have `pointer-events: auto` but the empty space around them allows clicks to pass through to the canvas if necessary (though usually, UI blocks painting under it).
* **Dynamic Cursor Implementation:** Use a `div` with `position: fixed; pointer-events: none;` that follows `clientX/Y` for the Brush Reticle to ensure 60fps smoothness without canvas clearing artifacts.