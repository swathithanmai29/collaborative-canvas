/**
 * rooms.js - User & Client Presence Management
 * 
 * ARCHITECTURAL DESIGN REASONING:
 * -----------------------------------------------------------------------------
 * 1. Palette Allocation:
 *    We maintain a deterministic pool of vibrant, studio-grade HSL/Hex accent colors.
 *    When clients connect, we assign color indices sequentially (or via free list),
 *    ensuring visual distinction on dark backgrounds.
 * 
 * 2. In-Memory Presence:
 *    Presence is maintained in-memory on the Node.js server. Since the server is
 *    the single source of truth for the room, keeping a map of connected clients
 *    allows O(1) lookup when routing broadcast events or handling socket disconnects.
 */

const ws = require('ws');

// Curated studio dark-theme accent colors chosen for high contrast & elegance
const ACCENT_COLORS = [
  '#00F0FF', // Cyber Cyan
  '#FF2A85', // Neon Pink
  '#00FF87', // Electric Mint
  '#FFB800', // Amber Gold
  '#9D00FF', // Vivid Purple
  '#FF5E5E', // Coral Flame
  '#0085FF', // Sapphire Blue
  '#70FF00'  // Lime Spark
];

let userCounter = 0;

class RoomManager {
  constructor() {
    // Map of userId -> { id, name, color, ws }
    this.clients = new Map();
    this.colorIndex = 0;
  }

  /**
   * Registers a newly connected WebSocket client and assigns user metadata.
   * WHY: Sequential color assignment ensures even distribution of colors across
   * connected peers without collision when client count <= palette length.
   */
  addClient(socket) {
    userCounter += 1;
    const userId = `user_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const color = ACCENT_COLORS[this.colorIndex % ACCENT_COLORS.length];
    this.colorIndex += 1;

    const name = `Artist ${userCounter}`;

    const clientData = {
      id: userId,
      name: name,
      color: color,
      ws: socket,
      joinedAt: Date.now()
    };

    this.clients.set(userId, clientData);
    return clientData;
  }

  /**
   * Removes a client by user ID on socket close/error.
   */
  removeClient(userId) {
    return this.clients.delete(userId);
  }

  /**
   * Retrieves client by user ID.
   */
  getClient(userId) {
    return this.clients.get(userId);
  }

  /**
   * Serializes active user list for presence broadcasts (omitting raw socket handles).
   */
  getPresenceList() {
    const presence = [];
    for (const [id, client] of this.clients.entries()) {
      presence.push({
        id: client.id,
        name: client.name,
        color: client.color
      });
    }
    return presence;
  }

  /**
   * Broadcasts a JSON message payload to all connected clients.
   */
  broadcastAll(payload) {
    const jsonMessage = typeof payload === 'string' ? payload : JSON.stringify(payload);
    for (const client of this.clients.values()) {
      if (client.ws.readyState === ws.WebSocket.OPEN) {
        client.ws.send(jsonMessage);
      }
    }
  }

  /**
   * Broadcasts a JSON message payload to all clients EXCEPT the sender.
   * WHY: Point-by-point drawing and local cursors are rendered immediately on the
   * client that generates them (optimistic UI), so echoing them back to sender
   * would cause redundant processing and potential jitter.
   */
  broadcastOthers(senderId, payload) {
    const jsonMessage = typeof payload === 'string' ? payload : JSON.stringify(payload);
    for (const [id, client] of this.clients.entries()) {
      if (id !== senderId && client.ws.readyState === ws.WebSocket.OPEN) {
        client.ws.send(jsonMessage);
      }
    }
  }
}

module.exports = RoomManager;
