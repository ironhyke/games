import rawChaosConfig from './chaosConfig.json' with { type: 'json' };
import {
  FINISHED_PROGRESS,
  MAIN_TRACK_COORDS,
  START_TRACK_INDEX,
  TRACK_LENGTH,
  isSafeTrackIndex,
  progressToTrackIndex,
} from './board.js';
import {
  AllianceOffer,
  ChaosEffectEvent,
  ChaosTileState,
  ChaosTileType,
  Color,
  GameModeId,
  GameState,
  MoveResult,
  PinClass,
  PleaRequest,
  PlayerState,
  PowerUpType,
  RoomConfig,
  TokenState,
  TradeOffer,
} from './types.js';

export interface ClassDefinition {
  label: string;
  emoji: string;
  abilityName: string;
  description: string;
  cooldownTurns: number;
  maxUses: number;
}

export interface ChaosConfig {
  modes: Record<
    GameModeId,
    Partial<RoomConfig> & {
      label: string;
      description: string;
    }
  >;
  classes: Record<PinClass, ClassDefinition>;
  scoring: {
    capturePoints: number;
    bountyBonus: number;
    homePinPoints: number;
    mercyPoints: number;
    betrayalPenalty: number;
    targetScore: number;
  };
  storm: {
    intervalTurns: number;
    strikeCount: number;
    knockbackSteps: number;
  };
  shortTrackTurnStep: number;
  portals: [number, number][];
  chaosTiles: Array<{ trackIndex: number; type: ChaosTileType }>;
}

export const DEFAULT_CHAOS_CONFIG: ChaosConfig = rawChaosConfig as ChaosConfig;

let fxCounter = 0;
function makeFxId(prefix: string): string {
  fxCounter = (fxCounter + 1) % 1_000_000;
  return `${prefix}-${Date.now()}-${fxCounter}`;
}

export function getModePreset(mode: GameModeId): Partial<RoomConfig> {
  const preset = DEFAULT_CHAOS_CONFIG.modes[mode];
  if (!preset) return {};
  const { label: _l, description: _d, ...configFields } = preset;
  return { mode, ...configFields };
}

export function createInitialChaosTiles(enabled: boolean): ChaosTileState[] {
  if (!enabled) return [];
  return DEFAULT_CHAOS_CONFIG.chaosTiles.map((t) => ({ ...t }));
}

export function getPortalPartner(trackIndex: number): number | null {
  for (const [a, b] of DEFAULT_CHAOS_CONFIG.portals) {
    if (trackIndex === a) return b;
    if (trackIndex === b) return a;
  }
  return null;
}

export function recordChaosEffect(
  state: GameState,
  effect: Omit<ChaosEffectEvent, 'id' | 'timestamp'>,
  highlightScore = 0,
): ChaosEffectEvent {
  const full: ChaosEffectEvent = {
    ...effect,
    id: makeFxId('fx'),
    timestamp: Date.now(),
  };
  state.lastChaosEffect = full;
  if (
    highlightScore > 0 &&
    (!state.bestMoment || highlightScore >= state.bestMoment.score)
  ) {
    state.bestMoment = {
      id: full.id,
      title: full.title,
      description: full.subtitle ?? full.title,
      score: highlightScore,
      effect: full,
      timestamp: full.timestamp,
    };
  }
  return full;
}

export function pushChaosLog(
  state: GameState,
  message: string,
  color?: Color,
  playerName?: string,
): void {
  state.logs.push({
    id: makeFxId('clog'),
    timestamp: Date.now(),
    type: 'chaos',
    color,
    playerName,
    message,
  });
  if (state.logs.length > 150) {
    state.logs.splice(0, state.logs.length - 150);
  }
}

export function areAllied(state: GameState, playerAId: string, playerBId: string): boolean {
  if (!state.config.alliancesEnabled) return false;
  return state.alliances.some(
    (a) =>
      state.turnCount <= a.expiresAtTurn &&
      ((a.players[0] === playerAId && a.players[1] === playerBId) ||
        (a.players[0] === playerBId && a.players[1] === playerAId)),
  );
}

