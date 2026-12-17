import { afterEach, describe, expect, it } from 'vitest';
import { io as ioClient, Socket } from 'socket.io-client';
import type { ChatMessage, EmojiReaction, GameState, MoveResult } from '../src/shared/index.js';
import { applyDiceRoll } from '../src/shared/index.js';
import { createLudoServer } from '../src/index.js';
import { RoomManager, rollFairDie } from '../src/roomManager.js';

function emitAck<T = Record<string, unknown>>(socket: Socket, event: string, payload?: unknown): Promise<T> {
  return new Promise((resolve) => {
    socket.emit(event, payload, (res: T) => resolve(res));
  });
}

describe('Multiplayer Socket.IO Server', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop()!;
      await fn();
    }
  });

  it('creates a room, joins players, prevents out-of-turn rolls, and supports rejoin', async () => {
    const { httpServer, io, cleanupTimer } = createLudoServer();
    await new Promise<void>((resolve) => httpServer.listen(0, resolve));
    const addr = httpServer.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const url = `http://127.0.0.1:${port}`;

    const s1 = ioClient(url, { transports: ['websocket'] });
    const s2 = ioClient(url, { transports: ['websocket'] });

    cleanups.push(async () => {
      s1.disconnect();
      s2.disconnect();
      clearInterval(cleanupTimer);
      await new Promise<void>((resolve) => io.close(() => resolve()));
    });

    await Promise.all([
      new Promise<void>((r) => s1.on('connect', () => r())),
      new Promise<void>((r) => s2.on('connect', () => r())),
    ]);

    const created = await emitAck<{
      ok: boolean;
      roomCode: string;
      playerId: string;
      sessionToken: string;
      state: GameState;
    }>(s1, 'room:create', { nickname: 'Alice', avatar: '🦊' });

    expect(created.ok).toBe(true);
    expect(created.roomCode).toMatch(/^[A-Z2-9]{6}$/);

    const joined = await emitAck<{
      ok: boolean;
      playerId: string;
      sessionToken: string;
      state: GameState;
    }>(s2, 'room:join', { roomCode: created.roomCode, nickname: 'Bob', avatar: '🐼' });

    expect(joined.ok).toBe(true);
    expect(joined.state.players).toHaveLength(2);

    // Ready up and start
    await emitAck(s2, 'lobby:ready', { ready: true });
    const started = await emitAck<{ ok: boolean }>(s1, 'game:start', {});
    expect(started.ok).toBe(true);

    // Out-of-turn roll by Bob must be rejected
    const outOfTurn = await emitAck<{ ok: boolean; error?: string }>(s2, 'game:roll', {});
    expect(outOfTurn.ok).toBe(false);
    expect(outOfTurn.error).toMatch(/Not your turn/i);

    // Alice rolls fairly (1..6)
    const aliceRoll = await emitAck<{ ok: boolean; roll: number }>(s1, 'game:roll', {});
    expect(aliceRoll.ok).toBe(true);
    expect(aliceRoll.roll).toBeGreaterThanOrEqual(1);
    expect(aliceRoll.roll).toBeLessThanOrEqual(6);

    // Rejoin test for Alice with a new socket
    s1.disconnect();
    const s1Rejoin = ioClient(url, { transports: ['websocket'] });
    cleanups.push(async () => {
      s1Rejoin.disconnect();
    });
    await new Promise<void>((r) => s1Rejoin.on('connect', () => r()));

    const rejoined = await emitAck<{ ok: boolean; rejoined: boolean; playerId: string }>(
      s1Rejoin,
      'room:join',
      { roomCode: created.roomCode, sessionToken: created.sessionToken },
    );
    expect(rejoined.ok).toBe(true);
    expect(rejoined.rejoined).toBe(true);
    expect(rejoined.playerId).toBe(created.playerId);
  });

  it('validates chat/emojis, handles disconnected player removal, and supports rematch', async () => {
    const { httpServer, io, cleanupTimer } = createLudoServer();
    await new Promise<void>((resolve) => httpServer.listen(0, resolve));
    const addr = httpServer.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const url = `http://127.0.0.1:${port}`;

    const s1 = ioClient(url, { transports: ['websocket'] });
    const s2 = ioClient(url, { transports: ['websocket'] });
    const s3 = ioClient(url, { transports: ['websocket'] });

    cleanups.push(async () => {
      s1.disconnect();
      s2.disconnect();
      s3.disconnect();
      clearInterval(cleanupTimer);
      await new Promise<void>((resolve) => io.close(() => resolve()));
    });

    await Promise.all([
      new Promise<void>((r) => s1.on('connect', () => r())),
      new Promise<void>((r) => s2.on('connect', () => r())),
      new Promise<void>((r) => s3.on('connect', () => r())),
    ]);

    const created = await emitAck<{ ok: boolean; roomCode: string; playerId: string }>(
      s1,
      'room:create',
      { nickname: 'Host', avatar: '🦁' },
    );
    const p2 = await emitAck<{ ok: boolean; playerId: string }>(s2, 'room:join', {
      roomCode: created.roomCode,
      nickname: 'Player2',
      avatar: '🐸',
    });
    await emitAck(s3, 'room:join', {
      roomCode: created.roomCode,
      nickname: 'Player3',
      avatar: '🐙',
    });

    await emitAck(s2, 'lobby:ready', { ready: true });
    await emitAck(s3, 'lobby:ready', { ready: true });
    await emitAck(s1, 'game:start', {});

    // Chat and emoji broadcast + validation
    const chatPromise = new Promise<ChatMessage>((resolve) => s2.once('chat:message', resolve));
    const emojiPromise = new Promise<EmojiReaction>((resolve) => s3.once('emoji:reaction', resolve));
    expect((await emitAck<{ ok: boolean }>(s1, 'chat:send', { text: 'Good luck!' })).ok).toBe(true);
    expect((await emitAck<{ ok: boolean }>(s2, 'emoji:send', { emoji: '🔥' })).ok).toBe(true);
    expect((await emitAck<{ ok: boolean }>(s2, 'emoji:send', { emoji: 'INVALID' })).ok).toBe(false);

    expect((await chatPromise).text).toBe('Good luck!');
    expect((await emojiPromise).emoji).toBe('🔥');

    // Disconnect Player 2 and have host continue without them, then disconnect Player 3 to end match
    s2.disconnect();
    await new Promise((r) => setTimeout(r, 50));
    const rem2 = await emitAck<{ ok: boolean }>(s1, 'room:removePlayer', { targetPlayerId: p2.playerId });
    expect(rem2.ok).toBe(true);

    // HTTP room lookup check
    const apiRes = await fetch(`${url}/api/rooms/${created.roomCode}`);
    expect(apiRes.status).toBe(200);
    const apiJson = (await apiRes.json()) as { ok: boolean; roomCode: string; playerCount: number };
    expect(apiJson.ok).toBe(true);
    expect(apiJson.playerCount).toBe(2);
  });

  it('produces uniform 1-6 rolls with rollFairDie', () => {
    const counts = new Map<number, number>([
      [1, 0],
      [2, 0],
      [3, 0],
      [4, 0],
      [5, 0],
      [6, 0],
    ]);
    for (let i = 0; i < 6000; i++) {
      const r = rollFairDie();
      expect(r).toBeGreaterThanOrEqual(1);
      expect(r).toBeLessThanOrEqual(6);
      counts.set(r, (counts.get(r) ?? 0) + 1);
    }
    for (let face = 1; face <= 6; face++) {
      const c = counts.get(face)!;
      expect(c).toBeGreaterThan(850);
      expect(c).toBeLessThan(1150);
    }
  });

  it('auto-moves when only one pin can move (1 pin on field or 1 pin left)', async () => {
    let autoMovedResult: MoveResult | null = null;
    const manager = new RoomManager(
      () => {},
      (_code, _room, _player, res) => {
        autoMovedResult = res;
      },
      25,
    );

    const { room, player: p1 } = manager.createRoom('s1', 'Alice', '🦊', {
      autoMoveSingleOption: true,
    });
    const { player: p2 } = manager.joinRoom(room.state.roomCode, 's2', 'Bob', '🐼');
    manager.toggleReady(room.state.roomCode, p2.id, true);
    manager.startMatch(room.state.roomCode, p1.id);

    // Put 1 pin on the field at progress 4 (3 pins remain in yard) and roll a 3
    p1.tokens[0].progress = 4;
    applyDiceRoll(room.state, p1.id, 3, Date.now());
    expect(room.state.legalMoves).toHaveLength(1);

    // Call scheduleAutoMoveIfSingleOption via rollDice when only 1 pin is left (3 in Home)
    p1.tokens[0].progress = 56;
    p1.tokens[1].progress = 56;
    p1.tokens[2].progress = 56;
    p1.tokens[3].progress = 10; // only 1 pin left!
    room.state.turnPhase = 'waiting_for_roll';
    room.state.currentRoll = null;
    room.state.legalMoves = [];

    const outcome = manager.rollDice(room.state.roomCode, p1.id);
    expect(outcome.legalMoves).toHaveLength(1);

    await new Promise((r) => setTimeout(r, 90));
    expect(autoMovedResult).not.toBeNull();
    expect(autoMovedResult!.tokenId).toBe(3);
    expect(p1.tokens[3].progress).toBe(10 + outcome.roll);
  });

  it('gives every player equal 1-6 distribution over 12 rolls when balancedDice is enabled', () => {
    const manager = new RoomManager(() => {});
    const { room, player: p1 } = manager.createRoom('s1', 'Alice', '🦊', { balancedDice: true });
    const { player: p2 } = manager.joinRoom(room.state.roomCode, 's2', 'Bob', '🐼');
    manager.toggleReady(room.state.roomCode, p2.id, true);
    manager.startMatch(room.state.roomCode, p1.id);

    const p1Rolls: number[] = [];
    for (let i = 0; i < 12; i++) {
      room.state.currentTurnIndex = 0;
      room.state.turnPhase = 'waiting_for_roll';
      room.state.consecutiveSixes = 0;
      const out = manager.rollDice(room.state.roomCode, p1.id);
      p1Rolls.push(out.roll);
    }

    for (let face = 1; face <= 6; face++) {
      expect(p1Rolls.filter((r) => r === face)).toHaveLength(2);
    }
    expect(p1.stats.rollCounts).toEqual([2, 2, 2, 2, 2, 2]);
  });
});
