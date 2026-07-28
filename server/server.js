/**
 * server.js - Node.js HTTP & Native WebSocket Server
 * 
 * ARCHITECTURAL DESIGN REASONING:
 * -----------------------------------------------------------------------------
 * 1. Unified HTTP + WebSocket Server:
 *    Hosting both static client assets and WebSocket protocol on the same port (3000)
 *    eliminates CORS configuration overhead and simplifies single-command deployment (`npm start`).
 * 
 * 2. Extended Protocol Payload Relay:
 *    Relays extended stroke metadata (`type`, `fillMode`, `tolerance`, `shapeInfo`) transparently
 *    to connected peers, maintaining complete backward compatibility for brush and eraser frames.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const ws = require('ws');

const RoomManager = require('./rooms');
const DrawingState = require('./drawing-state');

const PORT = process.env.PORT || 3000;
const CLIENT_DIR = path.join(__dirname, '..', 'client');

// Initialize Domain Managers
const roomManager = new RoomManager();
const drawingState = new DrawingState();

// Static File Server
const server = http.createServer((req, res) => {
  let filePath = path.join(CLIENT_DIR, req.url === '/' ? 'index.html' : req.url);

  // Security check: prevent directory traversal
  if (!filePath.startsWith(CLIENT_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('Forbidden');
    return;
  }

  const extname = String(path.extname(filePath)).toLowerCase();
  const mimeTypes = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpg',
    '.svg': 'image/svg+xml'
  };

  const contentType = mimeTypes[extname] || 'application/octet-stream';

  fs.readFile(filePath, (error, content) => {
    if (error) {
      if (error.code === 'ENOENT') {
        res.writeHead(404, { 'Content-Type': 'text/html' });
        res.end('<h1>404 Not Found</h1>', 'utf-8');
      } else {
        res.writeHead(500);
        res.end(`Server Error: ${error.code}`);
      }
    } else {
      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': 'no-cache, no-store, must-revalidate'
      });
      res.end(content, 'utf-8');
    }
  });
});

// WebSocket Server attached to HTTP Server
const wss = new ws.Server({ server });

/**
 * Socket Heartbeat Checker
 */
function heartbeat() {
  this.isAlive = true;
}

const pingInterval = setInterval(() => {
  wss.clients.forEach((socket) => {
    if (socket.isAlive === false) {
      return socket.terminate();
    }
    socket.isAlive = false;
    socket.ping();
  });
}, 30000);

wss.on('close', () => {
  clearInterval(pingInterval);
});

// WebSocket Connection Router
wss.on('connection', (socket) => {
  socket.isAlive = true;
  socket.on('pong', heartbeat);

  const user = roomManager.addClient(socket);
  console.log(`[WS] User connected: ${user.name} (${user.id}) color: ${user.color}`);

  // 1. Send INIT message to newly connected client
  socket.send(JSON.stringify({
    type: 'INIT',
    user: { id: user.id, name: user.name, color: user.color },
    presence: roomManager.getPresenceList(),
    snapshot: drawingState.getSnapshot()
  }));

  // 2. Broadcast USER_JOINED to all other peers
  roomManager.broadcastOthers(user.id, {
    type: 'USER_JOINED',
    user: { id: user.id, name: user.name, color: user.color },
    presence: roomManager.getPresenceList()
  });

  // Handle incoming messages from this socket
  socket.on('message', (messageBuffer) => {
    try {
      const data = JSON.parse(messageBuffer.toString());

      switch (data.type) {
        case 'CURSOR_MOVE':
          roomManager.broadcastOthers(user.id, {
            type: 'CURSOR_MOVE',
            userId: user.id,
            x: data.x,
            y: data.y
          });
          break;

        case 'STROKE_START':
          {
            const startOpType = data.opType || data.strokeType || data.tool || 'freehand';
            drawingState.startStroke({
              strokeId: data.strokeId,
              userId: user.id,
              tool: data.tool || startOpType,
              opType: startOpType,
              type: startOpType,
              color: data.color,
              size: data.size,
              startPoint: data.startPoint,
              fillMode: data.fillMode,
              tolerance: data.tolerance
            });

            roomManager.broadcastOthers(user.id, {
              type: 'STROKE_START',
              userId: user.id,
              strokeId: data.strokeId,
              tool: data.tool || startOpType,
              opType: startOpType,
              color: data.color,
              size: data.size,
              startPoint: data.startPoint,
              fillMode: data.fillMode,
              tolerance: data.tolerance
            });
          }
          break;

        case 'STROKE_POINTS':
          drawingState.appendPoints(data.strokeId, data.points);

          roomManager.broadcastOthers(user.id, {
            type: 'STROKE_POINTS',
            userId: user.id,
            strokeId: data.strokeId,
            points: data.points
          });
          break;

        case 'STROKE_END':
          {
            const endOpType = data.opType || data.strokeType || data.tool;
            drawingState.endStroke(data.strokeId, data.points, data.shapeInfo, endOpType, data.fillMode);

            roomManager.broadcastOthers(user.id, {
              type: 'STROKE_END',
              userId: user.id,
              strokeId: data.strokeId,
              tool: data.tool || endOpType,
              opType: endOpType,
              color: data.color,
              points: data.points,
              shapeInfo: data.shapeInfo,
              fillMode: data.fillMode,
              tolerance: data.tolerance
            });
          }
          break;

        case 'UNDO':
          {
            const result = drawingState.undo(user.id);
            roomManager.broadcastAll({
              type: 'SYNC_STATE',
              strokes: drawingState.getActiveStrokes(),
              triggeredBy: user.id,
              action: 'undo'
            });
          }
          break;

        case 'REDO':
          {
            const result = drawingState.redo(user.id);
            roomManager.broadcastAll({
              type: 'SYNC_STATE',
              strokes: drawingState.getActiveStrokes(),
              triggeredBy: user.id,
              action: 'redo'
            });
          }
          break;

        case 'CLEAR_CANVAS':
          drawingState.clear();
          roomManager.broadcastAll({
            type: 'SYNC_STATE',
            strokes: [],
            triggeredBy: user.id,
            action: 'clear'
          });
          break;

        default:
          console.warn(`[WS] Unrecognized message type: ${data.type}`);
      }
    } catch (err) {
      console.error('[WS] Error processing message:', err.message);
    }
  });

  socket.on('close', () => {
    console.log(`[WS] User disconnected: ${user.name} (${user.id})`);
    roomManager.removeClient(user.id);

    roomManager.broadcastAll({
      type: 'USER_LEFT',
      userId: user.id,
      presence: roomManager.getPresenceList()
    });
  });

  socket.on('error', (err) => {
    console.error(`[WS] Socket error for ${user.id}:`, err.message);
  });
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n❌ Error: Port ${PORT} is already in use.`);
    console.error(`👉 Solution: Stop the existing process using port ${PORT}, or specify a different port:`);
    console.error(`   PORT=3001 npm start\n`);
    process.exit(1);
  } else {
    console.error('Server error:', err);
  }
});

server.listen(PORT, () => {
  console.log(`=======================================================`);
  console.log(`🎨 Collaborative Drawing Canvas Server running on:`);
  console.log(`   http://localhost:${PORT}`);
  console.log(`=======================================================`);
});