export function handleAllianceBreakOnAttack(
  state: GameState,
  attacker: PlayerState,
  victim: PlayerState,
): boolean {
  if (!areAllied(state, attacker.id, victim.id)) return false;

  state.alliances = state.alliances.filter(
    (a) =>
      !(
        (a.players[0] === attacker.id && a.players[1] === victim.id) ||
        (a.players[0] === victim.id && a.players[1] === attacker.id)
      ),
  );
  attacker.stats.betrayals += 1;
  attacker.stats.points = Math.max(
    0,
    attacker.stats.points - DEFAULT_CHAOS_CONFIG.scoring.betrayalPenalty,
  );
  if (state.config.bountiesEnabled) {
    attacker.bounty += DEFAULT_CHAOS_CONFIG.scoring.bountyBonus;
  }

  pushChaosLog(
    state,
    `🗡️ BETRAYAL! ${attacker.nickname} broke their truce with ${victim.nickname}!`,
    attacker.color ?? undefined,
    attacker.nickname,
  );
  recordChaosEffect(
    state,
    {
      type: 'betrayal',
      color: attacker.color ?? undefined,
      title: 'BETRAYAL!',
      subtitle: `${attacker.nickname} backstabbed ${victim.nickname}!`,
    },
    75,
  );
  return true;
}

export function awardCapturePointsAndBounty(
  state: GameState,
  attacker: PlayerState,
  victim: PlayerState,
  progressLost: number,
): void {
  let pts = DEFAULT_CHAOS_CONFIG.scoring.capturePoints;
  if (state.config.bountiesEnabled && victim.bounty > 0) {
    pts += victim.bounty;
    attacker.stats.bountiesClaimed += 1;
    pushChaosLog(
      state,
      `💰 ${attacker.nickname} claimed a +${victim.bounty}pt bounty on ${victim.nickname}!`,
      attacker.color ?? undefined,
      attacker.nickname,
    );
    victim.bounty = 0;
  }
  attacker.stats.points += pts;

  // Place bounty on high-scoring leader if bountiesEnabled
  if (state.config.bountiesEnabled && attacker.stats.captures >= 2 && attacker.bounty === 0) {
    attacker.bounty = DEFAULT_CHAOS_CONFIG.scoring.bountyBonus;
  }

  if (
    !state.bestMoment ||
    progressLost + 20 >= state.bestMoment.score
  ) {
    state.bestMoment = {
      id: makeFxId('best'),
      title: `${attacker.nickname} bonked ${victim.nickname}!`,
      description: `${progressLost} steps lost in a single strike!`,
      score: progressLost + 20,
      timestamp: Date.now(),
    };
  }
}

export interface SnipeTarget {
  color: Color;
  tokenId: number;
  playerId: string;
  trackIndex: number;
  progressLost: number;
}

export function getSnipeTargets(
  state: GameState,
  attacker: PlayerState,
  attackerTokenId: number,
): SnipeTarget[] {
  if (state.phase !== 'playing' || !state.config.pinClassesEnabled || !state.config.snipeEnabled) {
    return [];
  }
  if (!attacker.color) return [];
  const attackerToken = attacker.tokens.find((t) => t.id === attackerTokenId);
  if (
    !attackerToken ||
    attackerToken.eliminated ||
    (attackerToken.pinClass !== 'bishop' && attackerToken.pinClass !== 'sniper') ||
    attackerToken.abilityUsesLeft <= 0 ||
    state.turnCount < attackerToken.abilityCooldownUntilTurn ||
    attackerToken.progress < 0 ||
    attackerToken.progress > 50
  ) {
    return [];
  }

  const attackerTrackIdx = progressToTrackIndex(attacker.color, attackerToken.progress);
  if (attackerTrackIdx === null) return [];
  const attackerCoord = MAIN_TRACK_COORDS[attackerTrackIdx];
  const targets: SnipeTarget[] = [];

  for (const opp of state.players) {
    if (opp.isSpectator || opp.removed || !opp.color || opp.id === attacker.id) continue;
    for (const oppToken of opp.tokens) {
      if (oppToken.eliminated || oppToken.progress < 0 || oppToken.progress > 50) continue;
      if (
        oppToken.shieldedUntilTurn !== null &&
        state.turnCount < oppToken.shieldedUntilTurn
      ) {
        continue;
      }
      const oppIdx = progressToTrackIndex(opp.color, oppToken.progress);
      if (oppIdx === null || isSafeTrackIndex(oppIdx)) continue;

      const oppCoord = MAIN_TRACK_COORDS[oppIdx];
      const dr = Math.abs(attackerCoord.row - oppCoord.row);
      const dc = Math.abs(attackerCoord.col - oppCoord.col);
      const forwardDist = (oppIdx - attackerTrackIdx + TRACK_LENGTH) % TRACK_LENGTH;

      const validForBishop =
        attackerToken.pinClass === 'bishop' &&
        ((dr === dc && dr > 0 && dr <= 7) || (forwardDist >= 1 && forwardDist <= 10));
      const validForSniper =
        attackerToken.pinClass === 'sniper' &&
        ((dr === 0 || dc === 0) || (forwardDist >= 4 && forwardDist <= 18));

      if (validForBishop || validForSniper) {
        targets.push({
          color: opp.color,
          tokenId: oppToken.id,
          playerId: opp.id,
          trackIndex: oppIdx,
          progressLost: oppToken.progress,
        });
      }
    }
  }

  return targets;
}

