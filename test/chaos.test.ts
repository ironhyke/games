import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CHAOS_CONFIG,
  FINISHED_PROGRESS,
  SAFE_TRACK_INDICES,
  advanceTurn,
  applyDiceRoll,
  applyPinAbility,
  applyTokenMove,
  areAllied,
  createLobbyGameState,
  createTokensForColor,
  getModePreset,
  getSnipeTargets,
  offerTrade,
  proposeAlliance,
  respondAlliance,
  respondPlea,
  respondTrade,
  selectPinClassesForPlayer,
  sendPlea,
  startGame,
} from '../src/shared/index.js';
import type { Color, GameState, PinClass, PlayerState, RoomConfig } from '../src/shared/index.js';
import { createEmptyStats } from '../src/shared/engine.js';

function makePlayer(
  id: string,
  nickname: string,
  color: Color,
  pinClasses: [PinClass, PinClass, PinClass, PinClass] = ['standard', 'bishop', 'sniper', 'ninja'],
): PlayerState {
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
    tokens: createTokensForColor(color, pinClasses, true),
    pinClasses,
    powerUps: [],
    stats: createEmptyStats(),
    finishRank: null,
    bounty: 0,
  };
}

function setupChaosGame(overrides: Partial<RoomConfig> = {}): GameState {
  const preset = getModePreset('total_chaos');
  const state = createLobbyGameState('CHAOS1', { ...preset, ...overrides });
  state.players.push(makePlayer('p1', 'Alice', 'red'));
  state.players.push(makePlayer('p2', 'Bob', 'green'));
  startGame(state, 1000);
  return state;
}

