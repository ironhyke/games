import {
  FINISHED_PROGRESS,
  POWERUP_SPAWN_INDICES,
  isSafeTrackIndex,
  progressToTrackIndex,
} from './board.js';
import {
  DEFAULT_CHAOS_CONFIG,
  applyChaosLandingEffects,
  awardCapturePointsAndBounty,
  checkNonClassicWinConditions,
  createInitialChaosTiles,
  handleAllianceBreakOnAttack,
  processTurnStartChaosEvents,
} from './chaos.js';
import {
  BoardOrb,
  COLORS,
  Color,
  DEFAULT_PIN_LOADOUT,
  DEFAULT_ROOM_CONFIG,
  GameLogEntry,
  GameState,
  LegalMove,
  MoveResult,
  PinClass,
  PlayerState,
  PlayerStats,
  PowerUpType,
  RoomConfig,
  TokenState,
} from './types.js';

let logCounter = 0;
function makeId(prefix: string): string {
  logCounter = (logCounter + 1) % 1_000_000;
  return `${prefix}-${Date.now()}-${logCounter}`;
}

export function createEmptyStats(): PlayerStats {
  return {
    rolls: 0,
    sixes: 0,
    rollCounts: [0, 0, 0, 0, 0, 0],
    captures: 0,
    capturedCount: 0,
    tokensHome: 0,
    powerUpsCollected: 0,
    powerUpsUsed: 0,
    consecutiveSixesForfeits: 0,
    skippedTurns: 0,
    points: 0,
    snipes: 0,
    betrayals: 0,
    merciesGranted: 0,
    bombsHit: 0,
    portalsUsed: 0,
    bountiesClaimed: 0,
    catchUpLootReceived: 0,
  };
}

export function createTokensForColor(
  color: Color,
  pinClasses: PinClass[] = [...DEFAULT_PIN_LOADOUT],
  pinClassesEnabled = false,
): TokenState[] {
  return [0, 1, 2, 3].map((id) => {
    const cls: PinClass = pinClassesEnabled ? pinClasses[id] ?? 'standard' : 'standard';
    const maxUses = DEFAULT_CHAOS_CONFIG.classes[cls]?.maxUses ?? 0;
    return {
      id,
      color,
      progress: -1,
      shieldedUntilTurn: null,
      pinClass: cls,
      abilityUsesLeft: maxUses,
      abilityCooldownUntilTurn: 0,
      eliminated: false,
    };
  });
}

export function createInitialOrbs(enabled: boolean): BoardOrb[] {
  if (!enabled) return [];
  return POWERUP_SPAWN_INDICES.map((trackIndex) => ({
    trackIndex,
    active: true,
    respawnAtTurn: null,
  }));
}

export function createLobbyGameState(roomCode: string, config?: Partial<RoomConfig>): GameState {
  return {
    roomCode,
    phase: 'lobby',
    config: { ...DEFAULT_ROOM_CONFIG, ...config },
    players: [],
    turnOrder: [],
    currentTurnIndex: 0,
    turnPhase: 'waiting_for_roll',
    currentRoll: null,
    lastRoll: null,
    consecutiveSixes: 0,
    activeDoubleStep: false,
    pendingShield: false,
    turnCount: 0,
    turnStartedAt: null,
    turnDeadlineAt: null,
    orbs: [],
    rankings: [],
    logs: [],
    legalMoves: [],
    lastMove: null,
    uploadedMemes: [],
    chaosTiles: [],
    stormWarnings: [],
    stormStrikes: [],
    alliances: [],
    allianceOffers: [],
    tradeOffers: [],
    pleaRequests: [],
    lastChaosEffect: null,
    bestMoment: null,
  };
}

export function appendLog(
  state: GameState,
  entry: Omit<GameLogEntry, 'id' | 'timestamp'>,
): void {
  state.logs.push({
    ...entry,
    id: makeId('log'),
    timestamp: Date.now(),
  });
  if (state.logs.length > 150) {
    state.logs.splice(0, state.logs.length - 150);
  }
}

export function getActivePlayersInOrder(state: GameState): PlayerState[] {
  return state.turnOrder
    .map((c) => state.players.find((p) => p.color === c && !p.isSpectator && !p.removed))
    .filter((p): p is PlayerState => Boolean(p));
}

export function getCurrentPlayer(state: GameState): PlayerState | null {
  if (state.phase !== 'playing' || state.turnOrder.length === 0) return null;
  const color = state.turnOrder[state.currentTurnIndex];
  return state.players.find((p) => p.color === color && !p.isSpectator && !p.removed) ?? null;
}