export interface AbilityOutcome {
  effect: ChaosEffectEvent;
  captured?: {
    attackerPlayerId: string;
    attackerColor: Color;
    attackerName: string;
    victimPlayerId: string;
    victimColor: Color;
    victimName: string;
    pinId: number;
    progressLost: number;
    fromTrackIndex: number;
  };
}

export function applyPinAbility(
  state: GameState,
  playerId: string,
  tokenId: number,
  targetColor?: Color,
  targetTokenId?: number,
): AbilityOutcome {
  if (state.phase !== 'playing') throw new Error('Game is not active');
  if (!state.config.pinClassesEnabled) throw new Error('Pin classes are disabled');

  const activeColor = state.turnOrder[state.currentTurnIndex];
  const player = state.players.find((p) => p.id === playerId && !p.removed && !p.isSpectator);
  if (!player || player.color !== activeColor || !player.color) {
    throw new Error('Not your turn');
  }

  const token = player.tokens.find((t) => t.id === tokenId);
  if (!token || token.eliminated) throw new Error('Invalid pin');
  if (token.abilityUsesLeft <= 0) throw new Error('No ability charges left on this pin');
  if (state.turnCount < token.abilityCooldownUntilTurn) {
    throw new Error('Ability is on cooldown');
  }

  const activeCount = Math.max(
    1,
    state.players.filter((p) => !p.isSpectator && !p.removed && p.finishRank === null).length,
  );
  const classCfg = DEFAULT_CHAOS_CONFIG.classes[token.pinClass];

  if (token.pinClass === 'bishop' || token.pinClass === 'sniper') {
    if (!state.config.snipeEnabled) throw new Error('Sniping is disabled');
    const legalTargets = getSnipeTargets(state, player, tokenId);
    const chosen = legalTargets.find(
      (t) => t.color === targetColor && t.tokenId === targetTokenId,
    );
    if (!chosen) throw new Error('Target is out of snipe range or protected');

    const victim = state.players.find((p) => p.id === chosen.playerId)!;
    const victimToken = victim.tokens.find((t) => t.id === chosen.tokenId)!;

    const attackerIdx = progressToTrackIndex(player.color, token.progress)!;
    const fromCoord = MAIN_TRACK_COORDS[attackerIdx];
    const toCoord = MAIN_TRACK_COORDS[chosen.trackIndex];

    const progressLost = victimToken.progress;
    victimToken.progress = state.config.winCondition === 'last_pin_standing' ? -1 : -1;
    if (state.config.winCondition === 'last_pin_standing') {
      victimToken.eliminated = true;
    }
    victimToken.shieldedUntilTurn = null;

    player.stats.captures += 1;
    player.stats.snipes += 1;
    victim.stats.capturedCount += 1;

    handleAllianceBreakOnAttack(state, player, victim);
    awardCapturePointsAndBounty(state, player, victim, progressLost);

    token.abilityUsesLeft -= 1;
    token.abilityCooldownUntilTurn = state.turnCount + classCfg.cooldownTurns * activeCount;

    const fxType = token.pinClass === 'bishop' ? 'bishop_snipe' : 'snipe_laser';
    const fx = recordChaosEffect(
      state,
      {
        type: fxType,
        fromCoord,
        toCoord,
        color: player.color,
        title: token.pinClass === 'bishop' ? '⛪ BISHOP SNIPE!' : '🎯 LASER SNIPE!',
        subtitle: `${player.nickname} sniped ${victim.nickname} (-${progressLost} steps)!`,
      },
      progressLost + 30,
    );
    pushChaosLog(
      state,
      `${fx.title} ${player.nickname} sniped ${victim.nickname}'s Pin #${victimToken.id + 1}!`,
      player.color,
      player.nickname,
    );

    checkNonClassicWinConditions(state);

    return {
      effect: fx,
      captured: {
        attackerPlayerId: player.id,
        attackerColor: player.color,
        attackerName: player.nickname,
        victimPlayerId: victim.id,
        victimColor: chosen.color,
        victimName: victim.nickname,
        pinId: victimToken.id,
        progressLost,
        fromTrackIndex: chosen.trackIndex,
      },
    };
  }

  if (token.pinClass === 'ninja') {
    if (token.progress < 0 || token.progress >= FINISHED_PROGRESS) {
      throw new Error('Ninja pin must be on the board to Smoke Dash');
    }
    const maxStep = state.config.shortTrackEnabled
      ? DEFAULT_CHAOS_CONFIG.shortTrackTurnStep
      : 50;
    const nextProg = Math.min(maxStep, token.progress + 3);
    if (nextProg === token.progress) {
      throw new Error('Ninja is already at the home entry turn');
    }
    const fromIdx = progressToTrackIndex(player.color, token.progress) ?? 0;
    const toIdx = progressToTrackIndex(player.color, nextProg) ?? fromIdx;
    token.progress = nextProg;
    token.abilityUsesLeft -= 1;
    token.abilityCooldownUntilTurn = state.turnCount + classCfg.cooldownTurns * activeCount;

    const fx = recordChaosEffect(state, {
      type: 'ninja_smoke',
      fromCoord: MAIN_TRACK_COORDS[fromIdx],
      toCoord: MAIN_TRACK_COORDS[toIdx],
      color: player.color,
      title: '🥷 SMOKE DASH!',
      subtitle: `${player.nickname}'s Ninja dashed +3 steps!`,
    });
    pushChaosLog(
      state,
      `🥷 ${player.nickname}'s Ninja Pin #${token.id + 1} vanished in smoke (+3 steps)!`,
      player.color,
      player.nickname,
    );
    return { effect: fx };
  }

  if (token.pinClass === 'tank') {
    if (token.progress < 0 || token.progress > 50) {
      throw new Error('Tank must be on the outer track to activate Iron Guard');
    }
    token.shieldedUntilTurn = state.turnCount + activeCount;
    token.abilityUsesLeft -= 1;
    token.abilityCooldownUntilTurn = state.turnCount + classCfg.cooldownTurns * activeCount;
    const idx = progressToTrackIndex(player.color, token.progress) ?? 0;
    const fx = recordChaosEffect(state, {
      type: 'tank_armor',
      toCoord: MAIN_TRACK_COORDS[idx],
      color: player.color,
      title: '🛡️ IRON GUARD!',
      subtitle: `${player.nickname}'s Tank armed a shield!`,
    });
    pushChaosLog(
      state,
      `🛡️ ${player.nickname}'s Tank Pin #${token.id + 1} activated Iron Guard!`,
      player.color,
      player.nickname,
    );
    return { effect: fx };
  }

  throw new Error('Standard pins have no active ability');
}

