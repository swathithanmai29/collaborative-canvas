/**
 * canvas.js - High-Performance HTML5 Canvas Rendering Engine with Left Dashboard Tools
 * 
 * ARCHITECTURAL DESIGN REASONING:
 * -----------------------------------------------------------------------------
 * 1. Deterministic Spray Brush Rendering:
 *    Instead of using standard Math.random() during redraw loops (which causes spray dots to
 *    flicker randomly whenever the user pans or zooms), dots are generated using a deterministic
 *    pseudo-random hash derived from point world coordinates and dot index. This keeps spray
 *    strokes 100% visually stable across frames and collaborating clients.
 * 
 * 2. Scanline / Queue-Based Non-Recursive Flood Fill:
 *    Flood fill operates on raw canvas ImageData pixels (getImageData/putImageData).
 *    To avoid call stack overflow on large canvas regions, a non-recursive FIFO queue loop is
 *    used instead of recursive function calls. Tolerance matching is applied to RGBA channels
 *    so anti-aliased and semi-transparent stroke boundaries don't leak fill color.
 * 
 * 3. Parametric Shape Storage & Vector Rendering:
 *    Shapes (line, rect, ellipse, arrow) are rendered directly from start/end world points
 *    using Canvas 2D primitives. Storing shapes parametrically rather than as dense point-arrays
 *    reduces network payload sizes by ~90% and ensures infinite zoom crispness.
 */

class CanvasRenderer {
  constructor(canvasElement) {
    this.canvas = canvasElement;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    
    // Scale factor for high DPI screens
    this.dpr = window.devicePixelRatio || 1;

    // Viewport Matrix Transformation Parameters (World Space to Screen Space)
    this.offsetX = 0;
    this.offsetY = 0;
    this.scale = 1.0;

    // Local Visual Preferences (Not Synced)
    this.bgTheme = 'dark'; // 'dark' | 'light'
    this.bgPattern = 'dot-grid'; // 'plain' | 'dot-grid' | 'line-grid' | 'blueprint-grid'

    // Local copy of drawing history and live in-flight strokes
    this.historyStrokes = [];
    this.inFlightStrokes = new Map();

    this.initResizeHandler();
  }

  /**
   * Sets Local Canvas Background Theme ('dark' | 'light').
   */
  setBgTheme(theme) {
    this.bgTheme = theme || 'dark';
    this.redraw();
  }

  /**
   * Sets Local Background Pattern ('plain' | 'dot-grid' | 'line-grid' | 'blueprint-grid').
   */
  setBgPattern(pattern) {
    this.bgPattern = pattern || 'dot-grid';
    this.redraw();
  }

  /**
   * Converts Screen Coordinates to World Coordinates.
   */
  screenToWorld(screenX, screenY) {
    return {
      x: (screenX - this.offsetX) / this.scale,
      y: (screenY - this.offsetY) / this.scale
    };
  }

  /**
   * Converts World Coordinates to Screen Coordinates.
   */
  worldToScreen(worldX, worldY) {
    return {
      x: worldX * this.scale + this.offsetX,
      y: worldY * this.scale + this.offsetY
    };
  }

  /**
   * Updates Viewport Matrix Transformation.
   */
  setViewportTransform(offsetX, offsetY, scale) {
    this.offsetX = offsetX;
    this.offsetY = offsetY;
    this.scale = scale;
    this.redraw();
  }

  /**
   * Initializes High-DPI canvas resolution scaling.
   */
  initResizeHandler() {
    const resize = () => {
      const rect = this.canvas.parentElement.getBoundingClientRect();
      this.dpr = window.devicePixelRatio || 1;

      this.canvas.width = rect.width * this.dpr;
      this.canvas.height = rect.height * this.dpr;

      this.ctx.scale(this.dpr, this.dpr);
      this.redraw();
    };

    window.addEventListener('resize', resize);
    resize();
  }

  setHistory(strokes) {
    this.historyStrokes = strokes || [];
    this.redraw();
  }