export function isTokenShielded(token: TokenState, turnCount: number): boolean {
  return token.shieldedUntilTurn !== null && turnCount < token.shieldedUntilTurn;
}

/**
 * Returns a Set of global track indices occupied by an opponent block (2+ tokens of the same opponent color).
 */
export function getOpponentBlockTrackIndices(state: GameState, moverColor: Color): Set<number> {
  const blocked = new Set<number>();
  if (!state.config.blockRule) return blocked;

  for (const player of state.players) {
    if (player.isSpectator || player.removed || !player.color || player.color === moverColor) {
      continue;
    }
    const counts = new Map<number, number>();
    for (const token of player.tokens) {
      const idx = progressToTrackIndex(player.color, token.progress);
      if (idx !== null) {
        counts.set(idx, (counts.get(idx) ?? 0) + 1);
      }
    }
    for (const [idx, count] of counts.entries()) {
      if (count >= 2) {
        blocked.add(idx);
      }
    }
  }
  return blocked;
}

export function advanceStepProgress(progress: number, shortTrackEnabled = false): number {
  if (shortTrackEnabled && progress === DEFAULT_CHAOS_CONFIG.shortTrackTurnStep) {
    return 51;
  }
  return progress + 1;
}

export function computePathProgresses(
  fromProgress: number,
  roll: number,
  doubleStep: boolean,
  shortTrackEnabled = false,
): number[] | null {
  if (fromProgress === FINISHED_PROGRESS) return null;

  if (fromProgress < 0) {
    if (roll !== 6) return null;
    return doubleStep ? null : [0];
  }

  const steps = doubleStep ? roll * 2 : roll;
  const path: number[] = [];
  let cur = fromProgress;
  for (let i = 0; i < steps; i++) {
    cur = advanceStepProgress(cur, shortTrackEnabled);
    if (cur > FINISHED_PROGRESS) return null;
    path.push(cur);
  }
  return path;
}

export function computeTargetProgress(
  fromProgress: number,
  roll: number,
  doubleStep: boolean,
  shortTrackEnabled = false,
): number | null {
  const path = computePathProgresses(fromProgress, roll, doubleStep, shortTrackEnabled);
  return path && path.length > 0 ? path[path.length - 1] : null;
}

/**
 * Computes all legal moves for a player given a roll and whether Double Step is active.
 */
export function getLegalMoves(
  state: GameState,
  player: PlayerState,
  roll: number,
  doubleStep = false,
): LegalMove[] {
  if (!player.color || player.isSpectator || player.removed || player.finishRank !== null) {
    return [];
  }

  const color = player.color;
  const opponentBlocks = getOpponentBlockTrackIndices(state, color);
  const moves: LegalMove[] = [];

  for (const token of player.tokens) {
    if (token.eliminated) continue;
    const path = computePathProgresses(
      token.progress,
      roll,
      doubleStep,
      state.config.shortTrackEnabled,
    );
    if (!path || path.length === 0) continue;
    const toProgress = path[path.length - 1];

    // Check block rule: cannot pass through or land on an opponent block on the outer track
    if (state.config.blockRule && opponentBlocks.size > 0) {
      let blocked = false;
      for (const p of path) {
        if (p <= 50) {
          const idx = progressToTrackIndex(color, p);
          if (idx !== null && opponentBlocks.has(idx)) {
            blocked = true;
            break;
          }
        }
      }
      if (blocked) continue;
    }

    const destTrackIdx = progressToTrackIndex(color, toProgress);
    const willCapture: Array<{ color: Color; tokenId: number }> = [];

    if (destTrackIdx !== null && !isSafeTrackIndex(destTrackIdx)) {
      for (const opp of state.players) {
        if (opp.isSpectator || opp.removed || !opp.color || opp.color === color) continue;
        for (const oppToken of opp.tokens) {
          if (oppToken.eliminated) continue;
          const oppIdx = progressToTrackIndex(opp.color, oppToken.progress);
          if (oppIdx === destTrackIdx && !isTokenShielded(oppToken, state.turnCount)) {
            willCapture.push({ color: opp.color, tokenId: oppToken.id });
          }
        }
      }
    }

    const willCollectOrb =
      destTrackIdx !== null &&
      state.config.powerUpsEnabled &&
      state.orbs.some((o) => o.active && o.trackIndex === destTrackIdx);

    moves.push({
      tokenId: token.id,
      fromProgress: token.progress,
      toProgress,
      willCapture,
      willReachHome: toProgress === FINISHED_PROGRESS,
      willCollectOrb,
    });
  }

  return moves;
}