export function applyChaosLandingEffects(
  state: GameState,
  player: PlayerState,
  token: TokenState,
  moveResult: MoveResult,
  pickPowerUp: () => PowerUpType,
): void {
  if (!player.color || token.progress < 0 || token.progress > 50) return;
  const trackIdx = progressToTrackIndex(player.color, token.progress);
  if (trackIdx === null) return;

  // 1. Portal check
  if (state.config.portalsEnabled) {
    const partnerIdx = getPortalPartner(trackIdx);
    if (partnerIdx !== null) {
      const startIdx = START_TRACK_INDEX[player.color];
      const warpedProgress = (partnerIdx - startIdx + TRACK_LENGTH) % TRACK_LENGTH;
      if (warpedProgress <= 50) {
        token.progress = warpedProgress;
        moveResult.toProgress = warpedProgress;
        moveResult.pathProgresses.push(warpedProgress);
        player.stats.portalsUsed += 1;
        recordChaosEffect(
          state,
          {
            type: 'portal',
            fromCoord: MAIN_TRACK_COORDS[trackIdx],
            toCoord: MAIN_TRACK_COORDS[partnerIdx],
            color: player.color,
            title: '🌀 PORTAL WARP!',
            subtitle: `${player.nickname} warped across the board!`,
          },
          35,
        );
        pushChaosLog(
          state,
          `🌀 ${player.nickname}'s Pin #${token.id + 1} entered a portal!`,
          player.color,
          player.nickname,
        );
      }
    }
  }

  // 2. Chaos tiles check
  if (state.config.chaosTilesEnabled) {
    const currentIdx = progressToTrackIndex(player.color, token.progress);
    const tile =
      currentIdx !== null
        ? state.chaosTiles.find((t) => t.trackIndex === currentIdx)
        : undefined;
    if (tile) {
      if (tile.type === 'boost') {
        const cap = state.config.shortTrackEnabled
          ? DEFAULT_CHAOS_CONFIG.shortTrackTurnStep
          : 50;
        const boosted = Math.min(cap, token.progress + 3);
        if (boosted > token.progress) {
          token.progress = boosted;
          moveResult.toProgress = boosted;
          moveResult.pathProgresses.push(boosted);
          pushChaosLog(
            state,
            `⚡ ${player.nickname} hit a Speed Pad (+3 steps)!`,
            player.color,
            player.nickname,
          );
        }
      } else if (tile.type === 'bomb') {
        const isTankProtected =
          state.config.pinClassesEnabled && token.pinClass === 'tank';
        const isShielded =
          token.shieldedUntilTurn !== null && state.turnCount < token.shieldedUntilTurn;
        if (isShielded || isTankProtected) {
          pushChaosLog(
            state,
            `🛡️ ${player.nickname}'s armor absorbed a Chaos Bomb!`,
            player.color,
            player.nickname,
          );
        } else {
          player.stats.bombsHit += 1;
          token.progress = Math.max(0, token.progress - 5);
          moveResult.toProgress = token.progress;
          recordChaosEffect(
            state,
            {
              type: 'explosion',
              toCoord: MAIN_TRACK_COORDS[currentIdx!],
              color: player.color,
              title: '💣 BOOM!',
              subtitle: `${player.nickname} hit a bomb (-5 steps)!`,
            },
            30,
          );
          pushChaosLog(
            state,
            `💣 ${player.nickname} stepped on a bomb and bounced back 5 steps!`,
            player.color,
            player.nickname,
          );
        }
      } else if (tile.type === 'loot') {
        if (player.powerUps.length < 2) {
          const picked = pickPowerUp();
          player.powerUps.push(picked);
          player.stats.powerUpsCollected += 1;
          moveResult.powerUpCollected = picked;
          pushChaosLog(
            state,
            `🎁 ${player.nickname} looted a ${picked === 'shield' ? 'Shield' : 'Double Step'} card!`,
            player.color,
            player.nickname,
          );
        } else {
          player.stats.points += 15;
          pushChaosLog(
            state,
            `💰 ${player.nickname} looted +15 bonus points!`,
            player.color,
            player.nickname,
          );
        }
      }
    }
  }
}

