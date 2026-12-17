import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  ALLOWED_EMOJIS,
  ChatMessage,
  Color,
  EmojiReaction,
  GameState,
  PowerUpType,
  computePlayerTitles,
} from '../shared/index.js';
import {
  Clock,
  Crown,
  Flame,
  LogOut,
  MessageCircle,
  ScrollText,
  Send,
  Shield,
  Sparkles,
  UserX,
  Zap,
} from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { Dice3D } from './Dice3D';
import { BoardTheme, LudoBoard } from './LudoBoard';
import { WinnerModal } from './WinnerModal';

interface GameScreenProps {
  state: GameState;
  myPlayerId: string;
  boardTheme: BoardTheme;
  chatMessages: ChatMessage[];
  reactions: EmojiReaction[];
  error: string | null;
  onRollDice: () => void;
  onMoveToken: (tokenId: number) => void;
  onUsePowerUp: (powerUp: PowerUpType) => void;
  onSendChat: (text: string) => void;
  onSendEmoji: (emoji: string) => void;
  onRemovePlayer: (playerId: string) => void;
  onRematch: (toLobby: boolean) => void;
  onLeaveRoom: () => void;
}

const COLOR_HEX: Record<Color, string> = {
  red: '#ef4444',
  green: '#10b981',
  yellow: '#f59e0b',
  blue: '#3b82f6',
};