export function startGame(state: GameState, now = Date.now()): void {
  const activeColors = COLORS.filter((c) =>
    state.players.some((p) => p.color === c && !p.isSpectator && !p.removed),
  );
  if (activeColors.length < 2) {
    throw new Error('At least 2 players are required to start');
  }

  state.phase = 'playing';
  state.turnOrder = activeColors;
  state.currentTurnIndex = 0;
  state.turnPhase = 'waiting_for_roll';
  state.currentRoll = null;
  state.lastRoll = null;
  state.consecutiveSixes = 0;
  state.activeDoubleStep = false;
  state.pendingShield = false;
  state.turnCount = 1;
  state.rankings = [];
  state.lastMove = null;
  state.legalMoves = [];
  state.logs = [];
  state.orbs = createInitialOrbs(state.config.powerUpsEnabled);
  state.chaosTiles = createInitialChaosTiles(state.config.chaosTilesEnabled);
  state.stormWarnings = [];
  state.stormStrikes = [];
  state.alliances = [];
  state.allianceOffers = [];
  state.tradeOffers = [];
  state.pleaRequests = [];
  state.lastChaosEffect = null;
  state.bestMoment = null;

  for (const player of state.players) {
    player.finishRank = null;
    player.powerUps = [];
    player.bounty = 0;
    player.stats = createEmptyStats();
    player.tokens = player.color
      ? createTokensForColor(player.color, player.pinClasses, state.config.pinClassesEnabled)
      : [];
  }

  setTurnDeadline(state, now);
  const first = getCurrentPlayer(state);
  appendLog(state, {
    type: 'system',
    color: first?.color ?? undefined,
    playerName: first?.nickname,
    message: `Match started! ${first?.nickname ?? 'First player'} rolls first.`,
  });
}

export function setTurnDeadline(state: GameState, now = Date.now()): void {
  state.turnStartedAt = now;
  state.turnDeadlineAt =
    state.config.turnTimerSeconds > 0 ? now + state.config.turnTimerSeconds * 1000 : null;
}

function clearExpiredShieldsForPlayer(player: PlayerState, turnCount: number): void {
  for (const token of player.tokens) {
    if (token.shieldedUntilTurn !== null && turnCount >= token.shieldedUntilTurn) {
      token.shieldedUntilTurn = null;
    }
  }
}

export function advanceTurn(
  state: GameState,
  now = Date.now(),
  randomIndexPicker?: (max: number) => number,
  randomPowerUpPicker?: () => PowerUpType,
): void {
  if (state.phase !== 'playing') return;

  const unfinished = state.turnOrder.filter((color) => {
    const p = state.players.find((pl) => pl.color === color && !pl.isSpectator && !pl.removed);
    return p && p.finishRank === null;
  });

  if (unfinished.length === 0 || (!state.config.continueAfterFirstWin && state.rankings.length >= 1) || unfinished.length === 1 && state.rankings.length >= 1) {
    // If only 1 player remains unfinished after others finished, assign them final rank and end game
    if (unfinished.length === 1 && state.rankings.length >= 1) {
      const lastPlayer = state.players.find((p) => p.color === unfinished[0]);
      if (lastPlayer && lastPlayer.finishRank === null) {
        lastPlayer.finishRank = state.rankings.length + 1;
        state.rankings.push(unfinished[0]);
      }
    }
    state.phase = 'finished';
    state.turnDeadlineAt = null;
    state.legalMoves = [];
    state.currentRoll = null;
    return;
  }

  const total = state.turnOrder.length;
  for (let step = 1; step <= total; step++) {
    const nextIdx = (state.currentTurnIndex + step) % total;
    const nextColor = state.turnOrder[nextIdx];
    const nextPlayer = state.players.find(
      (p) => p.color === nextColor && !p.isSpectator && !p.removed && p.finishRank === null,
    );
    if (nextPlayer) {
      state.currentTurnIndex = nextIdx;
      break;
    }
  }

  state.turnCount += 1;
  state.turnPhase = 'waiting_for_roll';
  state.currentRoll = null;
  state.consecutiveSixes = 0;
  state.activeDoubleStep = false;
  state.pendingShield = false;
  state.legalMoves = [];
  setTurnDeadline(state, now);

  // Respawn orbs if due
  for (const orb of state.orbs) {
    if (!orb.active && orb.respawnAtTurn !== null && state.turnCount >= orb.respawnAtTurn) {
      orb.active = true;
      orb.respawnAtTurn = null;
    }
  }

  const current = getCurrentPlayer(state);
  if (current) {
    clearExpiredShieldsForPlayer(current, state.turnCount);
  }

  processTurnStartChaosEvents(
    state,
    randomIndexPicker ?? ((max) => Math.floor(Math.random() * max)),
    randomPowerUpPicker ?? (() => 'shield'),
  );
}