export function processTurnStartChaosEvents(
  state: GameState,
  pickStormIndex: (max: number) => number,
  pickPowerUp: () => PowerUpType,
): void {
  // 1. Storm warning & strike cycle
  if (state.config.stormEnabled && state.turnCount > 1) {
    if (state.stormWarnings.length > 0) {
      state.stormStrikes = [...state.stormWarnings];
      state.stormWarnings = [];

      for (const p of state.players) {
        if (p.isSpectator || p.removed || !p.color) continue;
        for (const t of p.tokens) {
          if (t.eliminated || t.progress < 0 || t.progress > 50) continue;
          const idx = progressToTrackIndex(p.color, t.progress);
          if (idx !== null && state.stormStrikes.includes(idx)) {
            if (t.shieldedUntilTurn !== null && state.turnCount < t.shieldedUntilTurn) {
              t.shieldedUntilTurn = null;
            } else if (state.config.winCondition === 'last_pin_standing') {
              t.progress = -1;
              t.eliminated = true;
            } else {
              t.progress = Math.max(0, t.progress - DEFAULT_CHAOS_CONFIG.storm.knockbackSteps);
            }
          }
        }
      }
      recordChaosEffect(state, {
        type: 'storm_strike',
        title: '🌩️ CHAOS STORM!',
        subtitle: `Lightning struck ${state.stormStrikes.length} board squares!`,
      });
      pushChaosLog(state, '🌩️ Chaos Storm struck the warned squares!');
    } else {
      state.stormStrikes = [];
      if (state.turnCount % DEFAULT_CHAOS_CONFIG.storm.intervalTurns === 0) {
        const chosen = new Set<number>();
        let guard = 0;
        while (chosen.size < DEFAULT_CHAOS_CONFIG.storm.strikeCount && guard < 40) {
          guard += 1;
          const candidate = pickStormIndex(TRACK_LENGTH);
          if (!isSafeTrackIndex(candidate)) {
            chosen.add(candidate);
          }
        }
        state.stormWarnings = [...chosen];
        pushChaosLog(state, '⚠️ Storm clouds are gathering over 3 squares!');
      }
    }
  }

  // 2. Catch-Up Loot for trailing players
  if (state.config.catchUpLootEnabled) {
    const activeColor = state.turnOrder[state.currentTurnIndex];
    const current = state.players.find((p) => p.color === activeColor && !p.removed);
    if (current && current.powerUps.length < 2) {
      const others = state.players.filter(
        (p) => !p.isSpectator && !p.removed && p.id !== current.id,
      );
      const maxHome = Math.max(0, ...others.map((o) => o.stats.tokensHome));
      const maxPts = Math.max(0, ...others.map((o) => o.stats.points));
      const isTrailing =
        maxHome - current.stats.tokensHome >= 2 || maxPts - current.stats.points >= 60;

      if (isTrailing && state.turnCount % 3 === 0) {
        const gift = pickPowerUp();
        current.powerUps.push(gift);
        current.stats.catchUpLootReceived += 1;
        pushChaosLog(
          state,
          `🎁 Catch-Up Care Package: ${current.nickname} received a ${gift === 'shield' ? 'Shield' : 'Double Step'}!`,
          current.color ?? undefined,
          current.nickname,
        );
      }
    }
  }

  checkNonClassicWinConditions(state);
}

