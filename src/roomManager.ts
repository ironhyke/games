import crypto from 'node:crypto';
import {
  AVATAR_OPTIONS,
  AbilityOutcome,
  COLORS,
  Color,
  DEFAULT_PIN_LOADOUT,
  GameModeId,
  GameState,
  MoveResult,
  PinClass,
  PlayerState,
  PowerUpType,
  RoomConfig,
  WinCondition,
  activatePowerUp,
  appendLog,
  applyDiceRoll,
  applyPinAbility,
  applyTokenMove,
  createEmptyStats,
  createLobbyGameState,
  createTokensForColor,
  getCurrentPlayer,
  getModePreset,
  handleTurnTimeout,
  offerTrade,
  proposeAlliance,
  removePlayerFromMatch,
  respondAlliance,
  respondPlea,
  respondTrade,
  selectMostAdvancedLegalMove,
  selectPinClassesForPlayer,
  sendPlea,
  startGame,
} from './shared/index.js';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ALLOWED_TIMERS = new Set([0, 10, 15, 30, 45, 60]);
const VALID_MODES: ReadonlySet<string> = new Set([
  'classic',
  'classic_plus',
  'total_chaos',
  'betrayal',
  'speed_chaos',
  'custom',
]);
const VALID_WIN_CONDITIONS: ReadonlySet<string> = new Set([
  'classic',
  'points',
  'last_pin_standing',
]);

export interface RoomRecord {
  state: GameState;
  /** playerId -> secret sessionToken (never broadcast to other clients) */
  sessionTokens: Map<string, string>;
  /** socketId -> playerId */
  socketToPlayer: Map<string, string>;
  /** playerId -> socketId */
  playerToSocket: Map<string, string>;
  /** playerId -> remaining shuffled 12-die bag when balancedDice is ON */
  diceBags: Map<string, number[]>;
  lastActivityAt: number;
  turnTimerHandle: NodeJS.Timeout | null;
  autoMoveTimerHandle: NodeJS.Timeout | null;
}

export function sanitizeNickname(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  return cleaned.slice(0, 18);
}

export function sanitizeAvatar(raw: unknown): string {
  if (typeof raw === 'string' && (AVATAR_OPTIONS as readonly string[]).includes(raw)) {
    return raw;
  }
  return AVATAR_OPTIONS[crypto.randomInt(0, AVATAR_OPTIONS.length)];
}

export function sanitizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export function rollFairDie(): number {
  return crypto.randomInt(1, 7);
}

export function pickFairPowerUp(): PowerUpType {
  return crypto.randomInt(0, 2) === 0 ? 'shield' : 'double_step';
}

export class RoomManager {
  private rooms = new Map<string, RoomRecord>();

  constructor(
    private readonly onRoomChanged: (roomCode: string, state: GameState) => void,
    private readonly onAutoMove?: (
      roomCode: string,
      room: RoomRecord,
      player: PlayerState,
      moveResult: MoveResult,
    ) => void,
    private readonly autoMoveDelayMs = 550,
    private readonly onAutoRoll?: (
      roomCode: string,
      player: PlayerState,
      outcome: ReturnType<typeof applyDiceRoll>,
    ) => void,
  ) {}

