/**
 * main.js - Main Application Controller & Collaboration Coordinator
 * 
 * ARCHITECTURAL DESIGN REASONING:
 * -----------------------------------------------------------------------------
 * 1. UI Presentation Layer Separation:
 *    Top Horizontal Toolbar hosts primary drawing tools, palette swatches, stroke width,
 *    canvas settings, and undo/redo actions. A slim Left Shapes Rail houses shape tools
 *    (Line, Rectangle, Ellipse, Arrow, Shape Fill Mode, Magic Ink) with custom hover tooltips.
 * 
 * 2. Unified Network Pipeline for All Tools:
 *    Selecting a tool is LOCAL client state. Freehand, spray, flood fill, and shape operations
 *    share the identical network pipeline (STROKE_START / STROKE_POINTS / STROKE_END).
 */

document.addEventListener('DOMContentLoaded', () => {
  // DOM Element References
  const appContainerEl = document.getElementById('app-container');
  const canvasEl = document.getElementById('drawing-canvas');
  const viewportEl = document.getElementById('canvas-viewport');
  const customCursorEl = document.getElementById('custom-cursor');
  const cursorsContainerEl = document.getElementById('cursors-container');
  const presenceContainerEl = document.getElementById('presence-container');
  const statusBadgeEl = document.getElementById('connection-status');
  const statusTextEl = document.getElementById('status-text');

  // Top Toolbar Drawing Tools
  const toolBrushBtn = document.getElementById('tool-brush');
  const toolEraserBtn = document.getElementById('tool-eraser');
  const toolSprayBtn = document.getElementById('tool-spray');
  const toolFillBtn = document.getElementById('tool-fill');
  const toolPanBtn = document.getElementById('tool-pan');

  // Left Rail Shape Tools
  const toolLineBtn = document.getElementById('tool-line');
  const toolRectBtn = document.getElementById('tool-rect');
  const toolEllipseBtn = document.getElementById('tool-ellipse');
  const toolTriangleBtn = document.getElementById('tool-triangle');
  const toolDiamondBtn = document.getElementById('tool-diamond');
  const toolRoundedRectBtn = document.getElementById('tool-rounded-rect');
  const toolPolygonBtn = document.getElementById('tool-polygon');
  const toolStarBtn = document.getElementById('tool-star');
  const toolArrowBtn = document.getElementById('tool-arrow');
  const btnShapeStyleToggle = document.getElementById('btn-shape-style-toggle');
  const btnMagicInk = document.getElementById('btn-magic-ink');
  const iconShapeOutlineSvg = document.getElementById('icon-shape-outline-svg');
  const btnDownload = document.getElementById('btn-download');

  // Preference & Customization Controls
  const btnThemeToggle = document.getElementById('btn-theme-toggle');
  const iconThemeDark = document.getElementById('icon-theme-dark');
  const iconThemeLight = document.getElementById('icon-theme-light');
  const bgPatternSelect = document.getElementById('bg-pattern-select');

  const paletteSwatches = document.getElementById('palette-swatches');
  const customColorPicker = document.getElementById('custom-color-picker');
  const strokeSizeInput = document.getElementById('stroke-size');
  const sizeDisplayVal = document.getElementById('size-display-val');
  const liveSizePreview = document.getElementById('live-size-preview');
  
  const btnUndo = document.getElementById('btn-undo');
  const btnRedo = document.getElementById('btn-redo');
  const btnClear = document.getElementById('btn-clear');
  const btnResetView = document.getElementById('btn-reset-view');
  const zoomLevelVal = document.getElementById('zoom-level-val');
  const selfColorDot = document.getElementById('self-color-dot');
  const selfUserName = document.getElementById('self-user-name');

  // Minimap Elements
  const minimapCanvas = document.getElementById('minimap-canvas');

  // Timelapse Elements
  const btnOpenReplay = document.getElementById('btn-open-replay');
  const timelapseBar = document.getElementById('timelapse-bar');
  const btnReplayPlay = document.getElementById('btn-replay-play');
  const iconPlay = document.getElementById('icon-play');
  const iconPause = document.getElementById('icon-pause');
  const replayScrubber = document.getElementById('replay-scrubber');
  const replaySpeedSelect = document.getElementById('replay-speed');
  const btnExportWebm = document.getElementById('btn-export-webm');
  const btnCloseReplay = document.getElementById('btn-close-replay');

  // Instantiate Canvas Renderer & WS Manager
  const renderer = new CanvasRenderer(canvasEl);
  const ws = window.wsManager;

  // Local Client State
  let currentTool = 'brush'; // 'brush' | 'eraser' | 'spray' | 'fill' | 'line' | 'rect' | 'ellipse' | 'arrow' | 'triangle' | 'diamond' | 'rounded-rect' | 'polygon' | 'star' | 'pan'
  let shapeFillMode = 'outline'; // 'outline' | 'fill'
  let isMagicInkEnabled = true;
  let currentColor = '#00F0FF';
  let currentSize = 6; // Range: 1px - 100px
  let currentUser = null; // Assigned by server upon INIT

  const SHAPE_TOOLS = ['line', 'rect', 'ellipse', 'arrow', 'triangle', 'diamond', 'rounded-rect', 'polygon', 'star'];

  // Viewport Pan/Zoom Matrix State
  let offsetX = 0;
  let offsetY = 0;
  let scale = 1.0;
  let isPanning = false;
  let panStartX = 0;
  let panStartY = 0;
  let isSpacePressed = false;

  // Drawing Interaction State
  let isDrawing = false;
  let currentStrokeId = null;
  let pointBuffer = [];
  let batchInterval = null;
  let shapeStartPoint = null;

  // Remote User Cursors Map
  const remoteCursors = new Map();

  // Timelapse State
  let isReplaying = false;
  let isReplayPlaying = false;
  let replayIndex = 0;
  let replayTimer = null;
  let replaySpeed = 1;
  let mediaRecorder = null;
  let recordedChunks = [];

  // All Tool Buttons List for Active State Toggling
  const allToolBtns = [
    toolBrushBtn, toolEraserBtn, toolSprayBtn, toolFillBtn, toolPanBtn,
    toolLineBtn, toolRectBtn, toolEllipseBtn, toolTriangleBtn, toolDiamondBtn,
    toolRoundedRectBtn, toolPolygonBtn, toolStarBtn, toolArrowBtn
  ];

  function setActiveTool(toolName, targetBtn) {
    currentTool = toolName;
    allToolBtns.forEach(btn => btn && btn.classList.remove('active'));
    if (targetBtn) targetBtn.classList.add('active');
  }

  // ==========================================================================
  // 1. Local Visual Preferences (Theme & Background Grid)
  // ==========================================================================

  let currentTheme = localStorage.getItem('canvasly_theme') || 'dark';
  applyTheme(currentTheme);

  btnThemeToggle.addEventListener('click', () => {
    currentTheme = currentTheme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('canvasly_theme', currentTheme);
    applyTheme(currentTheme);
  });

  function applyTheme(theme) {
    if (theme === 'light') {
      appContainerEl.classList.remove('theme-dark');
      appContainerEl.classList.add('theme-light');
      iconThemeDark.classList.add('hidden');
      iconThemeLight.classList.remove('hidden');
    } else {
      appContainerEl.classList.remove('theme-light');
      appContainerEl.classList.add('theme-dark');
      iconThemeLight.classList.add('hidden');
      iconThemeDark.classList.remove('hidden');
    }
    renderer.setBgTheme(theme);
  }

  let currentPattern = localStorage.getItem('canvasly_pattern') || 'dot-grid';
  bgPatternSelect.value = currentPattern;
  renderer.setBgPattern(currentPattern);

  bgPatternSelect.addEventListener('change', (e) => {
    currentPattern = e.target.value;
    localStorage.setItem('canvasly_pattern', currentPattern);
    renderer.setBgPattern(currentPattern);
  });

  // ==========================================================================
  // 2. WebSocket Integration & Protocol Handlers
  // ==========================================================================

  ws.onStatusChange((status) => {
    statusBadgeEl.className = `status-badge ${status}`;
    if (status === 'connected') {
      statusTextEl.textContent = 'Connected';
    } else if (status === 'reconnecting') {
      statusTextEl.textContent = 'Reconnecting...';
    } else {
      statusTextEl.textContent = 'Disconnected';
    }
  });

  ws.on('INIT', (msg) => {
    currentUser = msg.user;
    
    selfColorDot.style.backgroundColor = currentUser.color;
    selfUserName.textContent = `${currentUser.name} (You)`;
    document.documentElement.style.setProperty('--user-accent', currentUser.color);
    
    updatePresence(msg.presence);

    if (msg.snapshot) {
      renderer.setHistory(msg.snapshot.history || []);
      if (Array.isArray(msg.snapshot.inFlight)) {
        msg.snapshot.inFlight.forEach(s => renderer.updateInFlightStroke(s));
      }
    }
    updateMinimap();
  });

  ws.on('USER_JOINED', (msg) => {
    updatePresence(msg.presence);
  });

  ws.on('USER_LEFT', (msg) => {
    updatePresence(msg.presence);
    removeRemoteCursor(msg.userId);
  });

  ws.on('CURSOR_MOVE', (msg) => {
    updateRemoteCursorTarget(msg.userId, msg.x, msg.y);
  });

  ws.on('STROKE_START', (msg) => {
    const strokeType = msg.opType || msg.strokeType || msg.tool || 'freehand';
    renderer.updateInFlightStroke({
      id: msg.strokeId,
      userId: msg.userId,
      tool: msg.tool || strokeType,
      color: msg.color,
      size: msg.size,
      points: msg.startPoint ? [msg.startPoint] : [],
      type: strokeType,
      fillMode: msg.fillMode || 'outline',
      tolerance: msg.tolerance || 32
    });
    updateMinimap();
  });

  ws.on('STROKE_POINTS', (msg) => {
    const stroke = renderer.inFlightStrokes.get(msg.strokeId);
    if (stroke && Array.isArray(msg.points)) {
      stroke.points.push(...msg.points);
      renderer.redraw();
      updateMinimap();
    }
  });

  ws.on('STROKE_END', (msg) => {
    const stroke = renderer.inFlightStrokes.get(msg.strokeId);
    const strokeType = msg.opType || msg.strokeType || msg.tool || (stroke ? stroke.type : 'freehand');

    if (stroke) {
      if (Array.isArray(msg.points) && msg.points.length > 0) {
        stroke.points.push(...msg.points);
      }
      if (msg.shapeInfo) {
        stroke.type = msg.shapeInfo.type || stroke.type;
        stroke.shapeType = msg.shapeInfo.shapeType;
        stroke.shapeData = msg.shapeInfo.shapeData;
      }
      if (strokeType && strokeType !== 'STROKE_END') stroke.type = strokeType;
      if (msg.fillMode) stroke.fillMode = msg.fillMode;

      renderer.historyStrokes.push(stroke);
      renderer.removeInFlightStroke(msg.strokeId);
      renderer.redraw();
      updateMinimap();
    } else if (strokeType === 'fill' || msg.tool === 'fill') {
      const fillStroke = {
        id: msg.strokeId,
        userId: msg.userId,
        tool: 'fill',
        type: 'fill',
        color: msg.color,
        size: msg.size,
        points: msg.points || [],
        tolerance: msg.tolerance || 32
      };
      renderer.historyStrokes.push(fillStroke);
      renderer.redraw();
      updateMinimap();
    }
  });

  ws.on('SYNC_STATE', (msg) => {
    renderer.setHistory(msg.strokes || []);
    updateMinimap();
    
    if (msg.triggeredBy && currentUser && msg.triggeredBy !== currentUser.id) {
      if (msg.action === 'undo') {
        triggerPulseAnimation(btnUndo);
      } else if (msg.action === 'redo') {
        triggerPulseAnimation(btnRedo);
      }
    }
  });

  ws.connect();

  // ==========================================================================
  // 3. Viewport Matrix Transformation (Pan/Zoom)
  // ==========================================================================

  function getScreenCoords(e) {
    const rect = canvasEl.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    };
  }

  function getWorldCoords(e) {
    const screen = getScreenCoords(e);
    return renderer.screenToWorld(screen.x, screen.y);
  }

  function updateViewportTransform() {
    renderer.setViewportTransform(offsetX, offsetY, scale);
    zoomLevelVal.textContent = `${Math.round(scale * 100)}%`;
    updateMinimap();
  }

  btnResetView.addEventListener('click', () => {
    offsetX = 0;
    offsetY = 0;
    scale = 1.0;
    updateViewportTransform();
  });

  canvasEl.addEventListener('wheel', (e) => {
    e.preventDefault();
    const screen = getScreenCoords(e);
    const zoomFactor = e.deltaY < 0 ? 1.1 : 0.9;
    const newScale = Math.max(0.1, Math.min(10.0, scale * zoomFactor));

    offsetX = screen.x - (screen.x - offsetX) * (newScale / scale);
    offsetY = screen.y - (screen.y - offsetY) * (newScale / scale);
    scale = newScale;

    updateViewportTransform();
  }, { passive: false });

  viewportEl.addEventListener('pointerdown', (e) => {
    if (currentTool === 'pan' || e.button === 1 || isSpacePressed) {
      isPanning = true;
      panStartX = e.clientX - offsetX;
      panStartY = e.clientY - offsetY;
      viewportEl.classList.add('panning');
      return;
    }

    if (e.button === 0 && !isReplaying) {
      startDrawing(e);
    }
  });

  window.addEventListener('pointermove', (e) => {
    if (isPanning) {
      offsetX = e.clientX - panStartX;
      offsetY = e.clientY - panStartY;
      updateViewportTransform();
      return;
    }

    drawMove(e);
  });

  window.addEventListener('pointerup', (e) => {
    if (isPanning) {
      isPanning = false;
      viewportEl.classList.remove('panning');
      return;
    }

    stopDrawing(e);
  });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !isSpacePressed && e.target.tagName !== 'INPUT') {
      isSpacePressed = true;
      viewportEl.classList.add('panning');
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') {
      isSpacePressed = false;
      if (currentTool !== 'pan') viewportEl.classList.remove('panning');
    }
  });

  // ==========================================================================
  // 4. Drawing Interaction Pipeline (Freehand, Spray, Flood Fill, Shapes)
  // ==========================================================================

  function startDrawing(e) {
    if (isReplaying) return;
    isDrawing = true;

    const ptWorld = getWorldCoords(e);
    currentStrokeId = `stroke_${currentUser ? currentUser.id : 'anon'}_${Date.now()}_${Math.floor(Math.random()*1000)}`;

    // A. Flood Fill Bucket Tool
    if (currentTool === 'fill') {
      const fillStroke = {
        id: currentStrokeId,
        userId: currentUser ? currentUser.id : 'anon',
        tool: 'fill',
        type: 'fill',
        color: currentColor,
        size: currentSize,
        points: [ptWorld],
        tolerance: 32
      };

      renderer.historyStrokes.push(fillStroke);
      renderer.redraw();
      updateMinimap();

      ws.send({
        type: 'STROKE_START',
        strokeId: currentStrokeId,
        tool: 'fill',
        opType: 'fill',
        color: currentColor,
        size: currentSize,
        startPoint: ptWorld,
        tolerance: 32
      });

      ws.send({
        type: 'STROKE_END',
        strokeId: currentStrokeId,
        tool: 'fill',
        opType: 'fill',
        color: currentColor,
        points: [ptWorld],
        tolerance: 32
      });

      isDrawing = false;
      currentStrokeId = null;
      return;
    }

    // B. Geometric Shapes Tools
    if (SHAPE_TOOLS.includes(currentTool)) {
      shapeStartPoint = ptWorld;
      const strokeObj = {
        id: currentStrokeId,
        userId: currentUser ? currentUser.id : 'anon',
        tool: currentTool,
        type: currentTool,
        color: currentColor,
        size: currentSize,
        points: [ptWorld, ptWorld],
        fillMode: shapeFillMode
      };

      renderer.updateInFlightStroke(strokeObj);

      ws.send({
        type: 'STROKE_START',
        strokeId: currentStrokeId,
        tool: currentTool,
        opType: currentTool,
        color: currentColor,
        size: currentSize,
        startPoint: ptWorld,
        fillMode: shapeFillMode
      });
      return;
    }

    // C. Freehand Curve & Spray Brush Tools
    const strokeObj = {
      id: currentStrokeId,
      userId: currentUser ? currentUser.id : 'anon',
      tool: currentTool,
      color: currentTool === 'eraser' ? '#000000' : currentColor,
      size: currentSize,
      points: [ptWorld],
      type: currentTool === 'spray' ? 'spray' : 'freehand'
    };

    renderer.updateInFlightStroke(strokeObj);

    ws.send({
      type: 'STROKE_START',
      strokeId: currentStrokeId,
      tool: currentTool,
      opType: strokeObj.type,
      color: strokeObj.color,
      size: currentSize,
      startPoint: ptWorld
    });

    pointBuffer = [];
    if (batchInterval) clearInterval(batchInterval);
    batchInterval = setInterval(flushPointBuffer, 25);
  }

  function drawMove(e) {
    const ptWorld = getWorldCoords(e);
    updateCustomCursor(e.clientX, e.clientY);

    ws.send({
      type: 'CURSOR_MOVE',
      x: ptWorld.x,
      y: ptWorld.y
    });

    if (!isDrawing || !currentStrokeId) return;

    if (SHAPE_TOOLS.includes(currentTool) && shapeStartPoint) {
      const stroke = renderer.inFlightStrokes.get(currentStrokeId);
      if (stroke) {
        stroke.points = [shapeStartPoint, ptWorld];
        renderer.redraw();
        updateMinimap();
      }
      return;
    }

    const stroke = renderer.inFlightStrokes.get(currentStrokeId);
    if (stroke) {
      stroke.points.push(ptWorld);
      renderer.redraw();
      updateMinimap();
    }

    pointBuffer.push(ptWorld);
  }

  function stopDrawing(e) {
    if (!isDrawing) return;
    isDrawing = false;

    const ptWorld = getWorldCoords(e);

    if (SHAPE_TOOLS.includes(currentTool)) {
      const stroke = renderer.inFlightStrokes.get(currentStrokeId);
      if (stroke && shapeStartPoint) {
        stroke.points = [shapeStartPoint, ptWorld];
        renderer.historyStrokes.push(stroke);
        renderer.removeInFlightStroke(currentStrokeId);
        renderer.redraw();
        updateMinimap();

        ws.send({
          type: 'STROKE_END',
          strokeId: currentStrokeId,
          tool: currentTool,
          opType: currentTool,
          points: stroke.points,
          fillMode: shapeFillMode
        });
      }
      currentStrokeId = null;
      shapeStartPoint = null;
      return;
    }

    flushPointBuffer();
    if (batchInterval) {
      clearInterval(batchInterval);
      batchInterval = null;
    }

    const stroke = renderer.inFlightStrokes.get(currentStrokeId);
    let shapeInfo = null;

    if (stroke) {
      if (isMagicInkEnabled && currentTool === 'brush' && typeof ShapeDetector !== 'undefined') {
        const detectedShape = ShapeDetector.detect(stroke.points);
        if (detectedShape) {
          shapeInfo = detectedShape;
          stroke.type = detectedShape.type;
          stroke.shapeType = detectedShape.shapeType;
          stroke.shapeData = detectedShape.shapeData;
        }
      }

      renderer.historyStrokes.push(stroke);
      renderer.removeInFlightStroke(currentStrokeId);
      renderer.redraw();
      updateMinimap();
    }

    ws.send({
      type: 'STROKE_END',
      strokeId: currentStrokeId,
      points: [],
      shapeInfo
    });

    currentStrokeId = null;
  }

  function flushPointBuffer() {
    if (pointBuffer.length === 0 || !currentStrokeId) return;

    const pointsToSend = [...pointBuffer];
    pointBuffer = [];

    ws.send({
      type: 'STROKE_POINTS',
      strokeId: currentStrokeId,
      points: pointsToSend
    });
  }

  // Custom Cursor Follower & Tool Preview
  viewportEl.addEventListener('pointerenter', () => {
    customCursorEl.style.display = 'block';
  });
  viewportEl.addEventListener('pointerleave', () => {
    customCursorEl.style.display = 'none';
  });

  function updateCustomCursor(clientX, clientY) {
    const rect = viewportEl.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    customCursorEl.style.left = `${x}px`;
    customCursorEl.style.top = `${y}px`;
    
    const displaySize = Math.max(4, currentSize * scale);
    customCursorEl.style.width = `${displaySize}px`;
    customCursorEl.style.height = `${displaySize}px`;
    
    if (currentTool === 'eraser') {
      customCursorEl.style.borderColor = currentTheme === 'light' ? '#000000' : '#FFFFFF';
      customCursorEl.style.backgroundColor = 'rgba(128, 128, 128, 0.2)';
    } else {
      customCursorEl.style.borderColor = currentColor;
      customCursorEl.style.backgroundColor = 'transparent';
    }
  }

  // ==========================================================================
  // 5. Remote Cursor Smooth Gliding (lerp)
  // ==========================================================================

  function updateRemoteCursorTarget(userId, worldX, worldY) {
    let cursor = remoteCursors.get(userId);
    if (!cursor) {
      const userMeta = presenceListCache.find(p => p.id === userId) || {
        name: 'Peer',
        color: '#00F0FF'
      };

      const el = document.createElement('div');
      el.className = 'remote-cursor';
      el.innerHTML = `
        <svg class="remote-cursor-pointer" viewBox="0 0 24 24" fill="${userMeta.color}" stroke="#000" stroke-width="1.5">
          <path d="M5.5 3.21l12.58 12.58a1 1 0 0 1-.71 1.71h-5.17l3.86 8.52a1 1 0 0 1-.54 1.31l-2.06.94a1 1 0 0 1-1.31-.54l-3.86-8.52H3.5a1 1 0 0 1-1-1V4.21a1 1 0 0 1 1.64-.78z"/>
        </svg>
        <span class="remote-cursor-label" style="background-color: ${userMeta.color};">${userMeta.name}</span>
      `;
      cursorsContainerEl.appendChild(el);

      cursor = {
        worldX, worldY,
        targetWorldX: worldX,
        targetWorldY: worldY,
        element: el,
        color: userMeta.color,
        name: userMeta.name
      };
      remoteCursors.set(userId, cursor);
    } else {
      cursor.targetWorldX = worldX;
      cursor.targetWorldY = worldY;
    }
  }

  function removeRemoteCursor(userId) {
    const cursor = remoteCursors.get(userId);
    if (cursor && cursor.element && cursor.element.parentNode) {
      cursor.element.parentNode.removeChild(cursor.element);
      remoteCursors.delete(userId);
    }
  }

  function animateRemoteCursors() {
    for (const cursor of remoteCursors.values()) {
      cursor.worldX += (cursor.targetWorldX - cursor.worldX) * 0.25;
      cursor.worldY += (cursor.targetWorldY - cursor.worldY) * 0.25;

      const screenPos = renderer.worldToScreen(cursor.worldX, cursor.worldY);
      cursor.element.style.transform = `translate3d(${screenPos.x}px, ${screenPos.y}px, 0)`;
    }
    requestAnimationFrame(animateRemoteCursors);
  }
  requestAnimationFrame(animateRemoteCursors);

  function updateMinimap() {
    renderer.renderMinimap(minimapCanvas);
  }

  // ==========================================================================
  // 6. Timelapse Replay & WebM Video Export
  // ==========================================================================

  btnOpenReplay.addEventListener('click', () => {
    startReplayMode();
  });

  btnCloseReplay.addEventListener('click', () => {
    stopReplayMode();
  });

  btnReplayPlay.addEventListener('click', () => {
    if (isReplayPlaying) {
      pauseReplay();
    } else {
      playReplay();
    }
  });

  replaySpeedSelect.addEventListener('change', (e) => {
    replaySpeed = parseInt(e.target.value, 10);
  });

  replayScrubber.addEventListener('input', (e) => {
    const pct = parseFloat(e.target.value);
    const targetIdx = Math.floor((pct / 100) * renderer.historyStrokes.length);
    replayIndex = targetIdx;
    renderReplayFrame();
  });

  function startReplayMode() {
    isReplaying = true;
    timelapseBar.classList.remove('hidden');
    replayIndex = 0;
    playReplay();
  }

  function stopReplayMode() {
    isReplaying = false;
    pauseReplay();
    timelapseBar.classList.add('hidden');
    renderer.redraw();
  }

  function playReplay() {
    isReplayPlaying = true;
    iconPlay.classList.add('hidden');
    iconPause.classList.remove('hidden');

    if (replayIndex >= renderer.historyStrokes.length) {
      replayIndex = 0;
    }

    if (replayTimer) clearInterval(replayTimer);
    const intervalMs = Math.max(50, 400 / replaySpeed);

    replayTimer = setInterval(() => {
      if (replayIndex < renderer.historyStrokes.length) {
        replayIndex += 1;
        renderReplayFrame();
      } else {
        pauseReplay();
      }
    }, intervalMs);
  }

  function pauseReplay() {
    isReplayPlaying = false;
    iconPlay.classList.remove('hidden');
    iconPause.classList.add('hidden');
    if (replayTimer) {
      clearInterval(replayTimer);
      replayTimer = null;
    }
  }

  function renderReplayFrame() {
    const total = renderer.historyStrokes.length;
    const subset = renderer.historyStrokes.slice(0, replayIndex);
    
    const origHistory = renderer.historyStrokes;
    renderer.historyStrokes = subset;
    renderer.redraw();
    renderer.historyStrokes = origHistory;

    if (total > 0) {
      replayScrubber.value = (replayIndex / total) * 100;
    }
  }

  btnExportWebm.addEventListener('click', async () => {
    if (renderer.historyStrokes.length === 0) {
      alert('Draw some strokes before exporting a timelapse video!');
      return;
    }

    btnExportWebm.disabled = true;
    btnExportWebm.querySelector('span').textContent = 'Recording...';

    const stream = canvasEl.captureStream(30);
    recordedChunks = [];

    try {
      mediaRecorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
    } catch (e) {
      mediaRecorder = new MediaRecorder(stream);
    }

    mediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) recordedChunks.push(e.data);
    };

    mediaRecorder.onstop = () => {
      const blob = new Blob(recordedChunks, { type: 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Canvasly-Timelapse-${Date.now()}.webm`;
      a.click();
      URL.revokeObjectURL(url);

      btnExportWebm.disabled = false;
      btnExportWebm.querySelector('span').textContent = 'Export Video';
    };

    mediaRecorder.start();

    replayIndex = 0;
    const recInterval = setInterval(() => {
      if (replayIndex <= renderer.historyStrokes.length) {
        renderReplayFrame();
        replayIndex += 1;
      } else {
        clearInterval(recInterval);
        mediaRecorder.stop();
        renderer.redraw();
      }
    }, 80);
  });

  // ==========================================================================
  // 7. Presence & Tool Click Handlers
  // ==========================================================================

  let presenceListCache = [];

  function updatePresence(presenceList) {
    if (!Array.isArray(presenceList)) return;
    presenceListCache = presenceList;

    presenceContainerEl.innerHTML = '';
    const MAX_VISIBLE = 3;

    if (presenceList.length <= MAX_VISIBLE) {
      presenceList.forEach(user => {
        const isSelf = currentUser && user.id === currentUser.id;
        const chip = document.createElement('div');
        chip.className = 'presence-chip';
        chip.innerHTML = `
          <span class="chip-color-dot" style="background-color: ${user.color}"></span>
          <span>${user.name}${isSelf ? ' (You)' : ''}</span>
        `;
        presenceContainerEl.appendChild(chip);
      });
    } else {
      const visibleUsers = presenceList.slice(0, MAX_VISIBLE - 1);
      const overflowUsers = presenceList.slice(MAX_VISIBLE - 1);

      visibleUsers.forEach(user => {
        const isSelf = currentUser && user.id === currentUser.id;
        const chip = document.createElement('div');
        chip.className = 'presence-chip';
        chip.innerHTML = `
          <span class="chip-color-dot" style="background-color: ${user.color}"></span>
          <span>${user.name}${isSelf ? ' (You)' : ''}</span>
        `;
        presenceContainerEl.appendChild(chip);
      });

      const wrapper = document.createElement('div');
      wrapper.className = 'presence-popover-wrapper';

      const overflowChip = document.createElement('div');
      overflowChip.className = 'presence-chip overflow-chip';
      overflowChip.textContent = `+${overflowUsers.length} more`;

      const popover = document.createElement('div');
      popover.className = 'presence-popover hidden';

      overflowUsers.forEach(user => {
        const isSelf = currentUser && user.id === currentUser.id;
        const item = document.createElement('div');
        item.className = 'presence-chip popover-item';
        item.innerHTML = `
          <span class="chip-color-dot" style="background-color: ${user.color}"></span>
          <span>${user.name}${isSelf ? ' (You)' : ''}</span>
        `;
        popover.appendChild(item);
      });

      wrapper.appendChild(overflowChip);
      wrapper.appendChild(popover);
      presenceContainerEl.appendChild(wrapper);

      overflowChip.addEventListener('click', (e) => {
        e.stopPropagation();
        popover.classList.toggle('hidden');
      });

      wrapper.addEventListener('mouseenter', () => {
        popover.classList.remove('hidden');
      });

      wrapper.addEventListener('mouseleave', () => {
        popover.classList.add('hidden');
      });
    }
  }

  document.addEventListener('click', () => {
    document.querySelectorAll('.presence-popover').forEach(p => p.classList.add('hidden'));
  });

  // Top Toolbar Primary Tools
  toolBrushBtn.addEventListener('click', () => setActiveTool('brush', toolBrushBtn));
  toolEraserBtn.addEventListener('click', () => setActiveTool('eraser', toolEraserBtn));
  toolSprayBtn.addEventListener('click', () => setActiveTool('spray', toolSprayBtn));
  toolFillBtn.addEventListener('click', () => setActiveTool('fill', toolFillBtn));
  toolPanBtn.addEventListener('click', () => setActiveTool('pan', toolPanBtn));

  // Left Shapes Rail Tools
  toolLineBtn && toolLineBtn.addEventListener('click', () => setActiveTool('line', toolLineBtn));
  toolRectBtn && toolRectBtn.addEventListener('click', () => setActiveTool('rect', toolRectBtn));
  toolEllipseBtn && toolEllipseBtn.addEventListener('click', () => setActiveTool('ellipse', toolEllipseBtn));
  toolTriangleBtn && toolTriangleBtn.addEventListener('click', () => setActiveTool('triangle', toolTriangleBtn));
  toolDiamondBtn && toolDiamondBtn.addEventListener('click', () => setActiveTool('diamond', toolDiamondBtn));
  toolRoundedRectBtn && toolRoundedRectBtn.addEventListener('click', () => setActiveTool('rounded-rect', toolRoundedRectBtn));
  toolPolygonBtn && toolPolygonBtn.addEventListener('click', () => setActiveTool('polygon', toolPolygonBtn));
  toolStarBtn && toolStarBtn.addEventListener('click', () => setActiveTool('star', toolStarBtn));
  toolArrowBtn && toolArrowBtn.addEventListener('click', () => setActiveTool('arrow', toolArrowBtn));

  // Canvas Download PNG Action
  btnDownload && btnDownload.addEventListener('click', () => {
    renderer.exportPNG();
  });

  // Responsive Rail Scaling & Verification
  function updateRailResponsiveScaling() {
    const rail = document.getElementById('left-shapes-rail');
    const minimap = document.getElementById('minimap-container');
    if (!rail) return;

    const vh = window.innerHeight;
    if (vh < 600) {
      rail.style.setProperty('--rail-btn-size', '24px');
      rail.style.setProperty('--rail-icon-size', '12px');
      rail.style.setProperty('--rail-gap', '3px');
      rail.style.setProperty('--rail-padding', '4px');
    } else if (vh < 750) {
      rail.style.setProperty('--rail-btn-size', '28px');
      rail.style.setProperty('--rail-icon-size', '14px');
      rail.style.setProperty('--rail-gap', '5px');
      rail.style.setProperty('--rail-padding', '6px');
    } else if (vh < 900) {
      rail.style.setProperty('--rail-btn-size', '34px');
      rail.style.setProperty('--rail-icon-size', '16px');
      rail.style.setProperty('--rail-gap', '8px');
      rail.style.setProperty('--rail-padding', '8px');
    } else {
      rail.style.removeProperty('--rail-btn-size');
      rail.style.removeProperty('--rail-icon-size');
      rail.style.removeProperty('--rail-gap');
      rail.style.removeProperty('--rail-padding');
    }

    if (minimap) {
      const railRect = rail.getBoundingClientRect();
      const minimapRect = minimap.getBoundingClientRect();
      if (minimapRect.left < 300 && railRect.bottom > minimapRect.top - 12) {
        rail.style.setProperty('--rail-btn-size', '24px');
        rail.style.setProperty('--rail-gap', '3px');
        rail.style.setProperty('--rail-padding', '4px');
      }
    }
  }

  window.addEventListener('resize', updateRailResponsiveScaling);
  updateRailResponsiveScaling();

  // Shape Fill vs Outline Toggle Mode
  btnShapeStyleToggle.addEventListener('click', () => {
    shapeFillMode = shapeFillMode === 'outline' ? 'fill' : 'outline';
    const isFilled = shapeFillMode === 'fill';
    btnShapeStyleToggle.classList.toggle('active', isFilled);
    if (iconShapeOutlineSvg) {
      iconShapeOutlineSvg.setAttribute('fill', isFilled ? 'currentColor' : 'none');
    }
  });

  btnMagicInk.addEventListener('click', () => {
    isMagicInkEnabled = !isMagicInkEnabled;
    btnMagicInk.classList.toggle('active', isMagicInkEnabled);
  });

  // Keyboard Shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    
    if (e.key === 'b' || e.key === 'B') {
      toolBrushBtn.click();
    } else if (e.key === 'e' || e.key === 'E') {
      toolEraserBtn.click();
    } else if (e.key === 's' || e.key === 'S') {
      toolSprayBtn.click();
    } else if (e.key === 'f' || e.key === 'F') {
      toolFillBtn.click();
    } else if (e.key === 'l' || e.key === 'L') {
      toolLineBtn.click();
    } else if (e.key === 'r' || e.key === 'R') {
      toolRectBtn.click();
    } else if (e.key === 'c' || e.key === 'C') {
      toolEllipseBtn.click();
    } else if (e.key === 'a' || e.key === 'A') {
      toolArrowBtn.click();
    } else if (e.key === 'm' || e.key === 'M') {
      btnMagicInk.click();
    } else if (e.key === 'h' || e.key === 'H') {
      toolPanBtn.click();
    } else if (e.ctrlKey && e.key === '0') {
      e.preventDefault();
      btnResetView.click();
    } else if (e.ctrlKey && (e.key === 'z' || e.key === 'Z')) {
      e.preventDefault();
      if (e.shiftKey) {
        btnRedo.click();
      } else {
        btnUndo.click();
      }
    } else if (e.ctrlKey && (e.key === 'y' || e.key === 'Y')) {
      e.preventDefault();
      btnRedo.click();
    }
  });

  paletteSwatches.addEventListener('click', (e) => {
    const swatch = e.target.closest('.swatch');
    if (!swatch) return;

    document.querySelectorAll('.swatch').forEach(s => s.classList.remove('active'));
    swatch.classList.add('active');

    currentColor = swatch.dataset.color;
    updateLiveSizePreview();
    if (currentTool === 'eraser' || currentTool === 'pan') toolBrushBtn.click();
  });

  customColorPicker.addEventListener('input', (e) => {
    currentColor = e.target.value;
    document.querySelectorAll('.swatch').forEach(s => s.classList.remove('active'));
    updateLiveSizePreview();
    if (currentTool === 'eraser' || currentTool === 'pan') toolBrushBtn.click();
  });

  strokeSizeInput.addEventListener('input', (e) => {
    currentSize = parseInt(e.target.value, 10);
    sizeDisplayVal.textContent = `${currentSize}px`;
    updateLiveSizePreview();
  });

  function updateLiveSizePreview() {
    const previewDisplaySize = Math.min(Math.max(4, currentSize), 20);
    liveSizePreview.style.width = `${previewDisplaySize}px`;
    liveSizePreview.style.height = `${previewDisplaySize}px`;
    liveSizePreview.style.backgroundColor = currentColor;
    liveSizePreview.style.boxShadow = `0 0 6px ${currentColor}`;
  }
  updateLiveSizePreview();

  btnUndo.addEventListener('click', () => {
    ws.send({ type: 'UNDO' });
  });

  btnRedo.addEventListener('click', () => {
    ws.send({ type: 'REDO' });
  });

  btnClear.addEventListener('click', () => {
    if (confirm('Are you sure you want to clear the entire canvas for all collaborators?')) {
      ws.send({ type: 'CLEAR_CANVAS' });
    }
  });

  function triggerPulseAnimation(el) {
    if (!el) return;
    el.classList.remove('peer-pulsing');
    void el.offsetWidth;
    el.classList.add('peer-pulsing');
  }
});