export interface RollOutcome {
  roll: number;
  forfeitedThreeSixes: boolean;
  autoSkipped: boolean;
  legalMoves: LegalMove[];
}

/**
 * Applies a server-generated fair roll (1..6) for the current player.
 */
export function applyDiceRoll(state: GameState, playerId: string, roll: number, now = Date.now()): RollOutcome {
  if (state.phase !== 'playing') {
    throw new Error('Game is not active');
  }
  if (state.turnPhase !== 'waiting_for_roll') {
    throw new Error('Already rolled this turn');
  }
  const player = getCurrentPlayer(state);
  if (!player || player.id !== playerId) {
    throw new Error('Not your turn');
  }
  if (!Number.isInteger(roll) || roll < 1 || roll > 6) {
    throw new Error('Invalid dice roll');
  }

  player.stats.rolls += 1;
  player.stats.rollCounts[roll - 1] = (player.stats.rollCounts[roll - 1] ?? 0) + 1;
  if (roll === 6) {
    player.stats.sixes += 1;
    state.consecutiveSixes += 1;
  } else {
    state.consecutiveSixes = 0;
  }

  state.currentRoll = roll;
  appendLog(state, {
    type: 'roll',
    color: player.color ?? undefined,
    playerName: player.nickname,
    roll,
    message: `${player.nickname} rolled a ${roll}`,
  });

  // Three consecutive 6s forfeits the turn
  if (state.consecutiveSixes >= 3) {
    player.stats.consecutiveSixesForfeits += 1;
    state.activeDoubleStep = false;
    state.pendingShield = false;
    state.lastRoll = {
      id: makeId('roll'),
      playerId: player.id,
      nickname: player.nickname,
      color: player.color,
      roll,
      autoSkipped: false,
      forfeitedThreeSixes: true,
      timestamp: now,
    };
    appendLog(state, {
      type: 'forfeit',
      color: player.color ?? undefined,
      playerName: player.nickname,
      message: `${player.nickname} rolled three 6s in a row — turn forfeited!`,
    });
    advanceTurn(state, now);
    return {
      roll,
      forfeitedThreeSixes: true,
      autoSkipped: false,
      legalMoves: [],
    };
  }

  const legalMoves = getLegalMoves(state, player, roll, state.activeDoubleStep);
  state.legalMoves = legalMoves;

  if (legalMoves.length === 0) {
    // If double step was active and yielded no legal moves, check normal roll just in case
    if (state.activeDoubleStep) {
      const normalMoves = getLegalMoves(state, player, roll, false);
      if (normalMoves.length > 0) {
        state.activeDoubleStep = false;
        state.legalMoves = normalMoves;
        state.turnPhase = 'waiting_for_move';
        state.lastRoll = {
          id: makeId('roll'),
          playerId: player.id,
          nickname: player.nickname,
          color: player.color,
          roll,
          autoSkipped: false,
          forfeitedThreeSixes: false,
          timestamp: now,
        };
        setTurnDeadline(state, now);
        return {
          roll,
          forfeitedThreeSixes: false,
          autoSkipped: false,
          legalMoves: normalMoves,
        };
      }
    }

    player.stats.skippedTurns += 1;
    state.lastRoll = {
      id: makeId('roll'),
      playerId: player.id,
      nickname: player.nickname,
      color: player.color,
      roll,
      autoSkipped: true,
      forfeitedThreeSixes: false,
      timestamp: now,
    };
    appendLog(state, {
      type: 'skip',
      color: player.color ?? undefined,
      playerName: player.nickname,
      message: `${player.nickname} has no legal moves — turn skipped.`,
    });
    advanceTurn(state, now);
    return {
      roll,
      forfeitedThreeSixes: false,
      autoSkipped: true,
      legalMoves: [],
    };
  }

  state.turnPhase = 'waiting_for_move';
  state.lastRoll = {
    id: makeId('roll'),
    playerId: player.id,
    nickname: player.nickname,
    color: player.color,
    roll,
    autoSkipped: false,
    forfeitedThreeSixes: false,
    timestamp: now,
  };
  setTurnDeadline(state, now);

  return {
    roll,
    forfeitedThreeSixes: false,
    autoSkipped: false,
    legalMoves,
  };
}