describe('Chaos Ludo Rules Engine', () => {
  it('applies mode presets cleanly while keeping classic defaults isolated', () => {
    const classic = getModePreset('classic');
    expect(classic.pinClassesEnabled).toBe(false);
    expect(classic.chaosTilesEnabled).toBe(false);
    expect(classic.shortTrackEnabled).toBe(false);

    const speed = getModePreset('speed_chaos');
    expect(speed.turnTimerSeconds).toBe(10);
    expect(speed.shortTrackEnabled).toBe(true);

    const total = getModePreset('total_chaos');
    expect(total.pinClassesEnabled).toBe(true);
    expect(total.stormEnabled).toBe(true);
    expect(total.portalsEnabled).toBe(true);
  });

  it('supports Speed Chaos shorter track home-column turn at step 24', () => {
    const state = setupChaosGame({
      ...getModePreset('speed_chaos'),
      chaosTilesEnabled: false,
      portalsEnabled: false,
    });
    state.players[0].tokens[0].progress = 23;

    const outcome = applyDiceRoll(state, 'p1', 3, 2000);
    expect(outcome.legalMoves).toHaveLength(1);
    expect(outcome.legalMoves[0].toProgress).toBe(52); // 23 -> 24 -> 51 -> 52

    const move = applyTokenMove(state, 'p1', 0, undefined, 2100);
    expect(move.pathProgresses).toEqual([24, 51, 52]);

    // Advance past p2's turn back to p1 at step 52, rolling 4 lands exactly on FINISHED_PROGRESS (56)
    advanceTurn(state, 2200); // p2 -> p1
    const homeRoll = applyDiceRoll(state, 'p1', 4, 2400);
    expect(homeRoll.legalMoves.some((m) => m.toProgress === FINISHED_PROGRESS)).toBe(true);
  });

  it('allows Sniper & Bishop abilities with safe-square checks, cooldowns, and limited charges', () => {
    const state = setupChaosGame({
      chaosTilesEnabled: false,
      portalsEnabled: false,
      stormEnabled: false,
    });
    // p1 token 1 is bishop, token 2 is sniper
    const attackerBishop = state.players[0].tokens[1];
    const attackerSniper = state.players[0].tokens[2];
    const victimPin = state.players[1].tokens[0];

    // Put Red sniper on trackIndex 15 (Green start is 13, Red progress 15 -> track 15)
    // Put Green victim on trackIndex 19 (progress 6 for Green -> 13+6=19, same forward distance 4, safe? No!)
    attackerSniper.progress = 15;
    victimPin.progress = 6; // trackIndex 19, not in SAFE_TRACK_INDICES
    expect(SAFE_TRACK_INDICES.has(19)).toBe(false);

    const targets = getSnipeTargets(state, state.players[0], 2);
    expect(targets).toHaveLength(1);
    expect(targets[0].color).toBe('green');
    expect(targets[0].tokenId).toBe(0);

    const usesBefore = attackerSniper.abilityUsesLeft;
    const fx = applyPinAbility(state, 'p1', 2, 'green', 0);
    expect(fx.effect.type).toBe('snipe_laser');
    expect(fx.captured?.progressLost).toBe(6);
    expect(victimPin.progress).toBe(-1);
    expect(attackerSniper.abilityUsesLeft).toBe(usesBefore - 1);

    // Cooldown prevents immediate reuse
    expect(() => applyPinAbility(state, 'p1', 2, 'green', 0)).toThrow(/cooldown/i);

    // Safe square cannot be sniped
    attackerBishop.progress = 1; // Red trackIndex 1
    victimPin.progress = 8; // Green trackIndex (13+8)%52 = 21 (Star square!)
    expect(SAFE_TRACK_INDICES.has(21)).toBe(true);
    expect(getSnipeTargets(state, state.players[0], 1)).toHaveLength(0);
  });

  it('handles alliances, betrayals, bounties, trades, and mercy pleas', () => {
    const state = setupChaosGame({
      ...getModePreset('betrayal'),
      chaosTilesEnabled: false,
      portalsEnabled: false,
    });
    const alice = state.players[0];
    const bob = state.players[1];

    // Form alliance
    const offer = proposeAlliance(state, 'p1', 'p2');
    respondAlliance(state, 'p2', offer.id, true);
    expect(areAllied(state, 'p1', 'p2')).toBe(true);

    // Betrayal on capture deducts points and adds bounty
    alice.stats.points = 100;
    alice.tokens[0].progress = 15; // trackIndex 15
    bob.tokens[0].progress = 4; // Green trackIndex 13+4=17
    applyDiceRoll(state, 'p1', 2, 2000);
    applyTokenMove(state, 'p1', 0, undefined, 2100);

    expect(areAllied(state, 'p1', 'p2')).toBe(false);
    expect(alice.stats.betrayals).toBe(1);
    expect(alice.bounty).toBe(DEFAULT_CHAOS_CONFIG.scoring.bountyBonus);

    // Atomic trade swap
    alice.powerUps.push('double_step');
    bob.powerUps.push('shield');
    const trade = offerTrade(state, 'p1', 'p2', 'double_step', 'shield', 10);
    const alicePtsBefore = alice.stats.points;
    const bobPtsBefore = bob.stats.points;
    respondTrade(state, 'p2', trade.id, true);
    expect(alice.powerUps).toContain('shield');
    expect(bob.powerUps).toContain('double_step');
    expect(alice.stats.points).toBe(alicePtsBefore - 10);
    expect(bob.stats.points).toBe(bobPtsBefore + 10);

    // Mercy plea grants 1-round alliance & points
    const plea = sendPlea(state, 'p2', 'p1', 'Spare my pin!');
    respondPlea(state, 'p1', plea.id, true);
    expect(alice.stats.merciesGranted).toBe(1);
    expect(areAllied(state, 'p1', 'p2')).toBe(true);
  });

  it('triggers portals, chaos bomb knockback, storm strikes, and custom win conditions', () => {
    const state = setupChaosGame({
      winCondition: 'points',
      portalsEnabled: true,
      chaosTilesEnabled: true,
      stormEnabled: true,
      catchUpLootEnabled: true,
    });
    const alice = state.players[0];

    // Portal: Red step 3 + roll 2 -> 5 -> warps to partner trackIndex 31!
    alice.tokens[0].progress = 3;
    applyDiceRoll(state, 'p1', 2, 2000);
    const portalMove = applyTokenMove(state, 'p1', 0, () => 'shield', 2100);
    expect(portalMove.toProgress).toBe(31);
    expect(alice.stats.portalsUsed).toBe(1);

    // Bomb knockback vs Tank immunity: trackIndex 17 has a bomb in chaosConfig.json
    const tankToken = alice.tokens[1];
    tankToken.pinClass = 'tank';
    tankToken.progress = 1;
    // Standard pin gets blown back after skipping p2's turn back to p1
    alice.tokens[0].progress = 15; // Red step 15 -> roll 2 -> step 17 (bomb!)
    advanceTurn(state, 2200, () => 0, () => 'shield');
    applyDiceRoll(state, 'p1', 2, 2400);
    const bombMove = applyTokenMove(state, 'p1', 0, () => 'shield', 2500);
    expect(alice.stats.bombsHit).toBe(1);
    expect(bombMove.toProgress).toBe(12); // bounced back from 17 by 5 steps -> 12

    // Points victory trigger
    alice.stats.points = DEFAULT_CHAOS_CONFIG.scoring.targetScore - 10;
    alice.tokens[0].progress = 54;
    advanceTurn(state, 2600, () => 0, () => 'shield');
    applyDiceRoll(state, 'p1', 2, 2800);
    applyTokenMove(state, 'p1', 0, () => 'shield', 2900);
    expect(state.phase).toBe('finished');
    expect(state.rankings[0]).toBe('red');
  });

  it('supports last_pin_standing elimination win condition and lobby pin class selection', () => {
    const lobby = createLobbyGameState('LPS001', getModePreset('total_chaos'));
    lobby.players.push(makePlayer('p1', 'Alice', 'red'));
    lobby.players.push(makePlayer('p2', 'Bob', 'green'));
    selectPinClassesForPlayer(lobby, 'p1', ['tank', 'tank', 'sniper', 'sniper']);
    expect(lobby.players[0].pinClasses).toEqual(['tank', 'tank', 'sniper', 'sniper']);

    lobby.config.winCondition = 'last_pin_standing';
    startGame(lobby, 1000);

    // Eliminate 3 of Bob's pins directly to test final capture winning the match
    const bob = lobby.players[1];
    bob.tokens[1].eliminated = true;
    bob.tokens[2].eliminated = true;
    bob.tokens[3].eliminated = true;

    const alice = lobby.players[0];
    alice.tokens[0].progress = 15; // trackIndex 15
    bob.tokens[0].progress = 4; // Green trackIndex 17

    applyDiceRoll(lobby, 'p1', 2, 2000);
    applyTokenMove(lobby, 'p1', 0, undefined, 2100);

    expect(bob.tokens[0].eliminated).toBe(true);
    expect(lobby.phase).toBe('finished');
    expect(lobby.rankings[0]).toBe('red');
  });
});
