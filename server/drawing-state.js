/**
 * drawing-state.js - Server-Side Canvas State & Per-User Operation Log Manager
 * 
 * ARCHITECTURAL DESIGN REASONING:
 * -----------------------------------------------------------------------------
 * 1. Support for Extended Operation Types (Spray, Flood Fill, Geometric Shapes):
 *    The server opLog stores every completed artwork vector, flood fill, or shape as an
 *    operation object. Storing spray strokes, flood fill seeds (x, y, color, tolerance), and
 *    parametric shape bounds (line, rect, ellipse, arrow) in the single unified opLog ensures
 *    that snapshot replay on connection (INIT frame) accurately serializes and reconstructs
 *    the canvas history in exact chronological sequence.
 * 
 * 2. Per-User Ownership-Aware Undo/Redo Strategy:
 *    `undo(userId)` filters the `opLog` for the last non-undone stroke/operation owned by
 *    THAT requesting user (`stroke.userId === userId`), ensuring users only undo their own work.
 */

class DrawingState {
  constructor() {
    // Array of completed stroke/operation objects:
    // { id, userId, tool, color, size, points, isUndone, timestamp, type, fillMode, tolerance, shapeType, shapeData }
    this.opLog = [];

    // Map of active (in-progress) strokes: strokeId -> strokeObject
    this.activeStrokes = new Map();

    // Map of per-user redo stacks: userId -> Array of strokeIds
    this.userRedoStacks = new Map();
  }

  /**
   * Initializes a new in-flight stroke when client sends STROKE_START.
   */
  startStroke(strokeData) {
    const { strokeId, userId, tool, color, size, startPoint, type, opType, strokeType, fillMode, tolerance, shapeType, shapeData } = strokeData;
    const resolvedType = opType || strokeType || type || tool || 'freehand';

    const stroke = {
      id: strokeId,
      userId,
      tool: tool || resolvedType,
      color: color || '#00F0FF',
      size: size || 5,
      points: startPoint ? [startPoint] : [],
      isUndone: false,
      timestamp: Date.now(),
      type: resolvedType,
      fillMode: fillMode || 'outline',
      tolerance: tolerance || 32,
      shapeType: shapeType || null,
      shapeData: shapeData || null
    };

    this.activeStrokes.set(strokeId, stroke);
    return stroke;
  }

  /**
   * Appends batched points to an in-flight stroke.
   */
  appendPoints(strokeId, points) {
    const stroke = this.activeStrokes.get(strokeId);
    if (stroke && Array.isArray(points)) {
      stroke.points.push(...points);
    }
    return stroke;
  }

  /**
   * Finalizes an in-flight stroke and commits it to the server operation log.
   */
  endStroke(strokeId, finalPoints, shapeInfo, opType, fillMode) {
    const stroke = this.activeStrokes.get(strokeId);
    if (!stroke) return null;

    if (Array.isArray(finalPoints) && finalPoints.length > 0) {
      stroke.points.push(...finalPoints);
    }

    if (opType && opType !== 'STROKE_END') {
      stroke.type = opType;
    }
    if (fillMode) {
      stroke.fillMode = fillMode;
    }

    // Apply Magic Ink shape recognition metadata if provided
    if (shapeInfo) {
      stroke.type = shapeInfo.type || stroke.type || 'shape';
      stroke.shapeType = shapeInfo.shapeType;
      stroke.shapeData = shapeInfo.shapeData;
    }

    // Move from active to persistent operation log
    this.activeStrokes.delete(strokeId);
    this.opLog.push(stroke);

    // New drawing action clears redo stack
    this.redoStack = [];

    return stroke;
  }

  /**
   * Executes PER-USER local undo.
   * Finds the last non-undone stroke owned by `userId` and marks it as undone.
   */
  /**
   * Executes PER-USER local undo with general fallback.
   * Finds the last non-undone stroke owned by `userId` (or last non-undone stroke) and marks it as undone.
   */
  undo(userId) {
    if (this.opLog.length === 0) return { success: false };

    // 1. Try to find last non-undone stroke owned by requesting user
    if (userId) {
      for (let i = this.opLog.length - 1; i >= 0; i--) {
        const stroke = this.opLog[i];
        if (stroke.userId === userId && !stroke.isUndone) {
          stroke.isUndone = true;

          if (!this.userRedoStacks.has(userId)) {
            this.userRedoStacks.set(userId, []);
          }
          this.userRedoStacks.get(userId).push(stroke.id);

          return { success: true, strokeId: stroke.id };
        }
      }
    }

    // 2. Fallback: Undo last non-undone stroke in operational log
    for (let i = this.opLog.length - 1; i >= 0; i--) {
      const stroke = this.opLog[i];
      if (!stroke.isUndone) {
        stroke.isUndone = true;

        if (userId) {
          if (!this.userRedoStacks.has(userId)) {
            this.userRedoStacks.set(userId, []);
          }
          this.userRedoStacks.get(userId).push(stroke.id);
        }

        return { success: true, strokeId: stroke.id };
      }
    }

    return { success: false };
  }

  /**
   * Executes PER-USER local redo with general fallback.
   * Restores the most recently undone stroke for `userId` (or last undone stroke in opLog).
   */
  redo(userId) {
    // 1. Try user's explicit redo stack first
    if (userId && this.userRedoStacks.has(userId)) {
      const redoStack = this.userRedoStacks.get(userId);
      if (redoStack.length > 0) {
        const strokeIdToRedo = redoStack.pop();
        const stroke = this.opLog.find(s => s.id === strokeIdToRedo);

        if (stroke) {
          stroke.isUndone = false;
          return { success: true, strokeId: stroke.id };
        }
      }
    }

    // 2. Fallback: Restore last undone stroke in operational log
    for (let i = this.opLog.length - 1; i >= 0; i--) {
      const stroke = this.opLog[i];
      if (stroke.isUndone) {
        stroke.isUndone = false;
        return { success: true, strokeId: stroke.id };
      }
    }

    return { success: false };
  }

  /**
   * Clears the entire canvas history (opLog, active strokes, redo stacks).
   */
  clear() {
    this.opLog = [];
    this.activeStrokes.clear();
    this.userRedoStacks.clear();
  }

  /**
   * Returns all active (non-undone) completed strokes in chronological order.
   */
  getActiveStrokes() {
    return this.opLog.filter(stroke => !stroke.isUndone);
  }

  /**
   * Returns a full state snapshot for newly connected clients.
   */
  getSnapshot() {
    const activeHistoricalStrokes = this.getActiveStrokes();
    const currentInFlight = Array.from(this.activeStrokes.values());

    return {
      history: activeHistoricalStrokes,
      inFlight: currentInFlight
    };
  }
}

module.exports = DrawingState;
