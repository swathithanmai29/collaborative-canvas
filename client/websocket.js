/**
 * websocket.js - Client WebSocket Connection & Reconnection Manager
 * 
 * ARCHITECTURAL DESIGN REASONING:
 * -----------------------------------------------------------------------------
 * 1. Event Emitter Pattern:
 *    Decouples raw socket network I/O from UI updates and canvas rendering logic.
 *    Components register listeners for specific message types without exposing
 *    socket internals.
 * 
 * 2. Exponential Backoff Reconnection:
 *    If the WebSocket connection drops (e.g., server restart or temporary network glitch),
 *    the manager attempts automatic reconnects with backoff (1s -> 2s -> 4s -> max 10s).
 *    This prevents connection storms while maintaining high resilience.
 * 
 * 3. Connection State Callbacks:
 *    Notifies the UI of status transitions ('connecting', 'connected', 'reconnecting', 'disconnected')
 *    to drive the top-corner status indicator badge.
 */

class WebSocketManager {
  constructor() {
    this.socket = null;
    this.url = null;
    this.listeners = new Map(); // messageType -> Set of callback functions
    this.statusCallback = null;
    
    // Reconnection State
    this.reconnectAttempts = 0;
    this.maxReconnectDelay = 10000; // Max 10 seconds
    this.reconnectTimer = null;
    this.isExplicitClose = false;
  }

  /**
   * Initializes WebSocket connection to target URL (defaults to window.location host).
   */
  connect(url) {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    this.url = url || `${protocol}//${window.location.host}`;
    this.isExplicitClose = false;

    this.notifyStatus('connecting');

    try {
      this.socket = new WebSocket(this.url);

      this.socket.onopen = () => {
        console.log('[WS] Connected to server:', this.url);
        this.reconnectAttempts = 0;
        this.notifyStatus('connected');
      };

      this.socket.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);
          this.handleMessage(message);
        } catch (err) {
          console.error('[WS] Failed to parse message JSON:', err);
        }
      };

      this.socket.onclose = () => {
        if (!this.isExplicitClose) {
          console.warn('[WS] Socket closed unexpectedly. Initiating reconnect...');
          this.notifyStatus('reconnecting');
          this.scheduleReconnect();
        } else {
          this.notifyStatus('disconnected');
        }
      };

      this.socket.onerror = (err) => {
        console.error('[WS] Socket error:', err);
      };

    } catch (err) {
      console.error('[WS] Connection creation failed:', err);
      this.scheduleReconnect();
    }
  }

  /**
   * Schedules reconnection with exponential backoff strategy.
   */
  scheduleReconnect() {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);

    // Calculate delay: 1000 * 2^attempt (capped at maxReconnectDelay)
    const delay = Math.min(
      1000 * Math.pow(2, this.reconnectAttempts),
      this.maxReconnectDelay
    );

    this.reconnectAttempts += 1;
    console.log(`[WS] Reconnecting in ${delay}ms (Attempt ${this.reconnectAttempts})...`);

    this.reconnectTimer = setTimeout(() => {
      this.connect(this.url);
    }, delay);
  }

  /**
   * Registers callback for connection status updates.
   */
  onStatusChange(callback) {
    this.statusCallback = callback;
  }

  notifyStatus(status) {
    if (typeof this.statusCallback === 'function') {
      this.statusCallback(status);
    }
  }

  /**
   * Registers listener callback for specific WebSocket message type.
   */
  on(messageType, callback) {
    if (!this.listeners.has(messageType)) {
      this.listeners.set(messageType, new Set());
    }
    this.listeners.get(messageType).add(callback);
  }

  /**
   * Removes listener callback.
   */
  off(messageType, callback) {
    if (this.listeners.has(messageType)) {
      this.listeners.get(messageType).delete(callback);
    }
  }

  /**
   * Dispatches incoming server message to registered listeners.
   */
  handleMessage(message) {
    if (!message || !message.type) return;

    const callbacks = this.listeners.get(message.type);
    if (callbacks) {
      callbacks.forEach(cb => {
        try {
          cb(message);
        } catch (e) {
          console.error(`[WS] Listener error for type ${message.type}:`, e);
        }
      });
    }
  }

  /**
   * Sends JSON message payload over WebSocket if open.
   */
  send(payload) {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(payload));
      return true;
    } else {
      console.warn('[WS] Cannot send message, socket not OPEN. Payload:', payload.type);
      return false;
    }
  }

  /**
   * Explicitly closes connection (prevents reconnect loop).
   */
  disconnect() {
    this.isExplicitClose = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.socket) this.socket.close();
  }
}

// Global singleton instance
window.wsManager = new WebSocketManager();