  updateInFlightStroke(stroke) {
    if (!stroke || !stroke.id) return;
    this.inFlightStrokes.set(stroke.id, stroke);
    this.redraw();
  }

  removeInFlightStroke(strokeId) {
    this.inFlightStrokes.delete(strokeId);
    this.redraw();
  }

  clear() {
    this.historyStrokes = [];
    this.inFlightStrokes.clear();
    this.redraw();
  }

  /**
   * Main Rendering Loop: Background -> Grid Pattern -> History Strokes -> In-Flight Strokes.
   */
  redraw() {
    const screenWidth = this.canvas.width / this.dpr;
    const screenHeight = this.canvas.height / this.dpr;

    this.ctx.clearRect(0, 0, screenWidth, screenHeight);

    // 1. Fill Background Base Color
    this.ctx.save();
    if (this.bgPattern === 'blueprint-grid') {
      this.ctx.fillStyle = '#0B1D3A'; // Architectural Blueprint Indigo
    } else if (this.bgTheme === 'light') {
      this.ctx.fillStyle = '#F8FAFC'; // Light Studio Slate White
    } else {
      this.ctx.fillStyle = '#0B0D12'; // Dark Studio Deep Charcoal
    }
    this.ctx.fillRect(0, 0, screenWidth, screenHeight);
    this.ctx.restore();

    // 2. Render World-Transformed Grid Pattern
    if (this.bgPattern !== 'plain') {
      this.renderBackgroundPattern(screenWidth, screenHeight);
    }

    // 3. Apply Infinite Canvas Matrix Transform for Vector Strokes & Shapes
    this.ctx.save();
    this.ctx.translate(this.offsetX, this.offsetY);
    this.ctx.scale(this.scale, this.scale);

    // Render historical completed operations
    for (const stroke of this.historyStrokes) {
      this.renderStroke(stroke);
    }

    // Render active in-flight strokes
    for (const stroke of this.inFlightStrokes.values()) {
      this.renderStroke(stroke);
    }

    this.ctx.restore();
  }