export function checkNonClassicWinConditions(state: GameState): void {
  if (state.phase !== 'playing') return;
  const active = state.players.filter((p) => !p.isSpectator && !p.removed);

  if (state.config.winCondition === 'points') {
    const reached = active
      .filter((p) => p.stats.points >= DEFAULT_CHAOS_CONFIG.scoring.targetScore)
      .sort((a, b) => b.stats.points - a.stats.points);
    if (reached.length > 0) {
      const sorted = [...active].sort((a, b) => b.stats.points - a.stats.points);
      state.rankings = [];
      sorted.forEach((p, idx) => {
        p.finishRank = idx + 1;
        if (p.color) state.rankings.push(p.color);
      });
      state.phase = 'finished';
      state.turnDeadlineAt = null;
      state.legalMoves = [];
      state.currentRoll = null;
      pushChaosLog(
        state,
        `🏆 ${sorted[0].nickname} reached ${sorted[0].stats.points} points and won!`,
        sorted[0].color ?? undefined,
        sorted[0].nickname,
      );
    }
  } else if (state.config.winCondition === 'last_pin_standing') {
    const survivors = active.filter((p) => p.tokens.some((t) => !t.eliminated));
    if (survivors.length <= 1) {
      const ordered = [
        ...survivors,
        ...active
          .filter((p) => !survivors.includes(p))
          .sort((a, b) => b.stats.points - a.stats.points),
      ];
      state.rankings = [];
      ordered.forEach((p, idx) => {
        p.finishRank = idx + 1;
        if (p.color) state.rankings.push(p.color);
      });
      state.phase = 'finished';
      state.turnDeadlineAt = null;
      state.legalMoves = [];
      state.currentRoll = null;
      if (survivors[0]) {
        pushChaosLog(
          state,
          `👑 ${survivors[0].nickname} is the Last Pin Standing!`,
          survivors[0].color ?? undefined,
          survivors[0].nickname,
        );
      }
    }
  }
}

export function selectPinClassesForPlayer(
  state: GameState,
  playerId: string,
  classes: PinClass[],
): void {
  if (state.phase !== 'lobby') {
    throw new Error('Pin loadout can only be changed in the lobby');
  }
  const player = state.players.find((p) => p.id === playerId && !p.isSpectator);
  if (!player) throw new Error('Player not found');
  if (!Array.isArray(classes) || classes.length !== 4) {
    throw new Error('Must select exactly 4 pin classes');
  }
  const validClasses: PinClass[] = ['standard', 'bishop', 'sniper', 'ninja', 'tank'];
  const sanitized = classes.map((c) => (validClasses.includes(c) ? c : 'standard'));
  player.pinClasses = [sanitized[0], sanitized[1], sanitized[2], sanitized[3]];
}

