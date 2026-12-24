import { describe, expect, it } from 'vitest';
import {
  FINISHED_PROGRESS,
  MAIN_TRACK_COORDS,
  SAFE_TRACK_INDICES,
  START_TRACK_INDEX,
  activatePowerUp,
  applyDiceRoll,
  applyTokenMove,
  createLobbyGameState,
  createTokensForColor,
  getCurrentPlayer,
  getLegalMoves,
  handleTurnTimeout,
  progressToTrackIndex,
  removePlayerFromMatch,
  selectMostAdvancedLegalMove,
  startGame,
} from '../src/shared/index.js';
import type { Color, GameState, PlayerState } from '../src/shared/index.js';
import { createEmptyStats } from '../src/shared/engine.js';

function makePlayer(id: string, nickname: string, color: Color): PlayerState {
  return {
    id,
    nickname,
    avatar: '🦊',
    color,
    isSpectator: false,
    isHost: id === 'p1',
    isReady: true,
    connected: true,
    disconnectedAt: null,
    removed: false,
    tokens: createTokensForColor(color),
    pinClasses: ['standard', 'bishop', 'sniper', 'ninja'],
    powerUps: [],
    stats: createEmptyStats(),
    finishRank: null,
    bounty: 0,
  };
}

function setupTwoPlayerGame(configOverrides = {}): GameState {
  const state = createLobbyGameState('TEST99', configOverrides);
  state.players.push(makePlayer('p1', 'Alice', 'red'));
  state.players.push(makePlayer('p2', 'Bob', 'green'));
  startGame(state, 1000);
  return state;
}

describe('Board geometry', () => {
  it('has 52 unique outer track coordinates with adjacent steps', () => {
    expect(MAIN_TRACK_COORDS).toHaveLength(52);
    const seen = new Set(MAIN_TRACK_COORDS.map((c) => `${c.row},${c.col}`));
    expect(seen.size).toBe(52);

    for (let i = 0; i < 52; i++) {
      const a = MAIN_TRACK_COORDS[i];
      const b = MAIN_TRACK_COORDS[(i + 1) % 52];
      const manhattan = Math.abs(a.row - b.row) + Math.abs(a.col - b.col);
      // Corner turns around (6,5)->(5,6) etc. have Manhattan distance 2 (diagonal step)
      expect(manhattan === 1 || manhattan === 2).toBe(true);
    }
  });

  it('maps start squares and home turn squares accurately', () => {
    expect(progressToTrackIndex('red', 0)).toBe(START_TRACK_INDEX.red);
    expect(progressToTrackIndex('green', 0)).toBe(START_TRACK_INDEX.green);
    expect(progressToTrackIndex('yellow', 0)).toBe(START_TRACK_INDEX.yellow);
    expect(progressToTrackIndex('blue', 0)).toBe(START_TRACK_INDEX.blue);

    // At progress 50, each color is on the square right before its home column
    expect(MAIN_TRACK_COORDS[progressToTrackIndex('red', 50)!]).toEqual({ row: 7, col: 0 });
    expect(MAIN_TRACK_COORDS[progressToTrackIndex('green', 50)!]).toEqual({ row: 0, col: 7 });
    expect(MAIN_TRACK_COORDS[progressToTrackIndex('yellow', 50)!]).toEqual({ row: 7, col: 14 });
    expect(MAIN_TRACK_COORDS[progressToTrackIndex('blue', 50)!]).toEqual({ row: 14, col: 7 });
  });
});

