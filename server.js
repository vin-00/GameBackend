const express = require("express");
const http = require("http");
const { WebSocketServer } = require("ws");
const cors = require("cors");

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

// ---- ROOM DATA ----
const rooms = new Map();
let nextId = 1; // Unique ID for each connection

// Generate a room code
function generateRoomCode() {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

function createRoom(ws) {
  const code = generateRoomCode();
  rooms.set(code, { code, clients: new Set([ws]) });
  return code;
}

function joinRoom(ws, code) {
  const room = rooms.get(code);
  if (!room) return { ok: false, error: "Room does not exist" };
  if (room.clients.size >= 2)
    return { ok: false, error: "Room is full (2 players)" };

  room.clients.add(ws);
  return { ok: true, room };
}

function broadcastToRoom(room, data) {
  room.clients.forEach((client) => {
    if (client.readyState === 1) client.send(JSON.stringify(data));
  });
}

// ---- WEBSOCKET HANDLER ----
wss.on("connection", (ws) => {
  console.log("Client connected");

  ws.id = nextId++; // Assign unique ID

  ws.on("message", (message) => {
    const msg = JSON.parse(message.toString());
    console.log("Received:", msg);

    // --- CREATE ROOM ---
    if (msg.type === "create_room") {
      const code = createRoom(ws);

      ws.send(
        JSON.stringify({
          type: "room_created",
          code,
          yourId: ws.id,
        })
      );
      return;
    }

    // --- JOIN ROOM ---
    if (msg.type === "join_room") {
      const result = joinRoom(ws, msg.code);

      if (!result.ok) {
        ws.send(
          JSON.stringify({
            type: "join_failed",
            error: result.error,
          })
        );
        return;
      }

      ws.send(
        JSON.stringify({
          type: "join_success",
          code: msg.code,
          yourId: ws.id,
        })
      );

      broadcastToRoom(result.room, {
        type: "player_joined",
        code: msg.code,
        players: result.room.clients.size,
      });

      return;
    }

    // --- MESSAGE INSIDE ROOM ---
    if (msg.type === "room_message") {
      const room = rooms.get(msg.code);
      if (!room) return;

      broadcastToRoom(room, {
        type: "room_message",
        code: msg.code,
        senderId: ws.id,
        payload: msg.payload,
      });

      return;
    }
  });

  ws.on("close", () => {
    console.log("Client disconnected");

    rooms.forEach((room, code) => {
      if (room.clients.has(ws)) {
        room.clients.delete(ws);
        if (room.clients.size === 0) rooms.delete(code);
      }
    });
  });
});

server.listen(3001, () => {
  console.log("Backend running on http://localhost:3001");
  console.log("WebSocket running on ws://localhost:3001");
});