export function proposeAlliance(
  state: GameState,
  fromPlayerId: string,
  toPlayerId: string,
): AllianceOffer {
  if (state.phase !== 'playing' || !state.config.alliancesEnabled) {
    throw new Error('Alliances are not enabled');
  }
  if (fromPlayerId === toPlayerId) throw new Error('Cannot ally with yourself');
  const from = state.players.find((p) => p.id === fromPlayerId && !p.isSpectator && !p.removed);
  const to = state.players.find((p) => p.id === toPlayerId && !p.isSpectator && !p.removed);
  if (!from || !to) throw new Error('Player not found');
  if (areAllied(state, fromPlayerId, toPlayerId)) {
    throw new Error('Already allied with this player');
  }
  const duplicate = state.allianceOffers.find(
    (o) =>
      (o.fromPlayerId === fromPlayerId && o.toPlayerId === toPlayerId) ||
      (o.fromPlayerId === toPlayerId && o.toPlayerId === fromPlayerId),
  );
  if (duplicate) throw new Error('An alliance offer is already pending');

  const offer: AllianceOffer = {
    id: makeFxId('ally-offer'),
    fromPlayerId,
    toPlayerId,
    createdAt: Date.now(),
  };
  state.allianceOffers.push(offer);
  pushChaosLog(
    state,
    `🤝 ${from.nickname} offered a 4-turn Truce to ${to.nickname}.`,
    from.color ?? undefined,
    from.nickname,
  );
  return offer;
}

export function respondAlliance(
  state: GameState,
  playerId: string,
  offerId: string,
  accept: boolean,
): void {
  const idx = state.allianceOffers.findIndex((o) => o.id === offerId && o.toPlayerId === playerId);
  if (idx < 0) throw new Error('Alliance offer not found');
  const [offer] = state.allianceOffers.splice(idx, 1);
  const from = state.players.find((p) => p.id === offer.fromPlayerId);
  const to = state.players.find((p) => p.id === offer.toPlayerId);
  if (!from || !to) return;

  if (accept) {
    state.alliances.push({
      id: makeFxId('ally'),
      players: [offer.fromPlayerId, offer.toPlayerId],
      expiresAtTurn: state.turnCount + 4 * Math.max(2, state.turnOrder.length),
    });
    pushChaosLog(
      state,
      `🤝 ${from.nickname} and ${to.nickname} formed an Alliance!`,
      to.color ?? undefined,
      to.nickname,
    );
  } else {
    pushChaosLog(
      state,
      `🚫 ${to.nickname} declined ${from.nickname}'s truce offer.`,
      to.color ?? undefined,
      to.nickname,
    );
  }
}

export function offerTrade(
  state: GameState,
  fromPlayerId: string,
  toPlayerId: string,
  offerPowerUp: PowerUpType | null,
  requestPowerUp: PowerUpType | null,
  offerPoints = 0,
): TradeOffer {
  if (state.phase !== 'playing' || !state.config.tradeEnabled) {
    throw new Error('Trading is not enabled');
  }
  if (fromPlayerId === toPlayerId) throw new Error('Cannot trade with yourself');
  const from = state.players.find((p) => p.id === fromPlayerId && !p.isSpectator && !p.removed);
  const to = state.players.find((p) => p.id === toPlayerId && !p.isSpectator && !p.removed);
  if (!from || !to) throw new Error('Player not found');
  const pts = Math.max(0, Math.min(200, Math.floor(offerPoints)));
  if (!offerPowerUp && pts <= 0) {
    throw new Error('Offer at least one card or some points');
  }
  if (offerPowerUp && !from.powerUps.includes(offerPowerUp)) {
    throw new Error('You do not have that power-up to offer');
  }
  if (pts > from.stats.points) {
    throw new Error('Insufficient points to offer');
  }
  if (requestPowerUp && !to.powerUps.includes(requestPowerUp)) {
    throw new Error(`${to.nickname} does not have that power-up`);
  }

  const trade: TradeOffer = {
    id: makeFxId('trade'),
    fromPlayerId,
    toPlayerId,
    offerPowerUp,
    offerPoints: pts,
    requestPowerUp,
    requestPoints: 0,
    createdAt: Date.now(),
  };
  state.tradeOffers.push(trade);
  pushChaosLog(
    state,
    `💱 ${from.nickname} sent a trade offer to ${to.nickname}.`,
    from.color ?? undefined,
    from.nickname,
  );
  return trade;
}