/**
 * Toggle or activate a power-up for the current player during their turn.
 */
export function activatePowerUp(
  state: GameState,
  playerId: string,
  powerUp: PowerUpType,
): void {
  if (state.phase !== 'playing') throw new Error('Game is not active');
  if (!state.config.powerUpsEnabled) throw new Error('Power-ups are disabled');
  const player = getCurrentPlayer(state);
  if (!player || player.id !== playerId) throw new Error('Not your turn');

  const idx = player.powerUps.indexOf(powerUp);
  if (idx === -1) throw new Error('You do not have that power-up');

  if (powerUp === 'double_step') {
    if (state.activeDoubleStep) throw new Error('Double Step is already active this turn');
    if (state.turnPhase === 'waiting_for_move' && state.currentRoll !== null) {
      const doubledMoves = getLegalMoves(state, player, state.currentRoll, true);
      if (doubledMoves.length === 0) {
        throw new Error('No legal moves available with Double Step for this roll');
      }
      state.legalMoves = doubledMoves;
    }
    player.powerUps.splice(idx, 1);
    player.stats.powerUpsUsed += 1;
    state.activeDoubleStep = true;
    appendLog(state, {
      type: 'powerup',
      color: player.color ?? undefined,
      playerName: player.nickname,
      message: `${player.nickname} activated Double Step (2x roll)!`,
    });
    return;
  }

  if (powerUp === 'shield') {
    if (state.pendingShield) throw new Error('Shield is already armed for this turn');
    player.powerUps.splice(idx, 1);
    player.stats.powerUpsUsed += 1;
    state.pendingShield = true;
    appendLog(state, {
      type: 'powerup',
      color: player.color ?? undefined,
      playerName: player.nickname,
      message: `${player.nickname} armed a Shield for their next moved token!`,
    });
  }
}

/**
 * Executes a validated move for the current player and updates turn/win state.
 * `randomPowerUpPicker` is injected so the server can supply a CSPRNG-chosen power-up.
 */
