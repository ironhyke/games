import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import {
  ALLOWED_EMOJIS,
  CaptureEventPayload,
  ChatMessage,
  Color,
  EmojiReaction,
  GameWonEventPayload,
  MoveResult,
  PlayerState,
  PowerUpType,
  RoomConfig,
  mapProgressToCaptureTier,
} from './shared/index.js';
import { SocketRateLimiter } from './rateLimiter.js';
import { RoomManager, RoomRecord, sanitizeRoomCode } from './roomManager.js';

export function createLudoServer() {
  const allowedOrigins = process.env.ALLOWED_ORIGIN
    ? process.env.ALLOWED_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean)
    : true;

  const app = express();
  app.use(cors({ origin: allowedOrigins, credentials: true }));
  app.use(express.json({ limit: '16kb' }));

  const httpServer = http.createServer(app);
  const io = new Server(httpServer, {
    cors: {
      origin: allowedOrigins,
      methods: ['GET', 'POST'],
      credentials: true,
    },
    pingTimeout: 20000,
    pingInterval: 10000,
  });

  const actionLimiter = new SocketRateLimiter(30, 8);
  const chatLimiter = new SocketRateLimiter(8, 2);

  const emitMoveOutcome = (
    roomCode: string,
    room: RoomRecord,
    mover: PlayerState,
    moveResult: MoveResult,
  ) => {
    io.to(roomCode).emit('game:moved', moveResult);

    // Emit presentational CAPTURE events per captured pin
    for (const cap of moveResult.captured) {
      const victim = room.state.players.find(
        (p) => !p.isSpectator && !p.removed && p.color === cap.color,
      );
      if (victim && mover.color) {
        const tierCfg = mapProgressToCaptureTier(cap.progressLost);
        const captureEvent: CaptureEventPayload = {
          eventId: `${moveResult.moveId}-${cap.color}-${cap.tokenId}`,
          attacker: {
            playerId: mover.id,
            color: mover.color,
            nickname: mover.nickname,
          },
          victim: {
            playerId: victim.id,
            color: cap.color,
            nickname: victim.nickname,
          },
          pinId: cap.tokenId,
          progressLost: cap.progressLost,
          fromTrackIndex: cap.fromTrackIndex,
          tier: tierCfg.tier,
        };
        io.to(roomCode).emit('CAPTURE', captureEvent);
      }
    }

    // Emit presentational GAME_WON event on win (or first pin home if configured)
    const shouldEmitFirstHome =
      room.state.config.memeOnFirstHome &&
      moveResult.reachedHome &&
      mover.stats.tokensHome === 1 &&
      !moveResult.playerFinished;

    if ((moveResult.playerFinished || shouldEmitFirstHome) && mover.color) {
      const others = room.state.players
        .filter((p) => !p.isSpectator && !p.removed && p.id !== mover.id)
        .sort((a, b) => a.stats.tokensHome - b.stats.tokensHome);
      const trailing = others[0] ?? null;

      const wonEvent: GameWonEventPayload = {
        eventId: `${moveResult.moveId}-won`,
        playerId: mover.id,
        color: mover.color,
        nickname: mover.nickname,
        finishRank: moveResult.finishRank ?? 1,
        seed: crypto.randomInt(1, 2_147_483_647),
        trigger: moveResult.playerFinished ? 'win' : 'first_home',
        lastPlacePlayer: trailing
          ? {
              playerId: trailing.id,
              color: trailing.color,
              nickname: trailing.nickname,
            }
          : null,
      };
      io.to(roomCode).emit('GAME_WON', wonEvent);
    }

    io.to(roomCode).emit('room:state', room.state);
  };

  const roomManager = new RoomManager(
    (roomCode, state) => {
      io.to(roomCode).emit('room:state', state);
    },
    (roomCode, room, mover, moveResult) => {
      emitMoveOutcome(roomCode, room, mover, moveResult);
    },
    550,
    (roomCode, player, outcome) => {
      io.to(roomCode).emit('game:rolled', {
        playerId: player.id,
        color: player.color,
        ...outcome,
      });
    },
  );

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: roomManager.getRoomCount(), uptime: process.uptime() });
  });

  app.get('/api/rooms/:code', (req, res) => {
    const code = sanitizeRoomCode(req.params.code);
    const room = roomManager.getRoom(code);
    if (!room) {
      res.status(404).json({ ok: false, error: 'Room not found' });
      return;
    }
    res.json({
      ok: true,
      roomCode: code,
      phase: room.state.phase,
      playerCount: room.state.players.filter((p) => !p.isSpectator && !p.removed).length,
    });
  });

  // Serve built frontend in production when client/dist exists
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const clientDistDir = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(clientDistDir)) {
    app.use(express.static(clientDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io/')) {
        next();
        return;
      }
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  } else {
    app.get('/', (_req, res) => {
      res.json({ ok: true, service: 'ludo-party-api', health: '/api/health' });
    });
  }

  io.on('connection', (socket) => {
    const checkActionLimit = (cb?: (res: { ok: false; error: string }) => void): boolean => {
      if (!actionLimiter.allow(socket.id)) {
        cb?.({ ok: false, error: 'Too many requests, please slow down.' });
        return false;
      }
      return true;
    };

    socket.on(
      'room:create',
      (
        payload: { nickname?: string; avatar?: string; config?: Partial<RoomConfig> },
        cb?: (res: unknown) => void,
      ) => {
        if (!checkActionLimit(cb)) return;
        try {
          const { room, player, sessionToken } = roomManager.createRoom(
            socket.id,
            payload?.nickname,
            payload?.avatar,
            payload?.config,
          );
          socket.join(room.state.roomCode);
          cb?.({
            ok: true,
            roomCode: room.state.roomCode,
            playerId: player.id,
            sessionToken,
            state: room.state,
          });
          io.to(room.state.roomCode).emit('room:state', room.state);
        } catch (err) {
          cb?.({ ok: false, error: err instanceof Error ? err.message : 'Failed to create room' });
        }
      },
    );

    socket.on(
      'room:join',
      (
        payload: {
          roomCode?: string;
          nickname?: string;
          avatar?: string;
          sessionToken?: string;
          asSpectator?: boolean;
        },
        cb?: (res: unknown) => void,
      ) => {
        if (!checkActionLimit(cb)) return;
        try {
          const { room, player, sessionToken, rejoined } = roomManager.joinRoom(
            payload?.roomCode,
            socket.id,
            payload?.nickname,
            payload?.avatar,
            { sessionToken: payload?.sessionToken, asSpectator: payload?.asSpectator },
          );
          socket.join(room.state.roomCode);
          cb?.({
            ok: true,
            roomCode: room.state.roomCode,
            playerId: player.id,
            sessionToken,
            rejoined,
            state: room.state,
          });
          io.to(room.state.roomCode).emit('room:state', room.state);
        } catch (err) {
          cb?.({ ok: false, error: err instanceof Error ? err.message : 'Failed to join room' });
        }
      },
    );

    socket.on('lobby:selectColor', (payload: { color: Color | null }, cb?: (res: unknown) => void) => {
      if (!checkActionLimit(cb)) return;
      try {
        const ctx = roomManager.getPlayerContextBySocket(socket.id);
        if (!ctx) throw new Error('Not in a room');
        roomManager.selectColor(ctx.roomCode, ctx.player.id, payload?.color ?? null);
        io.to(ctx.roomCode).emit('room:state', ctx.room.state);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Action failed' });
      }
    });

    socket.on('lobby:ready', (payload: { ready?: boolean }, cb?: (res: unknown) => void) => {
      if (!checkActionLimit(cb)) return;
      try {
        const ctx = roomManager.getPlayerContextBySocket(socket.id);
        if (!ctx) throw new Error('Not in a room');
        roomManager.toggleReady(ctx.roomCode, ctx.player.id, payload?.ready);
        io.to(ctx.roomCode).emit('room:state', ctx.room.state);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Action failed' });
      }
    });

    socket.on('lobby:updateConfig', (payload: Partial<RoomConfig>, cb?: (res: unknown) => void) => {
      if (!checkActionLimit(cb)) return;
      try {
        const ctx = roomManager.getPlayerContextBySocket(socket.id);
        if (!ctx) throw new Error('Not in a room');
        roomManager.updateConfig(ctx.roomCode, ctx.player.id, payload);
        io.to(ctx.roomCode).emit('room:state', ctx.room.state);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Action failed' });
      }
    });

    socket.on('lobby:uploadMeme', (payload: { title?: string; dataUrl?: string }, cb?: (res: unknown) => void) => {
      if (!checkActionLimit(cb)) return;
      try {
        const ctx = roomManager.getPlayerContextBySocket(socket.id);
        if (!ctx) throw new Error('Not in a room');
        roomManager.uploadLobbyMeme(ctx.roomCode, ctx.player.id, payload?.title, payload?.dataUrl);
        io.to(ctx.roomCode).emit('room:state', ctx.room.state);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Upload failed' });
      }
    });

    socket.on('game:start', (_payload: unknown, cb?: (res: unknown) => void) => {
      if (!checkActionLimit(cb)) return;
      try {
        const ctx = roomManager.getPlayerContextBySocket(socket.id);
        if (!ctx) throw new Error('Not in a room');
        roomManager.startMatch(ctx.roomCode, ctx.player.id);
        io.to(ctx.roomCode).emit('room:state', ctx.room.state);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Cannot start match' });
      }
    });

    socket.on('game:roll', (_payload: unknown, cb?: (res: unknown) => void) => {
      if (!checkActionLimit(cb)) return;
      try {
        const ctx = roomManager.getPlayerContextBySocket(socket.id);
        if (!ctx) throw new Error('Not in a room');
        const outcome = roomManager.rollDice(ctx.roomCode, ctx.player.id);
        io.to(ctx.roomCode).emit('game:rolled', {
          playerId: ctx.player.id,
          color: ctx.player.color,
          ...outcome,
        });
        io.to(ctx.roomCode).emit('room:state', ctx.room.state);
        cb?.({ ok: true, ...outcome });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Cannot roll dice' });
      }
    });

    socket.on('game:move', (payload: { tokenId?: number }, cb?: (res: unknown) => void) => {
      if (!checkActionLimit(cb)) return;
      try {
        const ctx = roomManager.getPlayerContextBySocket(socket.id);
        if (!ctx) throw new Error('Not in a room');
        const tokenId = Number(payload?.tokenId);
        if (!Number.isInteger(tokenId) || tokenId < 0 || tokenId > 3) {
          throw new Error('Invalid token id');
        }
        const moveResult = roomManager.moveToken(ctx.roomCode, ctx.player.id, tokenId);
        emitMoveOutcome(ctx.roomCode, ctx.room, ctx.player, moveResult);
        cb?.({ ok: true, moveResult });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Illegal move' });
      }
    });

    socket.on('game:powerup', (payload: { powerUp?: PowerUpType }, cb?: (res: unknown) => void) => {
      if (!checkActionLimit(cb)) return;
      try {
        const ctx = roomManager.getPlayerContextBySocket(socket.id);
        if (!ctx) throw new Error('Not in a room');
        if (payload?.powerUp !== 'shield' && payload?.powerUp !== 'double_step') {
          throw new Error('Invalid power-up');
        }
        roomManager.usePowerUp(ctx.roomCode, ctx.player.id, payload.powerUp);
        io.to(ctx.roomCode).emit('room:state', ctx.room.state);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Cannot activate power-up' });
      }
    });

    socket.on('room:removePlayer', (payload: { targetPlayerId?: string }, cb?: (res: unknown) => void) => {
      if (!checkActionLimit(cb)) return;
      try {
        const ctx = roomManager.getPlayerContextBySocket(socket.id);
        if (!ctx) throw new Error('Not in a room');
        if (typeof payload?.targetPlayerId !== 'string') throw new Error('Invalid player');
        roomManager.removePlayer(ctx.roomCode, ctx.player.id, payload.targetPlayerId);
        io.to(ctx.roomCode).emit('room:state', ctx.room.state);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Cannot remove player' });
      }
    });

    socket.on('game:rematch', (payload: { toLobby?: boolean }, cb?: (res: unknown) => void) => {
      if (!checkActionLimit(cb)) return;
      try {
        const ctx = roomManager.getPlayerContextBySocket(socket.id);
        if (!ctx) throw new Error('Not in a room');
        roomManager.rematch(ctx.roomCode, ctx.player.id, Boolean(payload?.toLobby));
        io.to(ctx.roomCode).emit('room:state', ctx.room.state);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Cannot rematch' });
      }
    });

    socket.on('chat:send', (payload: { text?: string }, cb?: (res: unknown) => void) => {
      if (!chatLimiter.allow(socket.id)) {
        cb?.({ ok: false, error: 'Slow down chat!' });
        return;
      }
      const ctx = roomManager.getPlayerContextBySocket(socket.id);
      if (!ctx) {
        cb?.({ ok: false, error: 'Not in a room' });
        return;
      }
      const text = typeof payload?.text === 'string'
        ? payload.text.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 160)
        : '';
      if (!text) {
        cb?.({ ok: false, error: 'Empty message' });
        return;
      }
      const msg: ChatMessage = {
        id: crypto.randomUUID(),
        playerId: ctx.player.id,
        nickname: ctx.player.nickname,
        color: ctx.player.color,
        avatar: ctx.player.avatar,
        text,
        timestamp: Date.now(),
      };
      io.to(ctx.roomCode).emit('chat:message', msg);
      cb?.({ ok: true });
    });

    socket.on('emoji:send', (payload: { emoji?: string }, cb?: (res: unknown) => void) => {
      if (!chatLimiter.allow(socket.id)) {
        cb?.({ ok: false, error: 'Too many reactions!' });
        return;
      }
      const ctx = roomManager.getPlayerContextBySocket(socket.id);
      if (!ctx) {
        cb?.({ ok: false, error: 'Not in a room' });
        return;
      }
      const emoji = payload?.emoji;
      if (typeof emoji !== 'string' || !(ALLOWED_EMOJIS as readonly string[]).includes(emoji)) {
        cb?.({ ok: false, error: 'Unsupported reaction' });
        return;
      }
      const reaction: EmojiReaction = {
        id: crypto.randomUUID(),
        playerId: ctx.player.id,
        nickname: ctx.player.nickname,
        color: ctx.player.color,
        emoji,
        timestamp: Date.now(),
      };
      io.to(ctx.roomCode).emit('emoji:reaction', reaction);
      cb?.({ ok: true });
    });

    socket.on('disconnect', () => {
      actionLimiter.delete(socket.id);
      chatLimiter.delete(socket.id);
      const res = roomManager.handleDisconnect(socket.id);
      if (res) {
        io.to(res.roomCode).emit('room:state', res.room.state);
      }
    });
  });

  const cleanupTimer = setInterval(() => {
    roomManager.cleanupStaleRooms();
  }, 5 * 60 * 1000);
  cleanupTimer.unref();

  return { app, httpServer, io, roomManager, cleanupTimer };
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isEntrypoint) {
  const port = Number(process.env.PORT ?? 3001);
  const { httpServer } = createLudoServer();
  httpServer.listen(port, () => {
    console.log(`Ludo server listening on http://localhost:${port}`);
  });
}