export function respondTrade(
  state: GameState,
  playerId: string,
  tradeId: string,
  accept: boolean,
): void {
  const idx = state.tradeOffers.findIndex((t) => t.id === tradeId && t.toPlayerId === playerId);
  if (idx < 0) throw new Error('Trade offer not found');
  const [trade] = state.tradeOffers.splice(idx, 1);
  const from = state.players.find((p) => p.id === trade.fromPlayerId);
  const to = state.players.find((p) => p.id === trade.toPlayerId);
  if (!from || !to) return;

  if (!accept) {
    pushChaosLog(
      state,
      `❌ ${to.nickname} declined ${from.nickname}'s trade offer.`,
      to.color ?? undefined,
      to.nickname,
    );
    return;
  }

  // Re-validate atomic balances at execution time
  if (trade.offerPowerUp && !from.powerUps.includes(trade.offerPowerUp)) {
    throw new Error('Sender no longer has that power-up');
  }
  if (trade.offerPoints > from.stats.points) {
    throw new Error('Sender no longer has enough points');
  }
  if (trade.requestPowerUp && !to.powerUps.includes(trade.requestPowerUp)) {
    throw new Error('You no longer have the requested power-up');
  }

  if (trade.offerPowerUp) {
    const fi = from.powerUps.indexOf(trade.offerPowerUp);
    from.powerUps.splice(fi, 1);
    if (to.powerUps.length < 3) to.powerUps.push(trade.offerPowerUp);
  }
  if (trade.requestPowerUp) {
    const ti = to.powerUps.indexOf(trade.requestPowerUp);
    to.powerUps.splice(ti, 1);
    if (from.powerUps.length < 3) from.powerUps.push(trade.requestPowerUp);
  }
  if (trade.offerPoints > 0) {
    from.stats.points -= trade.offerPoints;
    to.stats.points += trade.offerPoints;
  }

  pushChaosLog(
    state,
    `🤝 Trade completed between ${from.nickname} and ${to.nickname}!`,
    to.color ?? undefined,
    to.nickname,
  );
  checkNonClassicWinConditions(state);
}

export function sendPlea(
  state: GameState,
  fromPlayerId: string,
  toPlayerId: string,
  message: string,
): PleaRequest {
  if (state.phase !== 'playing' || !state.config.pleadEnabled) {
    throw new Error('Mercy pleas are not enabled');
  }
  if (fromPlayerId === toPlayerId) throw new Error('Cannot plead to yourself');
  const from = state.players.find((p) => p.id === fromPlayerId && !p.isSpectator && !p.removed);
  const to = state.players.find((p) => p.id === toPlayerId && !p.isSpectator && !p.removed);
  if (!from || !to) throw new Error('Player not found');

  const trimmed = message.trim().slice(0, 120) || 'Please spare my pin! 🙏';
  const plea: PleaRequest = {
    id: makeFxId('plea'),
    fromPlayerId,
    toPlayerId,
    message: trimmed,
    offerPoints: 0,
    createdAt: Date.now(),
  };
  state.pleaRequests.push(plea);
  pushChaosLog(
    state,
    `🙏 ${from.nickname} pleaded to ${to.nickname}: "${trimmed}"`,
    from.color ?? undefined,
    from.nickname,
  );
  return plea;
}

export function respondPlea(
  state: GameState,
  playerId: string,
  pleaId: string,
  grantMercy: boolean,
): void {
  const idx = state.pleaRequests.findIndex((p) => p.id === pleaId && p.toPlayerId === playerId);
  if (idx < 0) throw new Error('Plea not found');
  const [plea] = state.pleaRequests.splice(idx, 1);
  const from = state.players.find((p) => p.id === plea.fromPlayerId);
  const to = state.players.find((p) => p.id === plea.toPlayerId);
  if (!from || !to) return;

  if (grantMercy) {
    state.alliances.push({
      id: makeFxId('mercy'),
      players: [plea.fromPlayerId, plea.toPlayerId],
      expiresAtTurn: state.turnCount + Math.max(2, state.turnOrder.length),
    });
    to.stats.merciesGranted += 1;
    to.stats.points += DEFAULT_CHAOS_CONFIG.scoring.mercyPoints;
    recordChaosEffect(state, {
      type: 'mercy',
      color: to.color ?? undefined,
      title: '🕊️ MERCY GRANTED!',
      subtitle: `${to.nickname} spared ${from.nickname} for 1 round! (+${DEFAULT_CHAOS_CONFIG.scoring.mercyPoints} pts)`,
    });
    pushChaosLog(
      state,
      `🕊️ ${to.nickname} showed mercy to ${from.nickname} (1-round protection + ${DEFAULT_CHAOS_CONFIG.scoring.mercyPoints} pts)!`,
      to.color ?? undefined,
      to.nickname,
    );
    checkNonClassicWinConditions(state);
  } else {
    pushChaosLog(
      state,
      `😈 ${to.nickname} showed NO MERCY to ${from.nickname}!`,
      to.color ?? undefined,
      to.nickname,
    );
  }
}