export function applyTokenMove(
  state: GameState,
  playerId: string,
  tokenId: number,
  randomPowerUpPicker?: () => PowerUpType,
  now = Date.now(),
): MoveResult {
  if (state.phase !== 'playing') throw new Error('Game is not active');
  if (state.turnPhase !== 'waiting_for_move' || state.currentRoll === null) {
    throw new Error('Roll the dice first');
  }

  const player = getCurrentPlayer(state);
  if (!player || player.id !== playerId || !player.color) {
    throw new Error('Not your turn');
  }

  const move = state.legalMoves.find((m) => m.tokenId === tokenId);
  if (!move) {
    throw new Error('Illegal move');
  }

  const token = player.tokens.find((t) => t.id === tokenId);
  if (!token) {
    throw new Error('Invalid token');
  }

  const fromProgress = token.progress;
  const toProgress = move.toProgress;
  const pathProgresses = computePathProgresses(
    fromProgress,
    state.currentRoll,
    state.activeDoubleStep,
    state.config.shortTrackEnabled,
  ) ?? [toProgress];

  token.progress = toProgress;

  // Apply armed shield if token is on outer track; refund if moved into safe home column
  let powerUpUsed: PowerUpType | null = state.activeDoubleStep ? 'double_step' : null;
  if (state.pendingShield) {
    if (toProgress <= 50) {
      // Lasts for 1 full round of active players
      const roundLength = Math.max(1, getActivePlayersInOrder(state).length);
      token.shieldedUntilTurn = state.turnCount + roundLength;
      powerUpUsed = powerUpUsed ?? 'shield';
    } else {
      player.powerUps.push('shield');
    }
    state.pendingShield = false;
  }

  // Check captures & shielded blocks on destination track square
  const destTrackIdx = progressToTrackIndex(player.color, toProgress);
  const captured: Array<{ color: Color; tokenId: number; fromTrackIndex: number; progressLost: number }> = [];
  const blockedByShield: Array<{ color: Color; tokenId: number }> = [];

  if (destTrackIdx !== null && !isSafeTrackIndex(destTrackIdx)) {
    for (const opp of state.players) {
      if (opp.isSpectator || opp.removed || !opp.color || opp.color === player.color) continue;
      for (const oppToken of opp.tokens) {
        if (oppToken.eliminated) continue;
        const oppIdx = progressToTrackIndex(opp.color, oppToken.progress);
        if (oppIdx === destTrackIdx) {
          if (isTokenShielded(oppToken, state.turnCount)) {
            oppToken.shieldedUntilTurn = null; // Shield absorbed the hit!
            blockedByShield.push({ color: opp.color, tokenId: oppToken.id });
            appendLog(state, {
              type: 'powerup',
              color: opp.color,
              playerName: opp.nickname,
              message: `${opp.nickname}'s Shield blocked ${player.nickname}'s capture!`,
            });
          } else {
            const progressLost = Math.max(0, oppToken.progress);
            oppToken.progress = -1;
            oppToken.shieldedUntilTurn = null;
            if (state.config.winCondition === 'last_pin_standing') {
              oppToken.eliminated = true;
            }
            player.stats.captures += 1;
            opp.stats.capturedCount += 1;
            handleAllianceBreakOnAttack(state, player, opp);
            awardCapturePointsAndBounty(state, player, opp, progressLost);
            captured.push({
              color: opp.color,
              tokenId: oppToken.id,
              fromTrackIndex: destTrackIdx,
              progressLost,
            });
          }
        }
      }
    }
  }

  // Check orb pickup
  let powerUpCollected: PowerUpType | null = null;
  if (destTrackIdx !== null && state.config.powerUpsEnabled) {
    const orb = state.orbs.find((o) => o.active && o.trackIndex === destTrackIdx);
    if (orb) {
      orb.active = false;
      orb.respawnAtTurn = state.turnCount + Math.max(4, getActivePlayersInOrder(state).length * 2);
      if (player.powerUps.length < 2) {
        const picked = randomPowerUpPicker ? randomPowerUpPicker() : 'shield';
        player.powerUps.push(picked);
        player.stats.powerUpsCollected += 1;
        powerUpCollected = picked;
        appendLog(state, {
          type: 'powerup',
          color: player.color,
          playerName: player.nickname,
          message: `${player.nickname} picked up a ${picked === 'shield' ? 'Shield' : 'Double Step'} power-up!`,
        });
      }
    }
  }

  const reachedHome = toProgress === FINISHED_PROGRESS;
  if (reachedHome) {
    token.shieldedUntilTurn = null;
    player.stats.tokensHome += 1;
    player.stats.points += DEFAULT_CHAOS_CONFIG.scoring.homePinPoints;
  }

  // Log move / capture / home
  if (fromProgress < 0) {
    appendLog(state, {
      type: 'move',
      color: player.color,
      playerName: player.nickname,
      message: `${player.nickname} brought Token #${tokenId + 1} onto the board.`,
    });
  } else {
    appendLog(state, {
      type: 'move',
      color: player.color,
      playerName: player.nickname,
      message: `${player.nickname} moved Token #${tokenId + 1}${state.activeDoubleStep ? ' (2x)' : ''} to ${reachedHome ? 'Home!' : `step ${toProgress}`}.`,
    });
  }

  if (captured.length > 0) {
    appendLog(state, {
      type: 'capture',
      color: player.color,
      playerName: player.nickname,
      message: `${player.nickname} bonked ${captured.length} opponent token${captured.length > 1 ? 's' : ''} back to the yard!`,
    });
  }

  if (reachedHome) {
    appendLog(state, {
      type: 'home',
      color: player.color,
      playerName: player.nickname,
      message: `${player.nickname}'s Token #${tokenId + 1} reached Home!`,
    });
  }

  // Check if player just finished all 4 tokens
  let playerFinished = false;
  let finishRank: number | null = null;
  if (player.tokens.every((t) => t.progress === FINISHED_PROGRESS) && player.finishRank === null) {
    playerFinished = true;
    finishRank = state.rankings.length + 1;
    player.finishRank = finishRank;
    state.rankings.push(player.color);
    appendLog(state, {
      type: 'win',
      color: player.color,
      playerName: player.nickname,
      message: `${player.nickname} finished in #${finishRank} place!`,
    });
  }

  // Determine extra turn vs advance turn
  const rolledSix = state.currentRoll === 6;
  const bonusForCaptureOrHome =
    state.config.bonusRollOnCaptureOrHome && (captured.length > 0 || reachedHome);

  let grantedExtraTurn = false;
  if (!playerFinished && (rolledSix || bonusForCaptureOrHome)) {
    grantedExtraTurn = true;
  }

  const moveResult: MoveResult = {
    moveId: makeId('move'),
    playerId: player.id,
    color: player.color,
    tokenId,
    fromProgress,
    toProgress,
    pathProgresses,
    captured,
    blockedByShield,
    reachedHome,
    playerFinished,
    finishRank,
    grantedExtraTurn,
    powerUpCollected,
    powerUpUsed,
  };

  applyChaosLandingEffects(
    state,
    player,
    token,
    moveResult,
    randomPowerUpPicker ?? (() => 'shield'),
  );

  state.lastMove = moveResult;

  if (captured.length > 0 && (!state.bestMoment || captured[0].progressLost >= 20)) {
    state.bestMoment = {
      id: makeId('hl'),
      title: `💥 ${player.nickname} bonked ${captured.length} pin${captured.length > 1 ? 's' : ''}!`,
      description: `${captured[0].progressLost} steps wiped out on turn ${state.turnCount}.`,
      score: captured[0].progressLost * 2,
      timestamp: now,
    };
  }

  checkNonClassicWinConditions(state);
  if ((state as GameState).phase === 'finished') {
    state.activeDoubleStep = false;
    state.pendingShield = false;
    return moveResult;
  }

  // Check if match is over
  const activeRemaining = state.turnOrder.filter((c) => {
    const p = state.players.find((pl) => pl.color === c && !pl.isSpectator && !pl.removed);
    return p && p.finishRank === null;
  });

  if (
    (!state.config.continueAfterFirstWin && state.rankings.length >= 1) ||
    activeRemaining.length <= 1
  ) {
    if (activeRemaining.length === 1 && state.rankings.length >= 1) {
      const last = state.players.find((p) => p.color === activeRemaining[0]);
      if (last && last.finishRank === null) {
        last.finishRank = state.rankings.length + 1;
        state.rankings.push(activeRemaining[0]);
      }
    }
    state.phase = 'finished';
    state.turnDeadlineAt = null;
    state.legalMoves = [];
    state.currentRoll = null;
    state.activeDoubleStep = false;
    state.pendingShield = false;
    return moveResult;
  }

  if (grantedExtraTurn) {
    state.turnPhase = 'waiting_for_roll';
    state.currentRoll = null;
    state.activeDoubleStep = false;
    state.legalMoves = [];
    // Note: consecutiveSixes stays if rolledSix; if bonus came from capture/home on non-6, consecutiveSixes is already 0
    setTurnDeadline(state, now);
  } else {
    advanceTurn(state, now, undefined, randomPowerUpPicker);
  }

  return moveResult;
}

