# Canvasly 🎨 | Real-Time Collaborative Workspace

**Canvasly** is a real-time collaborative vector canvas application built with **Vanilla JavaScript, HTML5 Canvas 2D API, Node.js, and Native WebSockets**.

Featuring a **Top Horizontal Toolbar** with local **Canvas Download (PNG)**, a **Slim Vertical Left Shapes Rail with Hover Tooltips & Responsive Icon Scaling**, **Deterministic Spray Brush**, **Scanline Flood Fill Bucket**, **Parametric Shape Tools** (Line, Rect, Ellipse, Triangle, Diamond, Rounded Rect, Polygon, Star, Arrow), an **Infinite Canvas with Pan/Zoom**, **Per-User Local Undo/Redo**, **Live Collaborator Cursors**, and **Timelapse Replay with WebM Video Export**.

---

## 🌟 Layout & Key Features

### 1. Top Horizontal Studio Toolbar (Responsive & Overflow-Free)
- **Logical Section Grouping**: Grouped into 6 distinct visual sections separated by subtle vertical dividers for readability:
  - **Group A (Canvas Settings)**: Dark/Light studio theme toggle, de-emphasized background grid pattern selector.
  - **Group B (Primary Tools)**: Normalized 36px buttons for Brush (`Draw`), Eraser (`Erase`), Spray Brush (`Spray`), Fill Bucket (`Fill`), Pan (`Pan`).
  - **Group C (Palette Swatches)**: Color swatches with 7-8px dot spacing and custom color picker.
  - **Group D (Stroke Size)**: Bounded slider container with size label, 1-100px range slider, and live accent dot.
  - **Group E (History Actions)**: Undo (`Ctrl+Z`), Redo (`Ctrl+Y`), Download Canvas (PNG), Timelapse Replay, and isolated Clear Canvas (Trash).
  - **Group F (User Profile Chip)**: Pinned to the far right with prominent separation for identity info.
- **Default Full Text Labels**: Primary tools (`Draw`, `Erase`, `Spray`, `Fill`, `Pan`), history actions (`Undo`, `Redo`, `Download`, `Replay`), and stroke size (`Size`, `6px`) render with full text labels by default at standard desktop viewports (1920px, 1440px, 1280px).
- **Dynamic Presence Capping**: Collaborator chips cap inline at max 3 users; additional connected users collapse into a `+N more` chip with an interactive popover list.
- **Priority Collapse Order (Zero Clipping)**:
  1. *Standard Desktop (>= 1250px)*: All text labels display in full next to their icons.
  2. *Medium Viewports (1250px - 1101px)*: Internal button padding and gaps tighten while maintaining all text labels.
  3. *Space-Constrained Viewports (<1100px)*: Button text labels (`.btn-label`) collapse to compact 36px icon-only mode with active tooltips.
  4. *Highest Priority*: The user's own identity chip (`Artist 2 (You)`) stays 100% visible and unclipped at all screen widths.

### 2. Vertically Centered Left Shapes Rail (Floating Panel)
- **Self-Contained Floating Panel**: Positioned 18px from the left edge, vertically centered below the top toolbar (`>24px` gap) and above the bottom minimap zone (`>140px` clearance).
- **Responsive Icon Scaling (No Scrollbar)**: Scales icon sizes and gaps dynamically on shorter viewports to guarantee collision-free layout without scrollbars.
- **Expanded Shape Tools**:
  - **Line Tool** (`L`): Click-drag-release straight vector line.
  - **Rectangle Tool** (`R`): Click-drag-release rectangle shape.
  - **Ellipse Tool** (`C`): Click-drag-release circle/ellipse shape.
  - **Triangle Tool**: Click-drag-release vector triangle.
  - **Diamond Tool**: Click-drag-release rhombus/diamond shape.
  - **Rounded Rect Tool**: Click-drag-release rounded rectangle shape.
  - **Polygon Tool**: Click-drag-release regular hexagon shape.
  - **Star Tool**: Click-drag-release 5-point star shape.
  - **Arrow Tool** (`A`): Click-drag-release vector arrow with arrowhead.
  - **Shape Fill Mode Toggle**: Switch between Outline-Only and Filled shapes for all applicable vector shapes.
  - **Magic Ink Auto-Snap Toggle** (`M`): Automatic freehand shape recognition classifier.