export const GameScreen: React.FC<GameScreenProps> = ({
  state,
  myPlayerId,
  boardTheme,
  chatMessages,
  reactions,
  error,
  onRollDice,
  onMoveToken,
  onUsePowerUp,
  onSendChat,
  onSendEmoji,
  onRemovePlayer,
  onRematch,
  onLeaveRoom,
}) => {
  const [rollingDice, setRollingDice] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [chatText, setChatText] = useState('');
  const [activeTab, setActiveTab] = useState<'log' | 'chat' | 'audit'>('log');
  const prevLogLen = useRef(0);
  const prevWinCount = useRef(0);
  const prevRollId = useRef<string | null>(null);

  const me = state.players.find((p) => p.id === myPlayerId);
  const isHost = Boolean(me?.isHost);
  const currentColor = state.turnOrder[state.currentTurnIndex] ?? null;
  const currentPlayer = state.players.find((p) => p.color === currentColor && !p.removed) ?? null;
  const isMyTurn = state.phase === 'playing' && currentPlayer?.id === myPlayerId;
  const canRoll = isMyTurn && state.turnPhase === 'waiting_for_roll' && !rollingDice;
  const displayedDiceValue = state.currentRoll ?? state.lastRoll?.roll ?? null;

  const liveTitles = useMemo(() => computePlayerTitles(state.players), [state.players]);

  // Animate dice whenever ANY player in the room rolls
  useEffect(() => {
    const rollId = state.lastRoll?.id ?? null;
    if (!rollId || rollId === prevRollId.current) return;
    prevRollId.current = rollId;
    setRollingDice(true);
    const t = window.setTimeout(() => setRollingDice(false), 360);
    return () => clearTimeout(t);
  }, [state.lastRoll?.id]);

  // Countdown timer synced to server deadline
  useEffect(() => {
    if (!state.turnDeadlineAt || state.phase !== 'playing') {
      setSecondsLeft(null);
      return;
    }
    const update = () => {
      const diff = Math.max(0, Math.ceil((state.turnDeadlineAt! - Date.now()) / 1000));
      setSecondsLeft(diff);
    };
    update();
    const id = window.setInterval(update, 250);
    return () => clearInterval(id);
  }, [state.turnDeadlineAt, state.phase]);

  // Sound feedback for rolls & wins
  useEffect(() => {
    if (state.logs.length > prevLogLen.current) {
      const newest = state.logs.slice(prevLogLen.current);
      for (const entry of newest) {
        if (entry.type === 'roll' && entry.roll) {
          soundEngine.playDiceLand(entry.roll);
        } else if (entry.type === 'powerup') {
          soundEngine.playPowerUp();
        }
      }
      prevLogLen.current = state.logs.length;
    }
  }, [state.logs]);

  // Confetti when a player wins
  useEffect(() => {
    if (state.rankings.length > prevWinCount.current) {
      prevWinCount.current = state.rankings.length;
      soundEngine.playWinFanfare();
      confetti({ particleCount: 95, spread: 75, origin: { y: 0.6 } });
    } else if (state.rankings.length === 0) {
      prevWinCount.current = 0;
    }
  }, [state.rankings.length]);

  const handleRollClick = () => {
    if (!canRoll) return;
    setRollingDice(true);
    soundEngine.playDiceRoll();
    window.setTimeout(() => {
      onRollDice();
      window.setTimeout(() => setRollingDice(false), 320);
    }, 340);
  };

  const handleHopStep = useCallback((stepIdx: number) => {
    soundEngine.playHop(stepIdx);
  }, []);

  const handleMoveAnimDone = useCallback(() => {
    if (!state.lastMove) return;
    if (state.lastMove.captured.length > 0) {
      soundEngine.playCaptureBonk();
    }
    if (state.lastMove.reachedHome) {
      soundEngine.playHomeChime();
      confetti({ particleCount: 45, spread: 55, origin: { y: 0.65 } });
    }
  }, [state.lastMove]);

  const turnPrompt = useMemo(() => {
    if (state.phase === 'finished') return 'Match complete!';
    if (!currentPlayer) return 'Waiting...';
    if (isMyTurn) {
      if (state.turnPhase === 'waiting_for_roll') {
        return state.consecutiveSixes > 0
          ? `Bonus roll! (${state.consecutiveSixes}/3 sixes) Tap the dice!`
          : 'Your turn — roll the dice!';
      }
      if (
        state.config.autoMoveSingleOption &&
        state.legalMoves.length === 1 &&
        !(
          state.config.powerUpsEnabled &&
          me &&
          me.powerUps.length > 0 &&
          !state.activeDoubleStep &&
          !state.pendingShield
        )
      ) {
        return `You rolled ${state.currentRoll} — moving your only piece...`;
      }
      return `You rolled ${state.currentRoll}${state.activeDoubleStep ? ' (2x!)' : ''}! Pick a highlighted token.`;
    }
    if (!currentPlayer.connected) {
      return `${currentPlayer.nickname} disconnected (auto-skipping soon)...`;
    }
    if (state.turnPhase === 'waiting_for_roll') {
      return `Waiting for ${currentPlayer.nickname} to roll...`;
    }
    return `${currentPlayer.nickname} rolled ${state.currentRoll} — choosing token...`;
  }, [
    state.phase,
    state.turnPhase,
    state.currentRoll,
    state.consecutiveSixes,
    state.activeDoubleStep,
    state.pendingShield,
    state.config.autoMoveSingleOption,
    state.config.powerUpsEnabled,
    state.legalMoves.length,
    me,
    currentPlayer,
    isMyTurn,
  ]);

  const activePlayers = state.players.filter((p) => !p.isSpectator && !p.removed);

  return (
    <div className="game-layout">
      {/* Left Column: Players & Disconnect Controls */}
      <div className="game-col-players" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="players-grid-mobile">
          {activePlayers.map((p) => {
            const isTurn = state.phase === 'playing' && p.color === currentColor;
            const homeCount = p.tokens.filter((t) => t.progress === 56).length;
            const accent = p.color ? COLOR_HEX[p.color] : 'var(--border-color)';
            const myTitles = liveTitles[p.id] ?? [];
            const canRemove = isHost && !p.connected && p.id !== myPlayerId;

            return (
              <div
                key={p.id}
                className={`player-card ${isTurn ? 'active-turn' : ''}`}
                style={{
                  borderColor: isTurn ? accent : 'var(--border-color)',
                  boxShadow: isTurn ? `0 0 22px ${accent}44` : undefined,
                  opacity: p.connected ? 1 : 0.72,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <span style={{ fontSize: '1.35rem' }}>{p.avatar}</span>
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontWeight: 800,
                          fontSize: '0.92rem',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        {p.nickname}
                        {p.isHost && <Crown size={12} color="#f59e0b" />}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', fontWeight: 700 }}>
                        <span
                          style={{
                            display: 'inline-block',
                            width: 8,
                            height: 8,
                            borderRadius: 99,
                            background: accent,
                            marginRight: 5,
                          }}
                        />
                        {homeCount}/4 Home
                        {p.finishRank ? ` • #${p.finishRank}` : ''}
                        {!p.connected ? ' • Offline' : ''}
                      </div>
                    </div>
                  </div>

                  {isTurn && (
                    <span className="badge" style={{ background: accent, color: '#fff' }}>
                      TURN
                    </span>
                  )}
                </div>

                {/* Power-up inventory & mini stats */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                    💥 {p.stats.captures} • 🎲6: {p.stats.sixes}/{p.stats.rolls}
                  </span>
                  {myTitles[0] && p.stats.rolls >= 3 && (
                    <span className="badge" style={{ background: 'var(--bg-pill)', color: 'var(--accent)', fontSize: '0.68rem' }}>
                      {myTitles[0]}
                    </span>
                  )}
                </div>

                {p.powerUps.length > 0 && (
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {p.powerUps.map((pu, idx) => (
                      <span
                        key={`${pu}-${idx}`}
                        className="badge"
                        style={{ background: 'rgba(139, 92, 246, 0.16)', color: '#8b5cf6' }}
                      >
                        {pu === 'shield' ? '🛡️ Shield' : '⚡ 2x Step'}
                      </span>
                    ))}
                  </div>
                )}

                {canRemove && (
                  <button
                    type="button"
                    className="btn btn-danger"
                    style={{ padding: '6px 10px', fontSize: '0.76rem' }}
                    onClick={() => onRemovePlayer(p.id)}
                  >
                    <UserX size={13} /> Continue without {p.nickname}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <button type="button" className="btn btn-secondary" onClick={onLeaveRoom}>
          <LogOut size={16} /> Leave Room ({state.roomCode})
        </button>
      </div>

      {/* Center Column: Compact Mobile Strip + Turn Banner + Scaled Board + Controls */}
      <div className="board-stage game-col-board">
        {/* Compact Players Strip (always visible with full board on mobile/tablet) */}
        <div className="mobile-players-strip">
          {activePlayers.map((p) => {
            const isTurn = state.phase === 'playing' && p.color === currentColor;
            const homeCount = p.tokens.filter((t) => t.progress === 56).length;
            const accent = p.color ? COLOR_HEX[p.color] : 'var(--border-color)';
            return (
              <div
                key={`strip-${p.id}`}
                className={`mini-player-pill ${isTurn ? 'active' : ''}`}
                style={{
                  borderColor: isTurn ? accent : 'var(--border-color)',
                  boxShadow: isTurn ? `0 0 14px ${accent}55` : undefined,
                  opacity: p.connected ? 1 : 0.6,
                }}
              >
                <span style={{ fontSize: '1.05rem' }}>{p.avatar}</span>
                <span className="mini-player-name">{p.nickname}</span>
                <span
                  className="mini-player-dot"
                  style={{ background: accent }}
                />
                <span style={{ fontSize: '0.7rem', fontWeight: 800 }}>
                  {p.finishRank ? `#${p.finishRank}` : `${homeCount}/4`}
                </span>
              </div>
            );
          })}
        </div>

        <div
          className="turn-banner"
          style={{
            borderColor: currentColor ? COLOR_HEX[currentColor] : 'var(--border-color)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <span style={{ fontSize: '1.35rem' }}>{currentPlayer?.avatar ?? '🎲'}</span>
            <div style={{ fontWeight: 800, fontSize: '0.94rem' }}>{turnPrompt}</div>
          </div>
          {secondsLeft !== null && (
            <div
              className="badge"
              style={{
                background: secondsLeft <= 6 ? 'var(--red-soft)' : 'var(--bg-pill)',
                color: secondsLeft <= 6 ? 'var(--red-main)' : 'var(--text-primary)',
                padding: '6px 10px',
                fontSize: '0.84rem',
                whiteSpace: 'nowrap',
              }}
            >
              <Clock size={14} /> {secondsLeft}s
            </div>
          )}
        </div>

        {error && (
          <div
            style={{
              width: '100%',
              padding: '8px 12px',
              borderRadius: 12,
              background: 'var(--red-soft)',
              border: '1px solid var(--red-main)',
              fontWeight: 700,
              fontSize: '0.85rem',
            }}
          >
            {error}
          </div>
        )}

        <div className="board-container">
          <LudoBoard
            state={state}
            myPlayerId={myPlayerId}
            boardTheme={boardTheme}
            onMoveToken={onMoveToken}
            onHopStep={handleHopStep}
            onMoveAnimationDone={handleMoveAnimDone}
          />

          {/* Floating Emoji Reactions Overlay */}
          {reactions.map((r, i) => (
            <div
              key={r.id}
              className="floating-reaction"
              style={{ left: `${18 + ((i * 19 + r.nickname.length * 11) % 64)}%` }}
            >
              <span style={{ fontSize: '2.2rem', filter: 'drop-shadow(0 4px 8px rgba(0,0,0,0.3))' }}>
                {r.emoji}
              </span>
              <span
                className="badge"
                style={{
                  background: 'rgba(15, 23, 42, 0.8)',
                  color: '#fff',
                  fontSize: '0.7rem',
                }}
              >
                {r.nickname}
              </span>
            </div>
          ))}
        </div>

        {/* Dice + Action Dock */}
        <div className="controls-dock">
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, flex: '1 1 240px' }}>
            <Dice3D
              value={displayedDiceValue}
              rolling={rollingDice}
              accentColor={isMyTurn && currentColor ? COLOR_HEX[currentColor] : undefined}
              onClick={handleRollClick}
              disabled={!canRoll}
            />
            <div style={{ minWidth: 0 }}>
              {me?.isSpectator ? (
                <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                  Spectator Mode
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!canRoll}
                  onClick={handleRollClick}
                >
                  {rollingDice
                    ? 'Rolling...'
                    : canRoll
                      ? 'Roll Fair Dice'
                      : isMyTurn
                        ? `Rolled ${state.currentRoll ?? ''} — Pick Piece`
                        : `${currentPlayer?.nickname ?? 'Opponent'}'s Turn`}
                </button>
              )}
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 5, fontWeight: 600 }}>
                {state.lastRoll && !rollingDice && (
                  <span>
                    Last roll: <strong>{state.lastRoll.nickname}</strong> rolled{' '}
                    <strong>{state.lastRoll.roll}</strong>
                    {state.lastRoll.forfeitedThreeSixes
                      ? ' (3 sixes — forfeited!)'
                      : state.lastRoll.autoSkipped
                        ? ' (no legal move)'
                        : ''}
                  </span>
                )}
                {state.activeDoubleStep && ' • ⚡ Double Step active (2x)!'}
                {state.pendingShield && ' • 🛡️ Shield armed!'}
              </div>
            </div>
          </div>

          {/* Power-ups for current player */}
          {state.config.powerUpsEnabled && me && !me.isSpectator && me.powerUps.length > 0 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {me.powerUps.includes('shield') && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={!isMyTurn || state.pendingShield}
                  onClick={() => onUsePowerUp('shield')}
                  style={{ padding: '8px 12px', fontSize: '0.82rem' }}
                >
                  <Shield size={14} color="#38bdf8" /> Use Shield
                </button>
              )}
              {me.powerUps.includes('double_step') && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={!isMyTurn || state.activeDoubleStep}
                  onClick={() => onUsePowerUp('double_step')}
                  style={{ padding: '8px 12px', fontSize: '0.82rem' }}
                >
                  <Zap size={14} color="#f59e0b" /> Use 2x Step
                </button>
              )}
            </div>
          )}

          {/* Individual Piece Choice Bar when it's your turn to move */}
          {isMyTurn && state.turnPhase === 'waiting_for_move' && me && !me.isSpectator && (
            <div className="token-choice-bar">
              <div style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--text-secondary)', width: '100%' }}>
                Tap a highlighted piece on the board or choose below:
              </div>
              {me.tokens.map((token) => {
                const legal = state.legalMoves.find((m) => m.tokenId === token.id);
                const accent = me.color ? COLOR_HEX[me.color] : 'var(--accent)';
                const locationLabel =
                  token.progress < 0
                    ? 'Yard'
                    : token.progress === 56
                      ? 'Home ✓'
                      : token.progress >= 51
                        ? `Home ${token.progress - 50}/5`
                        : `Step ${token.progress}`;
                const actionLabel = !legal
                  ? token.progress === 56
                    ? 'Done'
                    : token.progress < 0
                      ? 'Needs 6'
                      : 'Blocked'
                  : legal.fromProgress < 0
                    ? 'Enter!'
                    : legal.willReachHome
                      ? '★ Home!'
                      : legal.willCapture.length > 0
                        ? '💥 Bonk!'
                        : `→ ${legal.toProgress}`;

                return (
                  <button
                    key={token.id}
                    type="button"
                    disabled={!legal}
                    onClick={() => legal && onMoveToken(token.id)}
                    className={`token-choice-btn ${legal ? 'legal' : ''}`}
                    style={{
                      borderColor: legal ? accent : 'var(--border-color)',
                      background: legal ? `${accent}18` : 'var(--bg-card-alt)',
                    }}
                  >
                    <span
                      className="token-choice-dot"
                      style={{ background: accent }}
                    >
                      {token.id + 1}
                    </span>
                    <span style={{ fontSize: '0.75rem', fontWeight: 800 }}>{actionLabel}</span>
                    <span style={{ fontSize: '0.67rem', color: 'var(--text-secondary)' }}>{locationLabel}</span>
                  </button>
                );
              })}
            </div>
          )}
          {/* Quick Reactions visible directly below board on mobile */}
          <div className="mobile-quick-emojis">
            {ALLOWED_EMOJIS.map((emoji) => (
              <button
                key={`mob-${emoji}`}
                type="button"
                className="emoji-btn"
                style={{ padding: '4px 8px', fontSize: '1.05rem' }}
                onClick={() => onSendEmoji(emoji)}
                aria-label={`React with ${emoji}`}
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Right Column: Reactions + Game Log & Chat */}
      <div className="game-col-social" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontWeight: 800, fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Flame size={16} color="#f59e0b" /> Quick Reactions
          </div>
          <div className="emoji-bar">
            {ALLOWED_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                className="emoji-btn"
                onClick={() => onSendEmoji(emoji)}
                aria-label={`React with ${emoji}`}
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>

        <div className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className={`btn ${activeTab === 'log' ? 'btn-primary' : 'btn-secondary'}`}
              style={{ flex: 1, padding: '8px 8px', fontSize: '0.8rem' }}
              onClick={() => setActiveTab('log')}
            >
              <ScrollText size={14} /> Log ({state.logs.length})
            </button>
            <button
              type="button"
              className={`btn ${activeTab === 'audit' ? 'btn-primary' : 'btn-secondary'}`}
              style={{ flex: 1, padding: '8px 8px', fontSize: '0.8rem' }}
              onClick={() => setActiveTab('audit')}
            >
              🎲 Dice Audit
            </button>
            <button
              type="button"
              className={`btn ${activeTab === 'chat' ? 'btn-primary' : 'btn-secondary'}`}
              style={{ flex: 1, padding: '8px 8px', fontSize: '0.8rem' }}
              onClick={() => setActiveTab('chat')}
            >
              <MessageCircle size={14} /> Chat ({chatMessages.length})
            </button>
          </div>

          {activeTab === 'log' ? (
            <div className="log-list">
              {[...state.logs].reverse().map((entry) => (
                <div
                  key={entry.id}
                  className="log-item"
                  style={{
                    borderLeftColor: entry.color ? COLOR_HEX[entry.color] : 'var(--accent)',
                  }}
                >
                  {entry.message}
                </div>
              ))}
            </div>
          ) : activeTab === 'audit' ? (
            <div className="log-list" style={{ gap: 8 }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 700 }}>
                Mode: {state.config.balancedDice ? 'Balanced 12-Die Bag (Equal 1–6)' : 'Pure CSPRNG Random'}
              </div>
              {activePlayers.map((p) => {
                const counts = p.stats.rollCounts ?? [0, 0, 0, 0, 0, 0];
                return (
                  <div
                    key={`audit-${p.id}`}
                    className="log-item"
                    style={{ borderLeftColor: p.color ? COLOR_HEX[p.color] : 'var(--accent)' }}
                  >
                    <div style={{ fontWeight: 800, marginBottom: 4 }}>
                      {p.avatar} {p.nickname} ({p.stats.rolls} rolls)
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 4, textAlign: 'center', fontSize: '0.72rem' }}>
                      {[1, 2, 3, 4, 5, 6].map((face, i) => (
                        <div key={face} style={{ padding: '2px 0', borderRadius: 6, background: 'var(--bg-card)' }}>
                          <strong>{face}</strong>: {counts[i] ?? 0}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div className="log-list">
                {chatMessages.length === 0 ? (
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', padding: 8 }}>
                    No messages yet — say hi!
                  </div>
                ) : (
                  chatMessages.map((m) => (
                    <div
                      key={m.id}
                      className="log-item"
                      style={{ borderLeftColor: m.color ? COLOR_HEX[m.color] : 'var(--accent)' }}
                    >
                      <strong>
                        {m.avatar} {m.nickname}:
                      </strong>{' '}
                      {m.text}
                    </div>
                  ))
                )}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!chatText.trim()) return;
                  onSendChat(chatText.trim());
                  setChatText('');
                }}
                style={{ display: 'flex', gap: 6 }}
              >
                <input
                  className="input"
                  style={{ padding: '8px 10px', fontSize: '0.86rem' }}
                  maxLength={160}
                  placeholder="Send a message..."
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                />
                <button type="submit" className="btn btn-primary" style={{ padding: '8px 12px' }}>
                  <Send size={15} />
                </button>
              </form>
            </div>
          )}
        </div>

        {state.config.powerUpsEnabled && (
          <div className="card" style={{ padding: 12, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            <strong style={{ color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 5 }}>
              <Sparkles size={14} color="#8b5cf6" /> Power-Ups Active
            </strong>
            Land on purple <strong>?</strong> orbs to receive a fair random Shield or Double Step card.
          </div>
        )}
      </div>

      {state.phase === 'finished' && (
        <WinnerModal state={state} isHost={isHost} onRematch={onRematch} />
      )}
    </div>
  );
};
