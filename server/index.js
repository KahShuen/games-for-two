const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const {
  createRoomState,
  getPlayerView,
  startRound,
  setSecretCode,
  submitGuess,
  updateCodebreakerDraft,
  submitFeedback,
  nextRound,
} = require('./mastermind');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;
const rooms = new Map();

app.use(express.static(path.join(__dirname, '..', 'public')));

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do {
    code = Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  } while (rooms.has(code));
  return code;
}

function findRoomBySocket(socketId) {
  for (const room of rooms.values()) {
    if (room.players.some((p) => p.id === socketId)) {
      return room;
    }
  }
  return null;
}

function broadcastRoom(room) {
  room.players.forEach((player) => {
    const socket = io.sockets.sockets.get(player.id);
    if (socket) {
      socket.emit('game-state', getPlayerView(room, player.id));
    }
  });
}

function emitLiveDraft(room) {
  const payload = {
    draft: room.codebreakerDraft,
    phase: room.phase,
    guesses: room.guesses,
    maxGuesses: room.maxGuesses,
    partnerName: room.players[1 - room.codemakerIndex]?.name ?? 'Partner',
  };

  const codemaker = room.players[room.codemakerIndex];
  if (codemaker) {
    const cmSocket = io.sockets.sockets.get(codemaker.id);
    if (cmSocket) {
      cmSocket.emit('live-draft', payload);
    }
  }
  io.to(room.id).emit('live-draft', payload);
}

io.on('connection', (socket) => {
  socket.on('create-room', ({ playerName }) => {
    const roomId = generateRoomCode();
    const room = createRoomState(roomId);
    room.players.push({
      id: socket.id,
      slot: 0,
      name: playerName.trim() || 'Player 1',
      score: 0,
    });
    rooms.set(roomId, room);
    socket.join(room.id);
    socket.emit('room-created', { roomId });
    broadcastRoom(room);
  });

  socket.on('join-room', ({ roomId, playerName }) => {
    const room = rooms.get(roomId?.toUpperCase());
    if (!room) {
      socket.emit('error-message', 'Room not found. Check the code and try again.');
      return;
    }
    if (room.players.length >= 2) {
      socket.emit('error-message', 'This room is full.');
      return;
    }

    room.players.push({
      id: socket.id,
      slot: 1,
      name: playerName.trim() || 'Player 2',
      score: 0,
    });
    socket.join(room.id);
    room.codemakerIndex = Math.random() < 0.5 ? 0 : 1;
    startRound(room);
    broadcastRoom(room);
  });

  socket.on('set-code', ({ code }) => {
    const room = findRoomBySocket(socket.id);
    if (!room) return;

    const playerIndex = room.players.findIndex((p) => p.id === socket.id);
    if (playerIndex !== room.codemakerIndex) {
      socket.emit('error-message', 'Only the codemaker can set the secret code.');
      return;
    }

    try {
      setSecretCode(room, code);
      broadcastRoom(room);
      emitLiveDraft(room);
    } catch (err) {
      socket.emit('error-message', err.message);
    }
  });

  socket.on('submit-guess', ({ guess }) => {
    const room = findRoomBySocket(socket.id);
    if (!room) return;

    const playerIndex = room.players.findIndex((p) => p.id === socket.id);
    if (playerIndex === room.codemakerIndex) {
      socket.emit('error-message', 'The codemaker cannot submit guesses.');
      return;
    }

    try {
      submitGuess(room, guess);
      broadcastRoom(room);
      emitLiveDraft(room);
    } catch (err) {
      socket.emit('error-message', err.message);
    }
  });

  socket.on('draft-update', ({ pegs, activeSlot, hoverColor }) => {
    const room = findRoomBySocket(socket.id);
    if (!room) return;

    const playerIndex = room.players.findIndex((p) => p.id === socket.id);
    if (playerIndex === room.codemakerIndex) return;

    try {
      updateCodebreakerDraft(room, { pegs, activeSlot, hoverColor: hoverColor ?? null });
      emitLiveDraft(room);
    } catch (err) {
      socket.emit('error-message', err.message);
    }
  });

  socket.on('submit-feedback', ({ red, white }) => {
    const room = findRoomBySocket(socket.id);
    if (!room) return;

    const playerIndex = room.players.findIndex((p) => p.id === socket.id);
    if (playerIndex !== room.codemakerIndex) {
      socket.emit('error-message', 'Only the codemaker can give feedback.');
      return;
    }

    try {
      submitFeedback(room, { red, white });
      broadcastRoom(room);
      emitLiveDraft(room);
    } catch (err) {
      socket.emit('error-message', err.message);
    }
  });

  socket.on('next-round', () => {
    const room = findRoomBySocket(socket.id);
    if (!room || room.phase !== 'round-end') return;

    nextRound(room);
    broadcastRoom(room);
  });

  socket.on('disconnect', () => {
    const room = findRoomBySocket(socket.id);
    if (!room) return;

    room.players = room.players.filter((p) => p.id !== socket.id);
    if (room.players.length === 0) {
      rooms.delete(room.id);
      return;
    }

    room.phase = 'waiting';
    room.secretCode = null;
    room.guesses = [];
    room.roundResult = null;
    room.codebreakerDraft = null;
    broadcastRoom(room);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Games for Two running on port ${PORT}`);
});