describe('Core Ludo rules', () => {
  it('requires a 6 to bring a token out of the yard and auto-skips if no move is possible', () => {
    const state = setupTwoPlayerGame();
    expect(getCurrentPlayer(state)?.id).toBe('p1');

    const rollOutcome = applyDiceRoll(state, 'p1', 4, 2000);
    expect(rollOutcome.autoSkipped).toBe(true);
    expect(rollOutcome.legalMoves).toHaveLength(0);
    expect(state.lastRoll?.roll).toBe(4);
    expect(state.lastRoll?.autoSkipped).toBe(true);
    expect(getCurrentPlayer(state)?.id).toBe('p2');
  });

  it('brings token out on 6 and grants an extra turn', () => {
    const state = setupTwoPlayerGame();
    const rollOutcome = applyDiceRoll(state, 'p1', 6, 2000);
    expect(rollOutcome.autoSkipped).toBe(false);
    expect(rollOutcome.legalMoves).toHaveLength(4);

    const moveResult = applyTokenMove(state, 'p1', 0, undefined, 3000);
    expect(moveResult.toProgress).toBe(0);
    expect(moveResult.grantedExtraTurn).toBe(true);
    expect(getCurrentPlayer(state)?.id).toBe('p1');
    expect(state.turnPhase).toBe('waiting_for_roll');
  });

  it('forfeits turn on three consecutive 6s', () => {
    const state = setupTwoPlayerGame();
    // Put a token on track so 6 is playable
    state.players[0].tokens[0].progress = 1;

    applyDiceRoll(state, 'p1', 6, 2000);
    applyTokenMove(state, 'p1', 0, undefined, 2500);
    expect(getCurrentPlayer(state)?.id).toBe('p1');

    applyDiceRoll(state, 'p1', 6, 3000);
    applyTokenMove(state, 'p1', 0, undefined, 3500);
    expect(getCurrentPlayer(state)?.id).toBe('p1');

    const thirdSix = applyDiceRoll(state, 'p1', 6, 4000);
    expect(thirdSix.forfeitedThreeSixes).toBe(true);
    expect(getCurrentPlayer(state)?.id).toBe('p2');
    expect(state.players[0].stats.consecutiveSixesForfeits).toBe(1);
  });

  it('captures opponent token on non-safe squares and sends it back to yard', () => {
    const state = setupTwoPlayerGame({ bonusRollOnCaptureOrHome: true });
    // Red at progress 15 -> global track 15
    state.players[0].tokens[0].progress = 12;
    // Green at progress 2 -> global track (13 + 2) = 15 (non-safe!)
    state.players[1].tokens[0].progress = 2;
    expect(SAFE_TRACK_INDICES.has(15)).toBe(false);

    applyDiceRoll(state, 'p1', 3, 2000);
    const res = applyTokenMove(state, 'p1', 0, undefined, 2500);
    expect(res.captured).toHaveLength(1);
    expect(res.captured[0].color).toBe('green');
    expect(state.players[1].tokens[0].progress).toBe(-1);
    expect(state.players[0].stats.captures).toBe(1);
    expect(res.grantedExtraTurn).toBe(true);
  });

  it('protects tokens on star squares and start squares from capture', () => {
    const state = setupTwoPlayerGame();
    // Red at progress 5, Green at progress 47 -> wait: Green start is 13.
    // Star square at track index 8: Red progress 8, Green progress (8 - 13 + 52) = 47
    state.players[0].tokens[0].progress = 5;
    state.players[1].tokens[0].progress = 47;
    expect(progressToTrackIndex('green', 47)).toBe(8);
    expect(SAFE_TRACK_INDICES.has(8)).toBe(true);

    applyDiceRoll(state, 'p1', 3, 2000);
    const res = applyTokenMove(state, 'p1', 0, undefined, 2500);
    expect(res.captured).toHaveLength(0);
    expect(state.players[1].tokens[0].progress).toBe(47);

    // Start square 13 (Green's start): Red at progress 10, rolls 3 -> track 13
    state.turnPhase = 'waiting_for_roll';
    state.currentTurnIndex = 0;
    state.players[0].tokens[0].progress = 10;
    state.players[1].tokens[1].progress = 0; // track 13
    applyDiceRoll(state, 'p1', 3, 3000);
    const res2 = applyTokenMove(state, 'p1', 0, undefined, 3500);
    expect(res2.captured).toHaveLength(0);
    expect(state.players[1].tokens[1].progress).toBe(0);
  });

  it('requires an exact roll to enter home (56)', () => {
    const state = setupTwoPlayerGame();
    state.players[0].tokens[0].progress = 54; // needs 2 to finish

    const roll3 = applyDiceRoll(state, 'p1', 3, 2000);
    expect(roll3.autoSkipped).toBe(true);
    expect(state.players[0].tokens[0].progress).toBe(54);

    // Bob plays and skips
    applyDiceRoll(state, 'p2', 1, 3000);

    const roll2 = applyDiceRoll(state, 'p1', 2, 4000);
    expect(roll2.legalMoves).toHaveLength(1);
    const res = applyTokenMove(state, 'p1', 0, undefined, 4500);
    expect(res.toProgress).toBe(FINISHED_PROGRESS);
    expect(res.reachedHome).toBe(true);
  });

  it('supports continuing for 2nd/3rd place and ends when 1 player remains', () => {
    const state = createLobbyGameState('RANK3', { continueAfterFirstWin: true });
    state.players.push(makePlayer('p1', 'Alice', 'red'));
    state.players.push(makePlayer('p2', 'Bob', 'green'));
    state.players.push(makePlayer('p3', 'Cara', 'yellow'));
    startGame(state, 1000);

    // Alice has 3 tokens finished, 1 at 55
    state.players[0].tokens.forEach((t, i) => {
      t.progress = i < 3 ? 56 : 55;
    });
    applyDiceRoll(state, 'p1', 1, 2000);
    const winMove = applyTokenMove(state, 'p1', 3, undefined, 2500);
    expect(winMove.playerFinished).toBe(true);
    expect(winMove.finishRank).toBe(1);
    // Game continues for 2nd and 3rd!
    expect(state.phase).toBe('playing');
    expect(getCurrentPlayer(state)?.id).toBe('p2');

    // Bob finishes -> Cara automatically gets 3rd and game ends
    state.players[1].tokens.forEach((t, i) => {
      t.progress = i < 3 ? 56 : 55;
    });
    applyDiceRoll(state, 'p2', 1, 3000);
    const secondWin = applyTokenMove(state, 'p2', 3, undefined, 3500);
    expect(secondWin.finishRank).toBe(2);
    expect(state.phase).toBe('finished');
    expect(state.rankings).toEqual(['red', 'green', 'yellow']);
    expect(state.players[2].finishRank).toBe(3);
  });
});

