# Canvasly Architecture & Technical Design Document

This document outlines the architectural decisions, performance optimizations, state synchronization protocol, and conflict resolution strategy for **Canvasly**.

---

## 1. System Architecture & Data Flow

```
                     +--------------------------------------------------+
                     |                 CLIENT BROWSERS                  |
                     |  +----------------+        +------------------+  |
                     |  |    Client A    |        |     Client B     |  |
                     |  |  (Canvas UI)   |        |   (Canvas UI)    |  |
                     |  +-------+--------+        +--------+---------+  |
                     +----------|--------------------------|------------+
                                | WS                       | WS
                                |                          |
                                v                          v
+-----------------------------------------------------------------------------------+
|                              NODE.JS SERVER (ws)                                  |
|                                                                                   |
|  +----------------------+  +----------------------+  +-------------------------+  |
|  |      server.js       |  |       rooms.js       |  |    drawing-state.js     |  |
|  | Static Server & HTTP |  | User Presence &      |  | Single Source of Truth  |  |
|  | WS Frame Routing     |  | Accent Color Pool    |  | Server Operation Log    |  |
|  +----------------------+  +----------------------+  +-------------------------+  |
+-----------------------------------------------------------------------------------+
```

---

## 2. WebSocket Protocol Schema

All WebSocket communication uses UTF-8 JSON frames distinguished by a top-level `type` discriminator string.

### Inbound (Client -> Server)

| Type | Payload Schema | Description |
| :--- | :--- | :--- |
| `CURSOR_MOVE` | `{ x: number, y: number }` | Broadcasts client cursor in **World Space** coordinates. |
| `STROKE_START` | `{ strokeId, tool, opType, color, size, startPoint: {x, y}, fillMode?, tolerance? }` | Initializes in-flight stroke or shape/fill operation (`opType`: `freehand`, `spray`, `fill`, `line`, `rect`, `ellipse`, `arrow`, `triangle`, `diamond`, `rounded-rect`, `polygon`, `star`). |
| `STROKE_POINTS` | `{ strokeId, points: Array<{x, y}> }` | Batched point chunk in World Space (~25ms buffer). |
| `STROKE_END` | `{ strokeId, points: [...], opType?, shapeInfo?, fillMode?, tolerance? }` | Finalizes stroke or shape/fill operation into server `opLog`. |
| `UNDO` | `{}` | Requests **per-user local undo** for requesting socket. |
| `REDO` | `{}` | Requests **per-user local redo** for requesting socket. |
| `CLEAR_CANVAS` | `{}` | Requests canvas wipe for all clients. |

### Outbound (Server -> Client)

| Type | Payload Schema | Description |
| :--- | :--- | :--- |
| `INIT` | `{ user: {id, name, color}, presence: [...], snapshot: { history, inFlight } }` | Sent on connection; includes user metadata and full history replay. |
| `USER_JOINED` | `{ user: {id, name, color}, presence: [...] }` | Broadcast to peers when a user connects. |
| `USER_LEFT` | `{ userId: string, presence: [...] }` | Broadcast to peers when a user disconnects. |
| `CURSOR_MOVE` | `{ userId: string, x: number, y: number }` | Relayed cursor coordinates in World Space. |
| `STROKE_START` | `{ userId, strokeId, tool, opType, color, size, startPoint, fillMode, tolerance }` | Relayed in-flight stroke/operation initialization. |
| `STROKE_POINTS` | `{ userId, strokeId, points: [...] }` | Relayed batched points chunk. |
| `STROKE_END` | `{ userId, strokeId, points: [...], opType, shapeInfo, fillMode, tolerance }` | Relayed stroke/operation finalization. |
| `SYNC_STATE` | `{ strokes: Array<Stroke>, triggeredBy: string, action: 'undo'\|'redo'\|'clear' }` | Authoritative state reset broadcast when history changes. |

---

## 3. Local vs. Shared Client State Boundaries & UI Layout Architecture

A core architectural boundary in **Canvasly** is the strict separation between **Collaborative Shared State** and **Local UI Preferences**:

