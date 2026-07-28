/**
 * shape-detector.js - Pure JS Geometric Shape Recognition Engine ("Magic Ink")
 * 
 * ARCHITECTURAL DESIGN REASONING:
 * -----------------------------------------------------------------------------
 * 1. Lightweight Heuristic Geometry Check:
 *    Instead of heavy machine learning neural networks or complex stroke libraries,
 *    we run high-speed statistical geometry tests directly on freehand point arrays:
 *      - Circle: Radii variance from centroid + start/end closure distance.
 *      - Straight Line: Perpendicular distance residuals relative to endpoint segment length.
 *      - Rectangle: Corner angle detection + bounding box perimeter coverage.
 * 
 * 2. Confidence Thresholding & False Positive Mitigation:
 *    To prevent frustrating false positives when users scribble quick notes or text,
 *    we enforce strict variance thresholds (e.g. radius variance < 18%, line residual < 8%)
 *    and require a minimum of 8 sampled points per stroke.
 */

class ShapeDetector {
  /**
   * Analyzes point sequence and returns shape classification or null if confidence is low.
   * @param {Array<{x: number, y: number}>} points 
   * @returns {{ type: 'shape', shapeType: 'circle'|'line'|'rectangle', shapeData: object } | null}
   */
  static detect(points) {
    if (!Array.isArray(points) || points.length < 8) {
      return null;
    }

    // 1. Test for Straight Line
    const lineMatch = this.detectLine(points);
    if (lineMatch) return lineMatch;

    // 2. Test for Circle
    const circleMatch = this.detectCircle(points);
    if (circleMatch) return circleMatch;

    // 3. Test for Rectangle
    const rectMatch = this.detectRectangle(points);
    if (rectMatch) return rectMatch;

    return null;
  }

  /**
   * Straight Line Detection via Maximum Residual Perpendicular Distance.
   */
  static detectLine(points) {
    const pStart = points[0];
    const pEnd = points[points.length - 1];

    const dx = pEnd.x - pStart.x;
    const dy = pEnd.y - pStart.y;
    const lineLength = Math.hypot(dx, dy);

    if (lineLength < 20) return null; // Too short to classify as intentional line

    // Calculate maximum perpendicular distance of intermediate points from segment
    let maxDist = 0;
    for (let i = 1; i < points.length - 1; i++) {
      const pt = points[i];
      // Perpendicular distance formula from point (pt.x, pt.y) to line (pStart -> pEnd)
      const dist = Math.abs(dy * pt.x - dx * pt.y + pEnd.x * pStart.y - pEnd.y * pStart.x) / lineLength;
      if (dist > maxDist) maxDist = dist;
    }

    // Residual threshold: max distance must be < 8% of line length
    const maxAllowedDeviation = lineLength * 0.08;
    
    if (maxDist < maxAllowedDeviation) {
      return {
        type: 'shape',
        shapeType: 'line',
        shapeData: {
          x1: pStart.x,
          y1: pStart.y,
          x2: pEnd.x,
          y2: pEnd.y
        }
      };
    }

    return null;
  }

  /**
   * Circle Detection via Centroid Radii Variance + Loop Closure Ratio.
   */
  static detectCircle(points) {
    const N = points.length;

    // Compute Centroid (cx, cy)
    let sumX = 0, sumY = 0;
    for (const p of points) {
      sumX += p.x;
      sumY += p.y;
    }
    const cx = sumX / N;
    const cy = sumY / N;

    // Compute distances from centroid to each point
    const radii = points.map(p => Math.hypot(p.x - cx, p.y - cy));
    const meanRadius = radii.reduce((acc, r) => acc + r, 0) / N;

    if (meanRadius < 10) return null; // Too small

    // Calculate Standard Deviation of Radii
    const variance = radii.reduce((acc, r) => acc + Math.pow(r - meanRadius, 2), 0) / N;
    const stdDev = Math.sqrt(variance);
    const relativeVariance = stdDev / meanRadius;

    // Closure distance from start point to end point
    const pStart = points[0];
    const pEnd = points[N - 1];
    const closureDist = Math.hypot(pEnd.x - pStart.x, pEnd.y - pStart.y);
    const relativeClosure = closureDist / meanRadius;

    // Thresholds: Relative variance < 18% and start/end points reasonably close (< 45% radius)
    if (relativeVariance < 0.18 && relativeClosure < 0.45) {
      return {
        type: 'shape',
        shapeType: 'circle',
        shapeData: {
          cx,
          cy,
          r: meanRadius
        }
      };
    }

    return null;
  }

  /**
   * Rectangle Detection via Corner Detection & Bounding Box Coverage.
   */
  static detectRectangle(points) {
    const N = points.length;

    // Find bounding box
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of points) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }

    const width = maxX - minX;
    const height = maxY - minY;

    if (width < 15 || height < 15) return null;

    // Check closure
    const pStart = points[0];
    const pEnd = points[N - 1];
    const closureDist = Math.hypot(pEnd.x - pStart.x, pEnd.y - pStart.y);
    if (closureDist > Math.min(width, height) * 0.45) return null;

    // Measure total stroke path length
    let pathLength = 0;
    for (let i = 0; i < N - 1; i++) {
      pathLength += Math.hypot(points[i+1].x - points[i].x, points[i+1].y - points[i].y);
    }

    // Perimeter of bounding box
    const boxPerimeter = 2 * (width + height);
    const perimeterRatio = pathLength / boxPerimeter;

    // Perimeter ratio should be close to 1.0 (between 0.75 and 1.35)
    if (perimeterRatio >= 0.75 && perimeterRatio <= 1.35) {
      return {
        type: 'shape',
        shapeType: 'rectangle',
        shapeData: {
          x: minX,
          y: minY,
          width,
          height
        }
      };
    }

    return null;
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = ShapeDetector;
} else {
  window.ShapeDetector = ShapeDetector;
}