describe('House rules and Power-ups', () => {
  it('enforces stack-as-block rule when blockRule is enabled', () => {
    const state = setupTwoPlayerGame({ blockRule: true });
    // Green stacks two tokens at progress 2 -> global track 15
    state.players[1].tokens[0].progress = 2;
    state.players[1].tokens[1].progress = 2;

    // Red at progress 13 -> needs 2 to land on 15, or 4 to pass 15
    state.players[0].tokens[0].progress = 13;

    const movesOn2 = getLegalMoves(state, state.players[0], 2);
    expect(movesOn2).toHaveLength(0);

    const movesOn4 = getLegalMoves(state, state.players[0], 4);
    expect(movesOn4).toHaveLength(0);

    // Move of 1 (to track 14) is legal
    const movesOn1 = getLegalMoves(state, state.players[0], 1);
    expect(movesOn1).toHaveLength(1);
  });

  it('shield power-up protects a token from capture and absorbs the hit', () => {
    const state = setupTwoPlayerGame({ powerUpsEnabled: true });
    state.players[0].tokens[0].progress = 12; // track 12
    state.players[1].tokens[0].progress = 15; // track 28
    state.players[0].powerUps.push('shield');

    activatePowerUp(state, 'p1', 'shield');
    applyDiceRoll(state, 'p1', 2, 2000);
    applyTokenMove(state, 'p1', 0, undefined, 2500); // Red moves to track 14 with shield

    expect(state.players[0].tokens[0].shieldedUntilTurn).not.toBeNull();

    // Now Bob at Green progress 0 (track 13) rolls 1 -> lands on track 14
    state.players[1].tokens[1].progress = 0;
    applyDiceRoll(state, 'p2', 1, 3000);
    const bobMove = applyTokenMove(state, 'p2', 1, undefined, 3500);

    expect(bobMove.captured).toHaveLength(0);
    expect(bobMove.blockedByShield).toHaveLength(1);
    expect(state.players[0].tokens[0].progress).toBe(14);
    expect(state.players[0].tokens[0].shieldedUntilTurn).toBeNull();
  });

  it('double_step power-up doubles movement distance once', () => {
    const state = setupTwoPlayerGame({ powerUpsEnabled: true });
    state.players[0].tokens[0].progress = 2;
    state.players[0].powerUps.push('double_step');

    applyDiceRoll(state, 'p1', 4, 2000);
    activatePowerUp(state, 'p1', 'double_step');
    const res = applyTokenMove(state, 'p1', 0, undefined, 2500);
    expect(res.toProgress).toBe(10); // 2 + (4 * 2)
    expect(res.powerUpUsed).toBe('double_step');
  });

  it('handles turn timeout and player removal gracefully', () => {
    const state = setupTwoPlayerGame();
    handleTurnTimeout(state, 5000);
    expect(getCurrentPlayer(state)?.id).toBe('p2');
    expect(state.players[0].stats.skippedTurns).toBe(1);

    removePlayerFromMatch(state, 'p2', 6000);
    expect(state.phase).toBe('finished');
    expect(state.rankings).toEqual(['red']);
  });

  it('auto-rolls and moves the most advanced pin on turn timeout', () => {
    const state = setupTwoPlayerGame({ turnTimerSeconds: 15 });
    state.players[0].tokens[0].progress = 8;
    state.players[0].tokens[1].progress = 32; // most advanced pin out
    state.players[0].tokens[2].progress = -1; // yard

    const moveRes = handleTurnTimeout(state, 16000, 4);
    expect(moveRes).not.toBeNull();
    expect(moveRes!.tokenId).toBe(1);
    expect(state.players[0].tokens[1].progress).toBe(36);
    expect(state.players[0].tokens[0].progress).toBe(8);
    expect(getCurrentPlayer(state)?.id).toBe('p2');
  });

  it('auto-moves most advanced legal pin if timer expires during waiting_for_move', () => {
    const state = setupTwoPlayerGame({ turnTimerSeconds: 15 });
    state.players[0].tokens[0].progress = 12;
    state.players[0].tokens[1].progress = 53; // needs 3 to finish
    state.players[0].tokens[2].progress = 28;

    // Roll 5: token 1 (53) cannot move (overshoots 56), so most advanced legal pin is token 2 (28)
    applyDiceRoll(state, 'p1', 5, 2000);
    expect(selectMostAdvancedLegalMove(state.legalMoves)?.tokenId).toBe(2);

    const moveRes = handleTurnTimeout(state, 17000);
    expect(moveRes).not.toBeNull();
    expect(moveRes!.tokenId).toBe(2);
    expect(state.players[0].tokens[2].progress).toBe(33);
    expect(getCurrentPlayer(state)?.id).toBe('p2');
  });
});