  generateUniqueRoomCode(): string {
    for (let attempt = 0; attempt < 50; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += ROOM_CODE_ALPHABET[crypto.randomInt(0, ROOM_CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) {
        return code;
      }
    }
    throw new Error('Failed to allocate unique room code');
  }

  getRoom(roomCode: string): RoomRecord | undefined {
    return this.rooms.get(sanitizeRoomCode(roomCode));
  }

  getRoomCount(): number {
    return this.rooms.size;
  }

  createRoom(
    socketId: string,
    nicknameRaw: unknown,
    avatarRaw: unknown,
    configPatch?: Partial<RoomConfig>,
  ): { room: RoomRecord; player: PlayerState; sessionToken: string } {
    const nickname = sanitizeNickname(nicknameRaw) || 'Host';
    const avatar = sanitizeAvatar(avatarRaw);
    const roomCode = this.generateUniqueRoomCode();
    const state = createLobbyGameState(roomCode, this.validateConfigPatch(configPatch));

    const room: RoomRecord = {
      state,
      sessionTokens: new Map(),
      socketToPlayer: new Map(),
      playerToSocket: new Map(),
      diceBags: new Map(),
      lastActivityAt: Date.now(),
      turnTimerHandle: null,
      autoMoveTimerHandle: null,
    };

    const playerId = crypto.randomUUID();
    const sessionToken = crypto.randomUUID();
    const player: PlayerState = {
      id: playerId,
      nickname,
      avatar,
      color: 'red',
      isSpectator: false,
      isHost: true,
      isReady: true,
      connected: true,
      disconnectedAt: null,
      removed: false,
      tokens: createTokensForColor('red', DEFAULT_PIN_LOADOUT, state.config.pinClassesEnabled),
      pinClasses: [...DEFAULT_PIN_LOADOUT],
      powerUps: [],
      bounty: 0,
      stats: createEmptyStats(),
      finishRank: null,
    };

    state.players.push(player);
    room.sessionTokens.set(playerId, sessionToken);
    room.socketToPlayer.set(socketId, playerId);
    room.playerToSocket.set(playerId, socketId);
    this.rooms.set(roomCode, room);

    appendLog(state, {
      type: 'system',
      color: 'red',
      playerName: nickname,
      message: `${nickname} created room ${roomCode}.`,
    });

    return { room, player, sessionToken };
  }

  joinRoom(
    roomCodeRaw: unknown,
    socketId: string,
    nicknameRaw: unknown,
    avatarRaw: unknown,
    options?: { sessionToken?: string; asSpectator?: boolean },
  ): { room: RoomRecord; player: PlayerState; sessionToken: string; rejoined: boolean } {
    const roomCode = sanitizeRoomCode(roomCodeRaw);
    const room = this.rooms.get(roomCode);
    if (!room) {
      throw new Error('Room not found');
    }

    room.lastActivityAt = Date.now();

    // Check session token rejoin first
    if (options?.sessionToken) {
      for (const [existingPlayerId, storedToken] of room.sessionTokens.entries()) {
        if (storedToken === options.sessionToken) {
          const existingPlayer = room.state.players.find((p) => p.id === existingPlayerId);
          if (existingPlayer && !existingPlayer.removed) {
            const oldSocket = room.playerToSocket.get(existingPlayerId);
            if (oldSocket && oldSocket !== socketId) {
              room.socketToPlayer.delete(oldSocket);
            }
            existingPlayer.connected = true;
            existingPlayer.disconnectedAt = null;
            room.socketToPlayer.set(socketId, existingPlayerId);
            room.playerToSocket.set(existingPlayerId, socketId);

            appendLog(room.state, {
              type: 'system',
              color: existingPlayer.color ?? undefined,
              playerName: existingPlayer.nickname,
              message: `${existingPlayer.nickname} reconnected.`,
            });

            this.scheduleTurnTimer(room);
            return { room, player: existingPlayer, sessionToken: storedToken, rejoined: true };
          }
        }
      }
    }

    const nickname = sanitizeNickname(nicknameRaw);
    if (!nickname) {
      throw new Error('Please enter a nickname (1–18 characters)');
    }

    const avatar = sanitizeAvatar(avatarRaw);
    const activePlayers = room.state.players.filter((p) => !p.isSpectator && !p.removed);
    const takenColors = new Set(activePlayers.map((p) => p.color).filter(Boolean));
    const availableColor = COLORS.find((c) => !takenColors.has(c)) ?? null;

    const wantsSpectator =
      Boolean(options?.asSpectator) || room.state.phase !== 'lobby' || availableColor === null;

    const playerId = crypto.randomUUID();
    const sessionToken = crypto.randomUUID();
    const assignedColor: Color | null = wantsSpectator ? null : availableColor;

    const player: PlayerState = {
      id: playerId,
      nickname,
      avatar,
      color: assignedColor,
      isSpectator: wantsSpectator,
      isHost: room.state.players.filter((p) => !p.removed).length === 0,
      isReady: !wantsSpectator && false,
      connected: true,
      disconnectedAt: null,
      removed: false,
      tokens: assignedColor
        ? createTokensForColor(assignedColor, DEFAULT_PIN_LOADOUT, room.state.config.pinClassesEnabled)
        : [],
      pinClasses: [...DEFAULT_PIN_LOADOUT],
      powerUps: [],
      bounty: 0,
      stats: createEmptyStats(),
      finishRank: null,
    };

    room.state.players.push(player);
    room.sessionTokens.set(playerId, sessionToken);
    room.socketToPlayer.set(socketId, playerId);
    room.playerToSocket.set(playerId, socketId);

    appendLog(room.state, {
      type: 'system',
      color: assignedColor ?? undefined,
      playerName: nickname,
      message: wantsSpectator
        ? `${nickname} joined as a spectator.`
        : `${nickname} joined the lobby.`,
    });

    return { room, player, sessionToken, rejoined: false };
  }

  selectColor(roomCode: string, playerId: string, color: Color | null): void {
    const room = this.requireRoom(roomCode);
    if (room.state.phase !== 'lobby') throw new Error('Cannot change color after game starts');

    const player = this.requirePlayer(room, playerId);

    if (color === null) {
      // Switch to spectator
      player.isSpectator = true;
      player.color = null;
      player.isReady = false;
      player.tokens = [];
      return;
    }

    if (!COLORS.includes(color)) throw new Error('Invalid color');

    const takenByOther = room.state.players.some(
      (p) => p.id !== playerId && !p.removed && !p.isSpectator && p.color === color,
    );
    if (takenByOther) throw new Error('Color is already taken');

    player.isSpectator = false;
    player.color = color;
    player.tokens = createTokensForColor(
      color,
      player.pinClasses,
      room.state.config.pinClassesEnabled,
    );
    if (player.isHost) player.isReady = true;
  }

  selectPinClasses(roomCode: string, playerId: string, classes: PinClass[]): void {
    const room = this.requireRoom(roomCode);
    selectPinClassesForPlayer(room.state, playerId, classes);
    const player = this.requirePlayer(room, playerId);
    if (player.color) {
      player.tokens = createTokensForColor(
        player.color,
        player.pinClasses,
        room.state.config.pinClassesEnabled,
      );
    }
    room.lastActivityAt = Date.now();
  }

  toggleReady(roomCode: string, playerId: string, ready?: boolean): void {
    const room = this.requireRoom(roomCode);
    if (room.state.phase !== 'lobby') throw new Error('Game already started');
    const player = this.requirePlayer(room, playerId);
    if (player.isSpectator) throw new Error('Spectators cannot ready up');
    player.isReady = typeof ready === 'boolean' ? ready : !player.isReady;
  }

  updateConfig(roomCode: string, playerId: string, patch: Partial<RoomConfig>): void {
    const room = this.requireRoom(roomCode);
    if (room.state.phase !== 'lobby') throw new Error('Settings can only be changed in the lobby');
    const player = this.requirePlayer(room, playerId);
    if (!player.isHost) throw new Error('Only the host can change room settings');

    const validated = this.validateConfigPatch(patch);
    room.state.config = { ...room.state.config, ...validated };
    room.lastActivityAt = Date.now();
  }

  startMatch(roomCode: string, playerId: string): void {
    const room = this.requireRoom(roomCode);
    if (room.state.phase !== 'lobby') throw new Error('Match already started');
    const host = this.requirePlayer(room, playerId);
    if (!host.isHost) throw new Error('Only the host can start the match');

    const activePlayers = room.state.players.filter((p) => !p.isSpectator && !p.removed && p.connected);
    if (activePlayers.length < 2) {
      throw new Error('Need at least 2 connected players to start');
    }

    const unready = activePlayers.filter((p) => !p.isHost && !p.isReady);
    if (unready.length > 0) {
      throw new Error(`Waiting for ${unready.map((p) => p.nickname).join(', ')} to ready up`);
    }

    room.diceBags.clear();
    startGame(room.state, Date.now());
    room.lastActivityAt = Date.now();
    this.scheduleTurnTimer(room);
  }

  private drawDieForPlayer(room: RoomRecord, playerId: string): number {
    if (!room.state.config.balancedDice) {
      return rollFairDie();
    }
    let bag = room.diceBags.get(playerId);
    if (!bag || bag.length === 0) {
      bag = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6];
      for (let i = bag.length - 1; i > 0; i--) {
        const j = crypto.randomInt(0, i + 1);
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      room.diceBags.set(playerId, bag);
    }
    return bag.pop()!;
  }

  rollDice(
    roomCode: string,
    playerId: string,
    options?: { forceAutoMoveMostAdvanced?: boolean },
  ): ReturnType<typeof applyDiceRoll> {
    const room = this.requireRoom(roomCode);
    this.clearAutoMoveTimer(room);
    const roll = this.drawDieForPlayer(room, playerId);
    const outcome = applyDiceRoll(room.state, playerId, roll, Date.now());
    room.lastActivityAt = Date.now();
    this.scheduleTurnTimer(room);
    if (options?.forceAutoMoveMostAdvanced) {
      this.scheduleTimeoutAutoMove(room, playerId);
    } else {
      this.scheduleAutoMoveIfSingleOption(room, playerId);
    }
    return outcome;
  }

  moveToken(roomCode: string, playerId: string, tokenId: number) {
    const room = this.requireRoom(roomCode);
    this.clearAutoMoveTimer(room);
    const res = applyTokenMove(room.state, playerId, tokenId, pickFairPowerUp, Date.now());
    room.lastActivityAt = Date.now();
    this.scheduleTurnTimer(room);
    return res;
  }

  usePowerUp(roomCode: string, playerId: string, powerUp: PowerUpType): void {
    const room = this.requireRoom(roomCode);
    this.clearAutoMoveTimer(room);
    activatePowerUp(room.state, playerId, powerUp);
    room.lastActivityAt = Date.now();
  }

  usePinAbility(
    roomCode: string,
    playerId: string,
    tokenId: number,
    targetColor?: Color,
    targetTokenId?: number,
  ): AbilityOutcome {
    const room = this.requireRoom(roomCode);
    this.clearAutoMoveTimer(room);
    const outcome = applyPinAbility(room.state, playerId, tokenId, targetColor, targetTokenId);
    room.lastActivityAt = Date.now();
    this.scheduleTurnTimer(room);
    return outcome;
  }

  proposeAlliance(roomCode: string, playerId: string, targetPlayerId: string): void {
    const room = this.requireRoom(roomCode);
    proposeAlliance(room.state, playerId, targetPlayerId);
    room.lastActivityAt = Date.now();
  }

  respondAlliance(roomCode: string, playerId: string, offerId: string, accept: boolean): void {
    const room = this.requireRoom(roomCode);
    respondAlliance(room.state, playerId, offerId, accept);
    room.lastActivityAt = Date.now();
  }

  offerTrade(
    roomCode: string,
    playerId: string,
    targetPlayerId: string,
    offerPowerUp: PowerUpType | null,
    requestPowerUp: PowerUpType | null,
    offerPoints: number,
  ): void {
    const room = this.requireRoom(roomCode);
    offerTrade(room.state, playerId, targetPlayerId, offerPowerUp, requestPowerUp, offerPoints);
    room.lastActivityAt = Date.now();
  }

  respondTrade(roomCode: string, playerId: string, tradeId: string, accept: boolean): void {
    const room = this.requireRoom(roomCode);
    respondTrade(room.state, playerId, tradeId, accept);
    room.lastActivityAt = Date.now();
    this.scheduleTurnTimer(room);
  }

  sendPlea(roomCode: string, playerId: string, targetPlayerId: string, message: string): void {
    const room = this.requireRoom(roomCode);
    sendPlea(room.state, playerId, targetPlayerId, message);
    room.lastActivityAt = Date.now();
  }

  respondPlea(roomCode: string, playerId: string, pleaId: string, grantMercy: boolean): void {
    const room = this.requireRoom(roomCode);
    respondPlea(room.state, playerId, pleaId, grantMercy);
    room.lastActivityAt = Date.now();
    this.scheduleTurnTimer(room);
  }

  uploadLobbyMeme(roomCode: string, playerId: string, titleRaw: unknown, dataUrlRaw: unknown): void {
    const room = this.requireRoom(roomCode);
    if (room.state.phase !== 'lobby') {
      throw new Error('Custom memes can only be uploaded in the lobby');
    }
    const player = this.requirePlayer(room, playerId);
    if (typeof dataUrlRaw !== 'string' || !/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrlRaw)) {
      throw new Error('Only PNG, JPEG, GIF, or WebP images are supported');
    }
    if (dataUrlRaw.length > 280_000) {
      throw new Error('Meme image must be under 200 KB');
    }
    const title =
      typeof titleRaw === 'string'
        ? titleRaw.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 32) || 'Custom Meme'
        : 'Custom Meme';