/**
 * Selects the legal move belonging to the most advanced pin (highest `fromProgress`),
 * breaking ties by lowest tokenId. Prefers pins already out on the board over yard pins (-1).
 */
export function selectMostAdvancedLegalMove(legalMoves: readonly LegalMove[]): LegalMove | null {
  if (legalMoves.length === 0) return null;
  return legalMoves.reduce((best, curr) => {
    if (curr.fromProgress !== best.fromProgress) {
      return curr.fromProgress > best.fromProgress ? curr : best;
    }
    return curr.tokenId < best.tokenId ? curr : best;
  });
}

/**
 * Handle turn timeout:
 * - If `fairRoll` is provided when waiting_for_roll, rolls fairly and auto-moves the most advanced legal pin.
 * - If waiting_for_move, auto-moves the most advanced legal pin.
 * - Falls back to skipping if no roll is provided or no move is legal.
 */
export function handleTurnTimeout(
  state: GameState,
  now = Date.now(),
  fairRoll?: number,
  randomPowerUpPicker?: () => PowerUpType,
): MoveResult | null {
  if (state.phase !== 'playing') return null;
  const current = getCurrentPlayer(state);
  if (!current) {
    advanceTurn(state, now);
    return null;
  }

  current.stats.skippedTurns += 1;

  if (state.turnPhase === 'waiting_for_roll' && fairRoll !== undefined) {
    appendLog(state, {
      type: 'skip',
      color: current.color ?? undefined,
      playerName: current.nickname,
      message: `${current.nickname} ran out of time — auto-rolling dice!`,
    });
    const outcome = applyDiceRoll(state, current.id, fairRoll, now);
    if (outcome.forfeitedThreeSixes || outcome.autoSkipped || state.phase !== 'playing') {
      return null;
    }
    const bestMove = selectMostAdvancedLegalMove(state.legalMoves);
    if (bestMove) {
      return applyTokenMove(state, current.id, bestMove.tokenId, randomPowerUpPicker, now);
    }
    return null;
  }

  if (state.turnPhase === 'waiting_for_move') {
    const bestMove = selectMostAdvancedLegalMove(state.legalMoves);
    if (bestMove) {
      appendLog(state, {
        type: 'skip',
        color: current.color ?? undefined,
        playerName: current.nickname,
        message: `${current.nickname} ran out of time — auto-moving most advanced pin.`,
      });
      return applyTokenMove(state, current.id, bestMove.tokenId, randomPowerUpPicker, now);
    }
  }

  appendLog(state, {
    type: 'skip',
    color: current.color ?? undefined,
    playerName: current.nickname,
    message: `${current.nickname} ran out of time — turn skipped.`,
  });
  advanceTurn(state, now);
  return null;
}