- **Hand-Crafted Hover Tooltips**: Hovering any shape icon displays a smooth custom tooltip to the right ("Line", "Rectangle", "Ellipse", "Triangle", "Diamond", "Rounded Rect", "Polygon", "Star", "Arrow", "Fill / Outline Mode", "Magic Ink Auto-Snap").

### 3. Local Canvas Download (PNG Export)
- Exports the canvas's full vector drawing bounds (or current viewport if empty) along with the active background theme and grid pattern.
- Purely client-side, local export using Canvas 2D API rendering to an offscreen canvas and triggering a `.png` download.

### 4. Spray Brush Tool
- Scatters dots randomly within a radius tied to stroke size.
- Uses a **deterministic pseudo-random hash algorithm** based on point coordinates to ensure scattered dots remain 100% stable during viewport pan/zoom without flickering.

### 5. Flood Fill Bucket Tool
- Fills contiguous bounded regions operating directly on canvas pixel `ImageData`.
- Uses a **non-recursive FIFO queue scanline loop** with tolerance matching to prevent color leakage across soft anti-aliased stroke boundaries.

---

## 🚀 Quick Start Guide

### Prerequisites
- [Node.js](https://nodejs.org/) (v16.0.0 or higher recommended)

### Installation & Running Locally

1. Clone or navigate to the project directory:
   ```bash
   cd collaborative-canvas
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Start the server:
   ```bash
   npm start
   ```

4. Open your browser and navigate to:
   ```text
   http://localhost:3000
   ```

---

## 🧪 Testing Multi-User Collaboration Across Tabs

To test real-time collaboration across multiple tabs:

1. Open **Tab 1** (`http://localhost:3000`) and **Tab 2** (`http://localhost:3000`) side by side.
2. **Shapes Rail & Hover Tooltips**:
   - Hover over the shape icons in the left rail of Tab 1; observe tooltips ("Line", "Rectangle", "Ellipse", "Triangle", "Diamond", "Rounded Rect", "Polygon", "Star", "Arrow") appearing to the right.
   - Select the **Triangle**, **Diamond**, or **Star Tool** in Tab 1 and drag on the canvas; observe live preview and crisp parametric vector rendering in Tab 2.
   - Toggle **Shape Fill Mode** in the left rail to draw filled vs outlined shapes across all new shapes.
3. **Canvas Download**:
   - Click the **Download** button on the top toolbar to export a `.png` file containing all drawn strokes and background pattern.
4. **Per-User Local Undo**:
   - Draw strokes in Tab 1, then draw in Tab 2. Press `Ctrl+Z` in Tab 1; only Tab 1's strokes are undone without affecting Tab 2's drawing history!
5. **Timelapse & Video Export**:
   - Click the **Replay** button on the top toolbar to open the scrubber bar and export a WebM timelapse video (`Canvasly-Timelapse.webm`).

---

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `B` | Select Brush Tool |
| `E` | Select Eraser Tool |
| `S` | Select Spray Brush Tool |
| `F` | Select Fill Bucket Tool |
| `L` | Select Line Tool (Left Rail) |
| `R` | Select Rectangle Tool (Left Rail) |
| `C` | Select Ellipse Tool (Left Rail) |
| `A` | Select Arrow Tool (Left Rail) |
| `M` | Toggle Magic Ink Auto-Snap |
| `H` / `Space` (Hold) | Pan Canvas Viewport |
| `Ctrl + Z` | Undo Local Stroke |
| `Ctrl + Y` / `Ctrl + Shift + Z` | Redo Local Stroke |
| `Ctrl + 0` | Reset Viewport Zoom & Pan |