    // Replace existing meme uploaded by this player (max 1 per player)
    room.state.uploadedMemes = room.state.uploadedMemes.filter((m) => m.uploaderId !== playerId);
    if (room.state.uploadedMemes.length >= 8) {
      throw new Error('Room custom meme limit reached (8)');
    }
    room.state.uploadedMemes.push({
      id: crypto.randomUUID(),
      uploaderId: player.id,
      uploaderName: player.nickname,
      title,
      dataUrl: dataUrlRaw,
    });
    room.lastActivityAt = Date.now();
  }

  removePlayer(roomCode: string, requesterId: string, targetPlayerId: string): void {
    const room = this.requireRoom(roomCode);
    const requester = this.requirePlayer(room, requesterId);
    if (!requester.isHost) {
      throw new Error('Only the host can continue without a disconnected player');
    }
    const target = this.requirePlayer(room, targetPlayerId);
    if (target.id === requester.id) throw new Error('Cannot remove yourself');
    if (target.connected) throw new Error('Player is currently connected');

    this.clearAutoMoveTimer(room);
    if (room.state.phase === 'lobby') {
      target.removed = true;
      room.state.players = room.state.players.filter((p) => p.id !== targetPlayerId);
    } else {
      removePlayerFromMatch(room.state, targetPlayerId, Date.now());
    }
    room.lastActivityAt = Date.now();
    this.scheduleTurnTimer(room);
  }

  rematch(roomCode: string, playerId: string, toLobby = false): void {
    const room = this.requireRoom(roomCode);
    const player = this.requirePlayer(room, playerId);
    if (!player.isHost) throw new Error('Only the host can trigger a rematch');
    if (room.state.phase !== 'finished') throw new Error('Match is not finished yet');

    this.clearTurnTimer(room);
    this.clearAutoMoveTimer(room);
    room.diceBags.clear();

    // Filter out removed players and reset tokens/stats
    room.state.players = room.state.players.filter((p) => !p.removed);
    for (const p of room.state.players) {
      p.finishRank = null;
      p.powerUps = [];
      p.bounty = 0;
      p.stats = createEmptyStats();
      p.tokens = p.color
        ? createTokensForColor(p.color, p.pinClasses, room.state.config.pinClassesEnabled)
        : [];
      p.isReady = p.isHost || p.connected;
    }

    if (toLobby) {
      room.state.phase = 'lobby';
      room.state.turnOrder = [];
      room.state.rankings = [];
      room.state.lastMove = null;
      room.state.legalMoves = [];
      room.state.currentRoll = null;
      room.state.lastRoll = null;
      room.state.turnDeadlineAt = null;
      room.state.orbs = [];
      room.state.chaosTiles = [];
      room.state.stormWarnings = [];
      room.state.stormStrikes = [];
      room.state.alliances = [];
      room.state.allianceOffers = [];
      room.state.tradeOffers = [];
      room.state.pleaRequests = [];
      room.state.lastChaosEffect = null;
      room.state.bestMoment = null;
      appendLog(room.state, {
        type: 'system',
        message: 'Returned to lobby for next match.',
      });
    } else {
      startGame(room.state, Date.now());
      this.scheduleTurnTimer(room);
    }
    room.lastActivityAt = Date.now();
  }

  handleDisconnect(socketId: string): { roomCode: string; room: RoomRecord } | null {
    for (const [roomCode, room] of this.rooms.entries()) {
      const playerId = room.socketToPlayer.get(socketId);
      if (!playerId) continue;

      room.socketToPlayer.delete(socketId);
      if (room.playerToSocket.get(playerId) === socketId) {
        room.playerToSocket.delete(playerId);
      }

      const player = room.state.players.find((p) => p.id === playerId);
      if (player) {
        player.connected = false;
        player.disconnectedAt = Date.now();

        if (room.state.phase === 'lobby' && player.isSpectator) {
          room.state.players = room.state.players.filter((p) => p.id !== playerId);
        } else {
          appendLog(room.state, {
            type: 'system',
            color: player.color ?? undefined,
            playerName: player.nickname,
            message: `${player.nickname} disconnected.`,
          });
        }

        // Promote host if needed
        if (player.isHost) {
          const nextHost = room.state.players.find(
            (p) => p.id !== playerId && p.connected && !p.removed && !p.isSpectator,
          ) ?? room.state.players.find((p) => p.id !== playerId && p.connected && !p.removed);

          if (nextHost) {
            player.isHost = false;
            nextHost.isHost = true;
            nextHost.isReady = true;
            appendLog(room.state, {
              type: 'system',
              color: nextHost.color ?? undefined,
              playerName: nextHost.nickname,
              message: `${nextHost.nickname} is now the room host.`,
            });
          }
        }

        this.scheduleTurnTimer(room);
      }

      return { roomCode, room };
    }
    return null;
  }

  getPlayerContextBySocket(socketId: string): { roomCode: string; room: RoomRecord; player: PlayerState } | null {
    for (const [roomCode, room] of this.rooms.entries()) {
      const playerId = room.socketToPlayer.get(socketId);
      if (!playerId) continue;
      const player = room.state.players.find((p) => p.id === playerId && !p.removed);
      if (!player) continue;
      return { roomCode, room, player };
    }
    return null;
  }

  cleanupStaleRooms(maxIdleMs = 30 * 60 * 1000): number {
    const now = Date.now();
    let removed = 0;
    for (const [code, room] of this.rooms.entries()) {
      const anyConnected = room.state.players.some((p) => p.connected);
      if (!anyConnected && now - room.lastActivityAt > maxIdleMs) {
        this.clearTurnTimer(room);
    this.clearAutoMoveTimer(room);
    room.diceBags.clear();
        this.rooms.delete(code);
        removed += 1;
      }
    }
    return removed;
  }

  private scheduleTurnTimer(room: RoomRecord): void {
    this.clearTurnTimer(room);
    this.clearAutoMoveTimer(room);
    if (room.state.phase !== 'playing') return;

    const current = getCurrentPlayer(room.state);
    if (!current) return;

    const baseSeconds = room.state.config.turnTimerSeconds;
    // If current player is disconnected, give a short 10s reconnect grace before auto-skipping
    const effectiveSeconds = !current.connected
      ? Math.min(baseSeconds > 0 ? baseSeconds : 10, 10)
      : baseSeconds;

    if (effectiveSeconds <= 0) {
      room.state.turnDeadlineAt = null;
      return;
    }

    const now = Date.now();
    const targetDeadline = now + effectiveSeconds * 1000;
    // Only shorten deadline if disconnected, otherwise keep existing turnDeadlineAt if valid
    if (!current.connected || !room.state.turnDeadlineAt || room.state.turnDeadlineAt < now) {
      room.state.turnDeadlineAt = targetDeadline;
    }

    const delayMs = Math.max(250, room.state.turnDeadlineAt - now);
    room.turnTimerHandle = setTimeout(() => {
      if (room.state.phase !== 'playing') return;
      this.clearAutoMoveTimer(room);

      const timedOutPlayer = getCurrentPlayer(room.state);
      if (!timedOutPlayer) {
        handleTurnTimeout(room.state, Date.now());
        this.scheduleTurnTimer(room);
        this.onRoomChanged(room.state.roomCode, room.state);
        return;
      }

      if (room.state.turnPhase === 'waiting_for_roll') {
        timedOutPlayer.stats.skippedTurns += 1;
        appendLog(room.state, {
          type: 'skip',
          color: timedOutPlayer.color ?? undefined,
          playerName: timedOutPlayer.nickname,
          message: `${timedOutPlayer.nickname} ran out of time — auto-rolling dice!`,
        });
        const outcome = this.rollDice(room.state.roomCode, timedOutPlayer.id, {
          forceAutoMoveMostAdvanced: true,
        });
        this.onAutoRoll?.(room.state.roomCode, timedOutPlayer, outcome);
        this.onRoomChanged(room.state.roomCode, room.state);
        return;
      }

      if (room.state.turnPhase === 'waiting_for_move') {
        const bestMove = selectMostAdvancedLegalMove(room.state.legalMoves);
        if (bestMove) {
          timedOutPlayer.stats.skippedTurns += 1;
          appendLog(room.state, {
            type: 'skip',
            color: timedOutPlayer.color ?? undefined,
            playerName: timedOutPlayer.nickname,
            message: `${timedOutPlayer.nickname} ran out of time — auto-moving most advanced pin.`,
          });
          const moveResult = this.moveToken(
            room.state.roomCode,
            timedOutPlayer.id,
            bestMove.tokenId,
          );
          if (this.onAutoMove) {
            this.onAutoMove(room.state.roomCode, room, timedOutPlayer, moveResult);
          } else {
            this.onRoomChanged(room.state.roomCode, room.state);
          }
          return;
        }
      }

      handleTurnTimeout(room.state, Date.now());
      this.scheduleTurnTimer(room);
      this.onRoomChanged(room.state.roomCode, room.state);
    }, delayMs);
  }

  private scheduleTimeoutAutoMove(room: RoomRecord, playerId: string): void {
    this.clearAutoMoveTimer(room);
    if (room.state.phase !== 'playing' || room.state.turnPhase !== 'waiting_for_move') return;
    const bestMove = selectMostAdvancedLegalMove(room.state.legalMoves);
    if (!bestMove) return;

    const targetTokenId = bestMove.tokenId;
    room.autoMoveTimerHandle = setTimeout(() => {
      room.autoMoveTimerHandle = null;
      if (room.state.phase !== 'playing' || room.state.turnPhase !== 'waiting_for_move') return;
      const active = getCurrentPlayer(room.state);
      if (!active || active.id !== playerId) return;
      const moveResult = this.moveToken(room.state.roomCode, playerId, targetTokenId);
      if (this.onAutoMove) {
        this.onAutoMove(room.state.roomCode, room, active, moveResult);
      } else {
        this.onRoomChanged(room.state.roomCode, room.state);
      }
    }, this.autoMoveDelayMs);
  }

  private scheduleAutoMoveIfSingleOption(room: RoomRecord, playerId: string): void {
    this.clearAutoMoveTimer(room);
    if (!room.state.config.autoMoveSingleOption) return;
    if (room.state.phase !== 'playing' || room.state.turnPhase !== 'waiting_for_move') return;
    if (room.state.legalMoves.length !== 1) return;

    const current = getCurrentPlayer(room.state);
    if (!current || current.id !== playerId) return;

    // Keep player's manual choice if they hold an unused power-up they might activate before moving
    if (
      room.state.config.powerUpsEnabled &&
      current.powerUps.length > 0 &&
      !room.state.activeDoubleStep &&
      !room.state.pendingShield
    ) {
      return;
    }

    const onlyTokenId = room.state.legalMoves[0].tokenId;
    room.autoMoveTimerHandle = setTimeout(() => {
      room.autoMoveTimerHandle = null;
      if (room.state.phase !== 'playing' || room.state.turnPhase !== 'waiting_for_move') return;
      const active = getCurrentPlayer(room.state);
      if (!active || active.id !== playerId) return;
      if (room.state.legalMoves.length !== 1 || room.state.legalMoves[0].tokenId !== onlyTokenId) return;

      const moveResult = this.moveToken(room.state.roomCode, playerId, onlyTokenId);
      if (this.onAutoMove) {
        this.onAutoMove(room.state.roomCode, room, active, moveResult);
      } else {
        this.onRoomChanged(room.state.roomCode, room.state);
      }
    }, this.autoMoveDelayMs);
  }

  private clearAutoMoveTimer(room: RoomRecord): void {
    if (room.autoMoveTimerHandle) {
      clearTimeout(room.autoMoveTimerHandle);
      room.autoMoveTimerHandle = null;
    }
  }

  private clearTurnTimer(room: RoomRecord): void {
    if (room.turnTimerHandle) {
      clearTimeout(room.turnTimerHandle);
      room.turnTimerHandle = null;
    }
  }

  private validateConfigPatch(patch?: Partial<RoomConfig>): Partial<RoomConfig> {
    if (!patch || typeof patch !== 'object') return {};
    const out: Partial<RoomConfig> = {};

    if (typeof patch.mode === 'string' && VALID_MODES.has(patch.mode)) {
      const mode = patch.mode as GameModeId;
      out.mode = mode;
      if (mode !== 'custom') {
        Object.assign(out, getModePreset(mode));
      }
    }
    if (typeof patch.winCondition === 'string' && VALID_WIN_CONDITIONS.has(patch.winCondition)) {
      out.winCondition = patch.winCondition as WinCondition;
    }
    if (typeof patch.turnTimerSeconds === 'number' && ALLOWED_TIMERS.has(patch.turnTimerSeconds)) {
      out.turnTimerSeconds = patch.turnTimerSeconds;
    }
    const boolKeys: Array<keyof RoomConfig> = [
      'blockRule',
      'bonusRollOnCaptureOrHome',
      'continueAfterFirstWin',
      'powerUpsEnabled',
      'autoMoveSingleOption',
      'balancedDice',
      'memesEnabled',
      'memeOnFirstHome',
      'memeShowLoserReaction',
      'pinClassesEnabled',
      'alliancesEnabled',
      'bountiesEnabled',
      'tradeEnabled',
      'pleadEnabled',
      'chaosTilesEnabled',
      'stormEnabled',
      'portalsEnabled',
      'catchUpLootEnabled',
      'shortTrackEnabled',
    ];
    for (const key of boolKeys) {
      const val = patch[key];
      if (typeof val === 'boolean') {
        (out as Record<string, unknown>)[key] = val;
      }
    }
    return out;
  }

  private requireRoom(roomCode: string): RoomRecord {
    const room = this.rooms.get(sanitizeRoomCode(roomCode));
    if (!room) throw new Error('Room not found');
    return room;
  }

  private requirePlayer(room: RoomRecord, playerId: string): PlayerState {
    const p = room.state.players.find((pl) => pl.id === playerId && !pl.removed);
    if (!p) throw new Error('Player not found in room');
    return p;
  }
}