/**
 * Remove/retire a disconnected player when the room chooses to continue without them.
 */
export function removePlayerFromMatch(state: GameState, targetPlayerId: string, now = Date.now()): void {
  const target = state.players.find((p) => p.id === targetPlayerId);
  if (!target || target.removed || target.isSpectator) return;

  target.removed = true;
  target.connected = false;
  const wasCurrent = getCurrentPlayer(state)?.id === target.id;

  appendLog(state, {
    type: 'system',
    color: target.color ?? undefined,
    playerName: target.nickname,
    message: `${target.nickname} was removed from the match by the room.`,
  });

  const remaining = getActivePlayersInOrder(state).filter((p) => p.finishRank === null);
  if (remaining.length <= 1) {
    if (remaining.length === 1 && remaining[0].color && remaining[0].finishRank === null) {
      remaining[0].finishRank = state.rankings.length + 1;
      state.rankings.push(remaining[0].color);
    }
    state.phase = 'finished';
    state.turnDeadlineAt = null;
    state.legalMoves = [];
    state.currentRoll = null;
    return;
  }

  if (wasCurrent) {
    advanceTurn(state, now);
  }
}

/**
 * Compute fun dynamic titles for end-of-game stats screen.
 */
export function computePlayerTitles(players: PlayerState[]): Record<string, string[]> {
  const active = players.filter((p) => !p.isSpectator && p.color !== null);
  const titles: Record<string, string[]> = {};
  for (const p of active) titles[p.id] = [];

  if (active.length === 0) return titles;

  const maxCaptures = Math.max(...active.map((p) => p.stats.captures));
  if (maxCaptures > 0) {
    active
      .filter((p) => p.stats.captures === maxCaptures)
      .forEach((p) => titles[p.id].push('Token Hunter'));
  }

  const maxSixes = Math.max(...active.map((p) => p.stats.sixes));
  if (maxSixes > 0) {
    active
      .filter((p) => p.stats.sixes === maxSixes)
      .forEach((p) => titles[p.id].push('Lucky Roller'));
  }

  const maxBonked = Math.max(...active.map((p) => p.stats.capturedCount));
  if (maxBonked >= 2) {
    active
      .filter((p) => p.stats.capturedCount === maxBonked)
      .forEach((p) => titles[p.id].push('Punching Bag'));
  }

  const maxPowerUps = Math.max(...active.map((p) => p.stats.powerUpsUsed));
  if (maxPowerUps > 0) {
    active
      .filter((p) => p.stats.powerUpsUsed === maxPowerUps)
      .forEach((p) => titles[p.id].push('Power Tactician'));
  }

  const maxBetrayals = Math.max(...active.map((p) => p.stats.betrayals));
  if (maxBetrayals > 0) {
    active
      .filter((p) => p.stats.betrayals === maxBetrayals)
      .forEach((p) => titles[p.id].push('Backstabber of the Match'));
  }

  const maxMercies = Math.max(...active.map((p) => p.stats.merciesGranted));
  if (maxMercies > 0) {
    active
      .filter((p) => p.stats.merciesGranted === maxMercies)
      .forEach((p) => titles[p.id].push('Mercy Merchant'));
  }

  const maxBombs = Math.max(...active.map((p) => p.stats.bombsHit));
  if (maxBombs >= 2) {
    active
      .filter((p) => p.stats.bombsHit === maxBombs)
      .forEach((p) => titles[p.id].push('Bomb Magnet'));
  }

  const maxSnipes = Math.max(...active.map((p) => p.stats.snipes));
  if (maxSnipes > 0) {
    active
      .filter((p) => p.stats.snipes === maxSnipes)
      .forEach((p) => titles[p.id].push('Deadeye Sniper'));
  }

  for (const p of active) {
    if (p.finishRank === 1) {
      titles[p.id].unshift('Ludo Champion');
    } else if (p.stats.capturedCount === 0 && p.stats.rolls >= 4) {
      titles[p.id].push('Untouchable');
    }
    if (titles[p.id].length === 0) {
      titles[p.id].push('Brave Contender');
    }
  }

  return titles;
}
