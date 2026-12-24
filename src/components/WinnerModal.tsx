import React, { useMemo, useState } from 'react';
import { Color, GameState, computePlayerTitles } from '../shared/index.js';
import { Award, Play, RotateCcw, Trophy, Users } from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';

interface WinnerModalProps {
  state: GameState;
  isHost: boolean;
  onRematch: (toLobby: boolean) => void;
}

const COLOR_HEX: Record<Color, string> = {
  red: '#ef4444',
  green: '#10b981',
  yellow: '#f59e0b',
  blue: '#3b82f6',
};

const MEDALS = ['🥇', '🥈', '🥉', '4️⃣'];

export const WinnerModal: React.FC<WinnerModalProps> = ({ state, isHost, onRematch }) => {
  const titles = useMemo(() => computePlayerTitles(state.players), [state.players]);
  const [replayingMoment, setReplayingMoment] = useState(false);

  const rankedPlayers = useMemo(() => {
    const active = state.players.filter((p) => !p.isSpectator && p.color !== null);
    return [...active].sort((a, b) => {
      const ra = a.finishRank ?? 99;
      const rb = b.finishRank ?? 99;
      if (ra !== rb) return ra - rb;
      return b.stats.tokensHome - a.stats.tokensHome;
    });
  }, [state.players]);

  const winner = rankedPlayers[0];

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 60,
        background: 'rgba(10, 14, 28, 0.72)',
        backdropFilter: 'blur(6px)',
        display: 'grid',
        placeItems: 'center',
        padding: 16,
        overflowY: 'auto',
      }}
    >
      <div
        className="card"
        style={{
          width: '100%',
          maxWidth: 620,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          animation: 'tokenHopBounce 260ms ease-out',
        }}
      >
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '2.8rem', lineHeight: 1 }}>🏆</div>
          <h2 style={{ margin: '6px 0 4px', fontSize: '1.7rem' }}>
            {winner ? `${winner.avatar} ${winner.nickname} Wins!` : 'Match Finished!'}
          </h2>
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
            Final standings &amp; match highlights
          </p>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {rankedPlayers.map((p, idx) => {
            const playerTitles = titles[p.id] ?? [];
            return (
              <div
                key={p.id}
                style={{
                  padding: '12px 14px',
                  borderRadius: 14,
                  background: 'var(--bg-card-alt)',
                  border: `2px solid ${p.color ? COLOR_HEX[p.color] : 'var(--border-color)'}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800 }}>
                    <span style={{ fontSize: '1.35rem' }}>{MEDALS[idx] ?? '🎲'}</span>
                    <span style={{ fontSize: '1.3rem' }}>{p.avatar}</span>
                    <span>{p.nickname}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    {playerTitles.map((t) => (
                      <span
                        key={t}
                        className="badge"
                        style={{ background: 'var(--bg-pill)', color: 'var(--accent)' }}
                      >
                        <Award size={11} /> {t}
                      </span>
                    ))}
                  </div>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                    gap: 6,
                    fontSize: '0.78rem',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <div>
                    <strong style={{ color: 'var(--text-primary)' }}>{p.stats.rolls}</strong> Rolls
                  </div>
                  <div>
                    <strong style={{ color: 'var(--text-primary)' }}>{p.stats.sixes}/{p.stats.rolls}</strong> Sixes
                  </div>
                  <div>
                    <strong style={{ color: 'var(--text-primary)' }}>{p.stats.captures}</strong> Captures
                  </div>
                  <div>
                    <strong style={{ color: 'var(--text-primary)' }}>
                      {state.config.mode !== 'classic' || state.config.winCondition === 'points'
                        ? `${p.stats.points} pts`
                        : `${p.stats.capturedCount} Bonked`}
                    </strong>
                  </div>
                </div>
                {state.config.mode !== 'classic' && (
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    {p.stats.snipes > 0 && <span>🎯 {p.stats.snipes} Snipes</span>}
                    {p.stats.betrayals > 0 && <span>🗡️ {p.stats.betrayals} Betrayals</span>}
                    {p.stats.merciesGranted > 0 && <span>🕊️ {p.stats.merciesGranted} Mercies</span>}
                    {p.stats.bombsHit > 0 && <span>💣 {p.stats.bombsHit} Bombs</span>}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {state.bestMoment && (
          <div
            style={{
              padding: '12px 14px',
              borderRadius: 14,
              background: replayingMoment ? 'rgba(245, 158, 11, 0.22)' : 'var(--bg-pill)',
              border: '1.5px solid #f59e0b',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              flexWrap: 'wrap',
              transition: 'background 0.2s ease',
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 800, fontSize: '0.84rem', color: 'var(--accent)' }}>
                🎬 Highlight of the Match
              </div>
              <div style={{ fontWeight: 800, fontSize: '0.94rem' }}>{state.bestMoment.title}</div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                {state.bestMoment.description}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: '7px 12px', fontSize: '0.8rem' }}
              onClick={() => {
                setReplayingMoment(true);
                soundEngine.playExplosion();
                window.setTimeout(() => setReplayingMoment(false), 1600);
              }}
            >
              <Play size={14} /> {replayingMoment ? 'Replaying...' : 'Replay Moment'}
            </button>
          </div>
        )}

        {isHost ? (
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-success" style={{ flex: 1 }} onClick={() => onRematch(false)}>
              <RotateCcw size={17} /> Rematch Now
            </button>
            <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={() => onRematch(true)}>
              <Users size={17} /> Back to Lobby
            </button>
          </div>
        ) : (
          <div
            style={{
              textAlign: 'center',
              padding: '10px',
              borderRadius: 12,
              background: 'var(--bg-pill)',
              fontSize: '0.88rem',
              fontWeight: 700,
              color: 'var(--text-secondary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
            }}
          >
            <Trophy size={15} /> Waiting for host to start a rematch...
          </div>
        )}
      </div>
    </div>
  );
};