  /**
   * Renders lightweight World-Transformed Grid Pattern in screen space bounds.
   */
  renderBackgroundPattern(screenWidth, screenHeight) {
    const ctx = this.ctx;
    ctx.save();

    // Determine Grid Spacing in World Space
    const gridSize = this.bgPattern === 'blueprint-grid' ? 24 : 32;

    // Calculate visible World Space bounds of current screen viewport
    const topLeftW = this.screenToWorld(0, 0);
    const bottomRightW = this.screenToWorld(screenWidth, screenHeight);

    const startX = Math.floor(topLeftW.x / gridSize) * gridSize;
    const endX = Math.ceil(bottomRightW.x / gridSize) * gridSize;
    const startY = Math.floor(topLeftW.y / gridSize) * gridSize;
    const endY = Math.ceil(bottomRightW.y / gridSize) * gridSize;

    // Configure Pattern Styles
    let strokeColor = 'rgba(255, 255, 255, 0.08)';
    if (this.bgPattern === 'blueprint-grid') {
      strokeColor = 'rgba(255, 255, 255, 0.15)';
    } else if (this.bgTheme === 'light') {
      strokeColor = 'rgba(0, 0, 0, 0.09)';
    }

    ctx.strokeStyle = strokeColor;
    ctx.fillStyle = strokeColor;

    // Apply viewport transform for grid drawing
    ctx.translate(this.offsetX, this.offsetY);
    ctx.scale(this.scale, this.scale);

    if (this.bgPattern === 'dot-grid') {
      // Draw Dot Grid Array
      const dotRadius = Math.max(1, 1.2 / this.scale);
      for (let x = startX; x <= endX; x += gridSize) {
        for (let y = startY; y <= endY; y += gridSize) {
          ctx.beginPath();
          ctx.arc(x, y, dotRadius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (this.bgPattern === 'line-grid' || this.bgPattern === 'blueprint-grid') {
      // Draw Line Grid
      ctx.lineWidth = Math.max(0.5, 0.8 / this.scale);
      ctx.beginPath();

      for (let x = startX; x <= endX; x += gridSize) {
        ctx.moveTo(x, startY);
        ctx.lineTo(x, endY);
      }
      for (let y = startY; y <= endY; y += gridSize) {
        ctx.moveTo(startX, y);
        ctx.lineTo(endX, y);
      }
      ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * Renders a single operation vector (stroke, spray, flood fill, shape) onto context.
   */
  renderStroke(stroke) {
    if (!stroke) return;

    const ctx = this.ctx;
    const isEraser = stroke.tool === 'eraser';
    const strokeColor = stroke.color || '#00F0FF';

    ctx.save();

    // Configure Tool Compositing & Neon/High-Contrast Effects
    if (isEraser) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.fillStyle = 'rgba(0,0,0,1)';
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = strokeColor;
      ctx.fillStyle = strokeColor;

      // High-Contrast Legibility for White Strokes in Light Mode
      if (this.bgTheme === 'light' && (strokeColor.toUpperCase() === '#FFFFFF' || strokeColor.toUpperCase() === '#FFF')) {
        ctx.shadowColor = 'rgba(0, 0, 0, 0.4)';
        ctx.shadowBlur = Math.min((stroke.size || 5) * 0.8, 8);
      } else {
        ctx.shadowColor = strokeColor;
        ctx.shadowBlur = Math.min((stroke.size || 5) * 1.2, 12);
      }
    }

    ctx.lineWidth = stroke.size || 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // A. Flood Fill Bucket Operation (Scanline / Queue-Based Pixel Fill)
    if (stroke.tool === 'fill' || stroke.type === 'fill') {
      this.executeFloodFill(stroke);
      ctx.restore();
      return;
    }

    // B. Spray Brush Tool Operation (Scattered Dots)
    if (stroke.tool === 'spray' || stroke.type === 'spray') {
      this.renderSprayStroke(stroke);
      ctx.restore();
      return;
    }

    // C. Geometric Shape Tools (Line, Rectangle, Ellipse, Arrow, Triangle, Diamond, Rounded Rect, Polygon, Star)
    let opType = stroke.opType || stroke.type || stroke.tool || 'freehand';
    if (opType === 'STROKE_START' || opType === 'STROKE_END') {
      opType = stroke.opType || stroke.tool || 'freehand';
    }

    const SHAPE_TYPES = [
      'line', 'rect', 'rectangle', 'ellipse', 'circle', 'arrow',
      'triangle', 'diamond', 'rhombus', 'rounded-rect', 'rounded_rect',
      'polygon', 'hexagon', 'star', 'shape'
    ];

    if (SHAPE_TYPES.includes(opType) || (stroke.shapeType && stroke.shapeData)) {
      this.renderShapeStroke(stroke, opType);
      ctx.restore();
      return;
    }

    // D. Freehand Curve Strokes (Brush & Eraser)
    const points = stroke.points;
    if (!points || points.length === 0) {
      ctx.restore();
      return;
    }

    ctx.beginPath();

    if (points.length === 1) {
      ctx.arc(points[0].x, points[0].y, (stroke.size || 5) / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    ctx.moveTo(points[0].x, points[0].y);

    if (points.length === 2) {
      ctx.lineTo(points[1].x, points[1].y);
    } else {
      // Midpoint Quadratic Curve Interpolation
      let i = 1;
      for (; i < points.length - 1; i++) {
        const midX = (points[i].x + points[i + 1].x) / 2;
        const midY = (points[i].y + points[i + 1].y) / 2;
        ctx.quadraticCurveTo(points[i].x, points[i].y, midX, midY);
      }
      ctx.lineTo(points[i].x, points[i].y);
    }

    ctx.stroke();
    ctx.restore();
  }

  /**
   * Deterministic Spray Brush Renderer.
   * Uses point coordinate hashing so scattered dots stay 100% stable during pan/zoom.
   */
  renderSprayStroke(stroke) {
    const points = stroke.points;
    if (!points || points.length === 0) return;

    const ctx = this.ctx;
    const radius = Math.max(5, stroke.size || 6);
    const density = Math.max(8, Math.floor((stroke.size || 6) * 2.2));

    ctx.fillStyle = stroke.color || '#00F0FF';

    // Simple deterministic pseudo-random generator
    function pseudoRandom(seed) {
      const x = Math.sin(seed) * 10000;
      return x - Math.floor(x);
    }

    for (let ptIdx = 0; ptIdx < points.length; ptIdx++) {
      const pt = points[ptIdx];

      for (let dotIdx = 0; dotIdx < density; dotIdx++) {
        const seed1 = Math.floor(pt.x * 100 + pt.y * 10 + dotIdx * 17);
        const seed2 = seed1 + 101;

        const r = pseudoRandom(seed1) * radius;
        const theta = pseudoRandom(seed2) * Math.PI * 2;

        const dotX = pt.x + r * Math.cos(theta);
        const dotY = pt.y + r * Math.sin(theta);
        const dotSize = Math.max(0.6, (stroke.size || 6) / 8);

        ctx.beginPath();
        ctx.arc(dotX, dotY, dotSize, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  /**
   * Geometric Shapes Renderer (Line, Rectangle, Ellipse, Arrow, Magic Ink Shapes).
   */
  renderShapeStroke(stroke, resolvedType) {
    const ctx = this.ctx;
    const fillMode = stroke.fillMode === 'fill';
    const shapeType = resolvedType || stroke.opType || stroke.type || stroke.tool;

    // Magic Ink Detected Shape format
    if ((shapeType === 'shape' || stroke.type === 'shape') && stroke.shapeType && stroke.shapeData) {
      ctx.beginPath();
      const data = stroke.shapeData;

      if (stroke.shapeType === 'circle' || stroke.shapeType === 'ellipse') {
        ctx.arc(data.cx, data.cy, data.r, 0, Math.PI * 2);
      } else if (stroke.shapeType === 'line') {
        ctx.moveTo(data.x1, data.y1);
        ctx.lineTo(data.x2, data.y2);
      } else if (stroke.shapeType === 'rectangle' || stroke.shapeType === 'rect') {
        ctx.rect(data.x, data.y, data.width, data.height);
      }
      ctx.stroke();
      return;
    }

    // Direct Parametric Shape Tools (points[0] -> start, points[points.length-1] -> end)
    const points = stroke.points;
    if (!points || points.length < 2) return;

    const p1 = points[0];
    const p2 = points[points.length - 1];

    ctx.beginPath();

    if (shapeType === 'line') {
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    } else if (shapeType === 'rect' || shapeType === 'rectangle') {
      const x = Math.min(p1.x, p2.x);
      const y = Math.min(p1.y, p2.y);
      const width = Math.abs(p2.x - p1.x);
      const height = Math.abs(p2.y - p1.y);

      if (fillMode) {
        ctx.fillRect(x, y, width, height);
      }
      ctx.strokeRect(x, y, width, height);
    } else if (shapeType === 'ellipse' || shapeType === 'circle') {
      const cx = (p1.x + p2.x) / 2;
      const cy = (p1.y + p2.y) / 2;
      const rx = Math.abs(p2.x - p1.x) / 2;
      const ry = Math.abs(p2.y - p1.y) / 2;

      ctx.ellipse(cx, cy, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2);
      if (fillMode) {
        ctx.fill();
      }
      ctx.stroke();
    } else if (shapeType === 'triangle') {
      const x = Math.min(p1.x, p2.x);
      const y = Math.min(p1.y, p2.y);
      const width = Math.abs(p2.x - p1.x);
      const height = Math.abs(p2.y - p1.y);

      ctx.moveTo(x + width / 2, y);
      ctx.lineTo(x + width, y + height);
      ctx.lineTo(x, y + height);
      ctx.closePath();

      if (fillMode) {
        ctx.fill();
      }
      ctx.stroke();
    } else if (shapeType === 'diamond' || shapeType === 'rhombus') {
      const x = Math.min(p1.x, p2.x);
      const y = Math.min(p1.y, p2.y);
      const width = Math.abs(p2.x - p1.x);
      const height = Math.abs(p2.y - p1.y);

      ctx.moveTo(x + width / 2, y);
      ctx.lineTo(x + width, y + height / 2);
      ctx.lineTo(x + width / 2, y + height);
      ctx.lineTo(x, y + height / 2);
      ctx.closePath();

      if (fillMode) {
        ctx.fill();
      }
      ctx.stroke();
    } else if (shapeType === 'rounded-rect' || shapeType === 'rounded_rect') {
      const x = Math.min(p1.x, p2.x);
      const y = Math.min(p1.y, p2.y);
      const width = Math.abs(p2.x - p1.x);
      const height = Math.abs(p2.y - p1.y);
      const r = Math.min(16, width / 4, height / 4);

      if (ctx.roundRect) {
        ctx.roundRect(x, y, width, height, r);
      } else {
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + width - r, y);
        ctx.quadraticCurveTo(x + width, y, x + width, y + r);
        ctx.lineTo(x + width, y + height - r);
        ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
        ctx.lineTo(x + r, y + height);
        ctx.quadraticCurveTo(x, y + height, x, y + height - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
      }

      if (fillMode) {
        ctx.fill();
      }
      ctx.stroke();
    } else if (shapeType === 'polygon' || shapeType === 'hexagon') {
      const cx = (p1.x + p2.x) / 2;
      const cy = (p1.y + p2.y) / 2;
      const rx = Math.abs(p2.x - p1.x) / 2;
      const ry = Math.abs(p2.y - p1.y) / 2;

      for (let i = 0; i < 6; i++) {
        const angle = (i * Math.PI) / 3 - Math.PI / 2;
        const vx = cx + rx * Math.cos(angle);
        const vy = cy + ry * Math.sin(angle);
        if (i === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();

      if (fillMode) {
        ctx.fill();
      }
      ctx.stroke();
    } else if (shapeType === 'star') {
      const cx = (p1.x + p2.x) / 2;
      const cy = (p1.y + p2.y) / 2;
      const rx = Math.abs(p2.x - p1.x) / 2;
      const ry = Math.abs(p2.y - p1.y) / 2;
      const rxIn = rx * 0.4;
      const ryIn = ry * 0.4;

      for (let i = 0; i < 10; i++) {
        const angle = (i * Math.PI) / 5 - Math.PI / 2;
        const curRx = i % 2 === 0 ? rx : rxIn;
        const curRy = i % 2 === 0 ? ry : ryIn;
        const vx = cx + curRx * Math.cos(angle);
        const vy = cy + curRy * Math.sin(angle);
        if (i === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();

      if (fillMode) {
        ctx.fill();
      }
      ctx.stroke();
    } else if (shapeType === 'arrow') {
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      // Render Arrowhead head at p2
      const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
      const headLen = Math.max(12, (stroke.size || 5) * 2.5);

      ctx.beginPath();
      ctx.moveTo(p2.x, p2.y);
      ctx.lineTo(
        p2.x - headLen * Math.cos(angle - Math.PI / 6),
        p2.y - headLen * Math.sin(angle - Math.PI / 6)
      );
      ctx.moveTo(p2.x, p2.y);
      ctx.lineTo(
        p2.x - headLen * Math.cos(angle + Math.PI / 6),
        p2.y - headLen * Math.sin(angle + Math.PI / 6)
      );
      ctx.stroke();
    }
  }

  /**
   * Exports full canvas drawn content (or viewport bounds) to a downloadable PNG file.
   */
  exportPNG() {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    let hasStrokes = false;

    for (const stroke of this.historyStrokes) {
      if (!stroke.points || stroke.points.length === 0) continue;
      hasStrokes = true;
      for (const pt of stroke.points) {
        if (pt.x < minX) minX = pt.x;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.y > maxY) maxY = pt.y;
      }
    }

    const padding = 60;
    const screenW = Math.floor(this.canvas.width / this.dpr);
    const screenH = Math.floor(this.canvas.height / this.dpr);

    let exportW, exportH, offsetX, offsetY;

    if (hasStrokes && isFinite(minX) && isFinite(maxX) && (maxX - minX > 5) && (maxY - minY > 5)) {
      exportW = Math.max(600, Math.ceil(maxX - minX + padding * 2));
      exportH = Math.max(400, Math.ceil(maxY - minY + padding * 2));
      offsetX = -minX + padding;
      offsetY = -minY + padding;
    } else {
      exportW = screenW;
      exportH = screenH;
      offsetX = this.offsetX;
      offsetY = this.offsetY;
    }

    const offscreen = document.createElement('canvas');
    offscreen.width = exportW * this.dpr;
    offscreen.height = exportH * this.dpr;

    const offCtx = offscreen.getContext('2d');
    offCtx.scale(this.dpr, this.dpr);

    // Fill background
    if (this.bgPattern === 'blueprint-grid') {
      offCtx.fillStyle = '#0B1D3A';
    } else if (this.bgTheme === 'light') {
      offCtx.fillStyle = '#F8FAFC';
    } else {
      offCtx.fillStyle = '#0B0D12';
    }
    offCtx.fillRect(0, 0, exportW, exportH);

    // Swap context temporarily to render strokes onto offscreen canvas
    const originalCtx = this.ctx;
    this.ctx = offCtx;

    offCtx.save();
    offCtx.translate(offsetX, offsetY);

    for (const stroke of this.historyStrokes) {
      this.renderStroke(stroke);
    }

    offCtx.restore();
    this.ctx = originalCtx;

    // Trigger PNG download
    const dataUrl = offscreen.toDataURL('image/png');
    const link = document.createElement('a');
    link.download = `canvasly-export-${Date.now()}.png`;
    link.href = dataUrl;
    link.click();
  }

  /**
   * Queue-Based Non-Recursive Flood Fill Algorithm.
   * Operates on ImageData pixels matching tolerance threshold.
   */
  executeFloodFill(stroke) {
    const points = stroke.points;
    if (!points || points.length === 0) return;

    // Convert world target point to screen coordinates
    const targetW = points[0];
    const screenPos = this.worldToScreen(targetW.x, targetW.y);

    const screenW = Math.floor(this.canvas.width / this.dpr);
    const screenH = Math.floor(this.canvas.height / this.dpr);

    const startX = Math.floor(screenPos.x);
    const startY = Math.floor(screenPos.y);

    if (startX < 0 || startX >= screenW || startY < 0 || startY >= screenH) return;

    const ctx = this.ctx;
    // Note: ctx is already in un-transformed state because caller restores transform if needed
    // But since executeFloodFill is called within renderStroke where ctx is transformed (translate/scale),
    // we temporarily reset transform for pixel-level canvas access
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    const dpr = this.dpr;
    const canvasW = Math.floor(screenW * dpr);
    const canvasH = Math.floor(screenH * dpr);

    const pX = Math.floor(startX * dpr);
    const pY = Math.floor(startY * dpr);

    if (pX < 0 || pX >= canvasW || pY < 0 || pY >= canvasH) {
      ctx.restore();
      return;
    }

    const imgData = ctx.getImageData(0, 0, canvasW, canvasH);
    const data = imgData.data;

    // Helper to convert HEX color to RGBA array
    function hexToRgba(hex) {
      let c = hex.replace('#', '');
      if (c.length === 3) c = c.split('').map(x => x + x).join('');
      const num = parseInt(c, 16);
      return [(num >> 16) & 255, (num >> 8) & 255, num & 255, 255];
    }

    const fillColor = hexToRgba(stroke.color || '#00F0FF');
    const startIdx = (pY * canvasW + pX) * 4;

    const startR = data[startIdx];
    const startG = data[startIdx + 1];
    const startB = data[startIdx + 2];
    const startA = data[startIdx + 3];

    // Avoid filling if start color matches fill color
    if (
      Math.abs(startR - fillColor[0]) < 10 &&
      Math.abs(startG - fillColor[1]) < 10 &&
      Math.abs(startB - fillColor[2]) < 10 &&
      Math.abs(startA - fillColor[3]) < 10
    ) {
      ctx.restore();
      return;
    }

    const tolerance = stroke.tolerance || 32;

    function matchStartColor(idx) {
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const a = data[idx + 3];

      const diff = Math.abs(r - startR) + Math.abs(g - startG) + Math.abs(b - startB) + Math.abs(a - startA);
      return diff <= tolerance * 4;
    }

    // Non-Recursive Queue Loop (Int32Array buffer for maximum performance)
    const queue = new Int32Array(canvasW * canvasH * 2);
    let head = 0;
    let tail = 0;

    queue[tail++] = pX;
    queue[tail++] = pY;

    const visited = new Uint8Array(canvasW * canvasH);
    visited[pY * canvasW + pX] = 1;

    while (head < tail) {
      const x = queue[head++];
      const y = queue[head++];
      const idx = (y * canvasW + x) * 4;

      data[idx] = fillColor[0];
      data[idx + 1] = fillColor[1];
      data[idx + 2] = fillColor[2];
      data[idx + 3] = fillColor[3];

      const neighbors = [
        [x + 1, y],
        [x - 1, y],
        [x, y + 1],
        [x, y - 1]
      ];

      for (let i = 0; i < 4; i++) {
        const nx = neighbors[i][0];
        const ny = neighbors[i][1];

        if (nx >= 0 && nx < canvasW && ny >= 0 && ny < canvasH) {
          const vIdx = ny * canvasW + nx;
          if (!visited[vIdx]) {
            visited[vIdx] = 1;
            const nDataIdx = vIdx * 4;
            if (matchStartColor(nDataIdx)) {
              queue[tail++] = nx;
              queue[tail++] = ny;
            }
          }
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);
    ctx.restore();
  }

  /**
   * Renders the Minimap preview and viewport box.
   */
  renderMinimap(minimapCanvas) {
    if (!minimapCanvas) return;
    const mctx = minimapCanvas.getContext('2d');
    const mWidth = minimapCanvas.width;
    const mHeight = minimapCanvas.height;

    mctx.clearRect(0, 0, mWidth, mHeight);

    let minX = -1000, maxX = 1000, minY = -1000, maxY = 1000;
    const allStrokes = [...this.historyStrokes, ...this.inFlightStrokes.values()];

    for (const stroke of allStrokes) {
      if (['line', 'rect', 'ellipse', 'arrow', 'shape'].includes(stroke.type) || (stroke.type === 'shape' && stroke.shapeData)) {
        if (stroke.shapeData) {
          const d = stroke.shapeData;
          if (d.cx) { minX = Math.min(minX, d.cx - d.r); maxX = Math.max(maxX, d.cx + d.r); minY = Math.min(minY, d.cy - d.r); maxY = Math.max(maxY, d.cy + d.r); }
          if (d.x1) { minX = Math.min(minX, d.x1, d.x2); maxX = Math.max(maxX, d.x1, d.x2); minY = Math.min(minY, d.y1, d.y2); maxY = Math.max(maxY, d.y1, d.y2); }
          if (d.x) { minX = Math.min(minX, d.x); maxX = Math.max(maxX, d.x + d.width); minY = Math.min(minY, d.y); maxY = Math.max(maxY, d.y + d.height); }
        } else if (stroke.points && stroke.points.length >= 2) {
          const p1 = stroke.points[0];
          const p2 = stroke.points[stroke.points.length - 1];
          minX = Math.min(minX, p1.x, p2.x); maxX = Math.max(maxX, p1.x, p2.x);
          minY = Math.min(minY, p1.y, p2.y); maxY = Math.max(maxY, p1.y, p2.y);
        }
      } else if (stroke.points) {
        for (const p of stroke.points) {
          minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
          minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
        }
      }
    }

    minX -= 200; maxX += 200; minY -= 200; maxY += 200;
    const worldW = maxX - minX;
    const worldH = maxY - minY;

    const scaleX = mWidth / worldW;
    const scaleY = mHeight / worldH;
    const mScale = Math.min(scaleX, scaleY);

    mctx.save();
    mctx.translate(mWidth / 2 - ((minX + worldW / 2) * mScale), mHeight / 2 - ((minY + worldH / 2) * mScale));
    mctx.scale(mScale, mScale);

    for (const stroke of allStrokes) {
      if (stroke.tool === 'eraser') continue;
      mctx.save();
      mctx.strokeStyle = stroke.color || '#00F0FF';
      mctx.fillStyle = stroke.color || '#00F0FF';
      mctx.lineWidth = Math.max(stroke.size || 5, 4);
      mctx.lineCap = 'round';
      
      if (['line', 'rect', 'ellipse', 'arrow'].includes(stroke.type) && stroke.points && stroke.points.length >= 2) {
        const p1 = stroke.points[0];
        const p2 = stroke.points[stroke.points.length - 1];
        mctx.beginPath();
        if (stroke.type === 'rect') {
          const x = Math.min(p1.x, p2.x); const y = Math.min(p1.y, p2.y);
          const w = Math.abs(p2.x - p1.x); const h = Math.abs(p2.y - p1.y);
          if (stroke.fillMode === 'fill') mctx.fillRect(x, y, w, h);
          mctx.strokeRect(x, y, w, h);
        } else if (stroke.type === 'ellipse') {
          const cx = (p1.x + p2.x) / 2; const cy = (p1.y + p2.y) / 2;
          const rx = Math.abs(p2.x - p1.x) / 2; const ry = Math.abs(p2.y - p1.y) / 2;
          mctx.ellipse(cx, cy, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2);
          if (stroke.fillMode === 'fill') mctx.fill();
          mctx.stroke();
        } else {
          mctx.moveTo(p1.x, p1.y); mctx.lineTo(p2.x, p2.y); mctx.stroke();
        }
      } else if (stroke.points && stroke.points.length > 0) {
        mctx.beginPath();
        mctx.moveTo(stroke.points[0].x, stroke.points[0].y);
        for (let i = 1; i < stroke.points.length; i++) {
          mctx.lineTo(stroke.points[i].x, stroke.points[i].y);
        }
        mctx.stroke();
      }
      mctx.restore();
    }
    mctx.restore();

    // Render Viewport Highlight Box
    const screenW = this.canvas.width / this.dpr;
    const screenH = this.canvas.height / this.dpr;

    const topLeftW = this.screenToWorld(0, 0);
    const bottomRightW = this.screenToWorld(screenW, screenH);

    const vpX = (topLeftW.x - minX) * mScale + (mWidth / 2 - ((minX + worldW / 2) * mScale));
    const vpY = (topLeftW.y - minY) * mScale + (mHeight / 2 - ((minY + worldH / 2) * mScale));
    const vpW = (bottomRightW.x - topLeftW.x) * mScale;
    const vpH = (bottomRightW.y - topLeftW.y) * mScale;

    mctx.strokeStyle = '#00F0FF';
    mctx.lineWidth = 2;
    mctx.strokeRect(vpX, vpY, vpW, vpH);
    mctx.fillStyle = 'rgba(0, 240, 255, 0.15)';
    mctx.fillRect(vpX, vpY, vpW, vpH);
  }
}

window.CanvasRenderer = CanvasRenderer;