| Category | State Items | Storage Location | Synced over WS? | Rationale |
| :--- | :--- | :--- | :--- | :--- |
| **Shared Collaborative State** | Stroke vectors, points, colors, sizes (1-100px), shape bounds (`line`, `rect`, `ellipse`, `arrow`, `triangle`, `diamond`, `rounded-rect`, `polygon`, `star`), flood fill operations (`fill`), `opLog`, active user presence | Server `drawing-state.js` & `opLog` | **YES** | Every user must see identical artwork vectors, shapes, and fills in chronological order. |
| **Local Visual Preferences & Actions** | Tool Selection Mode (`brush`, `eraser`, `spray`, `fill`, `line`, `rect`, `ellipse`, `arrow`, `triangle`, `diamond`, `rounded-rect`, `polygon`, `star`, `pan`), Shape Fill Mode (`outline` vs `fill`), Canvas Download PNG, Canvas Background Theme (Dark / Light Studio), Grid Pattern (Dot, Line, Blueprint, Plain), Viewport Pan/Zoom `(offsetX, offsetY, scale)` | Client `localStorage` / memory | **NO** | Active tool selection, viewport transforms, and canvas PNG download exports are personal actions. Downloading a PNG copy of the canvas is a local-only export action rendered on the client using an offscreen canvas; it requires zero server/opLog involvement. |

### UI Layout Structure: Top Horizontal Toolbar + Left Shapes Rail
- **Top Horizontal Toolbar**: Hosts primary drawing controls (Draw, Erase, Spray Brush, Fill Bucket, Pan), color palette swatches, stroke width slider, canvas theme/pattern settings, actions (Undo, Redo, Download PNG, Replay, Clear), and user profile chip.
- **Floating Vertically Centered Left Shapes Rail**: Positioned 18px from the left edge, vertically centered in the space between the top toolbar (`>24px` gap) and minimap reserved area (`>140px` bottom clearance).
- **Responsive Icon-Scaling (No Scrollbar)**: To avoid scrollbars while preventing minimap collision as more shape tools are added, the left Shapes rail dynamically scales down button sizes (`38px` -> `32px` -> `28px` -> `24px`) and vertical gaps on shorter viewports via CSS variables and runtime window resize observers.

---

## 4. Deep Dive: Key Architectural & Performance Decisions

### A. Spray Brush Protocol Reuse & Deterministic Renderer
- **Protocol Reuse Rationale**: The Spray Brush uses the exact same `STROKE_START`/`STROKE_POINTS`/`STROKE_END` network pipeline as standard brush strokes. A spray stroke is fundamentally composed of sequential cursor points in World Space; only the client rendering function differs by scattering dots within radius $R = \max(5, \text{size})$. Reusing the existing protocol avoids creating redundant WebSocket message types.
- **Deterministic Dot Scattering**: To prevent scattered dots from flickering or shifting position during viewport pan/zoom redraws, dot offsets are calculated using a deterministic pseudo-random seed based on point coordinates `(x, y)` and dot index.

### B. Flood Fill Algorithm Choice (Scanline / Queue-Based vs. Recursive) & Tolerance Handling
- **Algorithm Choice**: Flood fill operates directly on raw canvas `ImageData` pixels (`getImageData`/`putImageData`). A **non-recursive FIFO queue loop** is chosen over recursive depth-first fill to eliminate the risk of JavaScript call stack overflow on large canvas regions.
- **Anti-Aliasing Tolerance**: Soft/anti-aliased stroke edges contain semi-transparent intermediate color values. The flood fill engine evaluates RGBA color distances against a configurable tolerance threshold ($\Delta C \le 32 \times 4$), preventing color leakage through faint stroke boundaries.

### C. Parametric Shape Storage Rationale vs. Point Arrays
- **Storage Decision**: Shapes (`line`, `rect`, `ellipse`, `arrow`) are stored parametrically using start and end points `[p1, p2]` alongside `type` and `fillMode` metadata.
- **Why Parametric is Superior**: Transmitting 2 control points instead of hundreds of interpolated mousemove points reduces WebSocket payload size by **>90%** and guarantees 100% crisp vector rendering at any zoom scale.

### D. Point Batching Strategy (~25ms Frame Buffer)
- **Decision**: Intermediate mouse move points accumulate into a local `pointBuffer`. A timer flushes buffered points over the socket every **25ms** (~40Hz).

### E. World-Space Storage vs. Client Viewport Matrix (Infinite Canvas)
- **Decision**: All stroke points, shape bounds, and cursor locations are converted from screen space $(x_s, y_s)$ to **World Space** $(x_w, y_w)$ before storing or broadcasting.

### F. Per-User Local Undo Strategy & Tradeoffs
- **Architecture**: Each operation in `opLog` contains `userId`. When Client A sends `UNDO`, `drawing-state.js` scans `opLog` backwards to find the last active operation where `stroke.userId === 'userA'`.
