import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  COLORS,
  Color,
  GameState,
  HOME_COLUMN_COORDS,
  MAIN_TRACK_COORDS,
  STAR_TRACK_INDICES,
  START_TRACK_INDEX,
  getTokenCoord,
  isTokenShielded,
  progressToTrackIndex,
} from '../shared/index.js';

export type BoardTheme = 'classic' | 'neon' | 'wooden';

interface LudoBoardProps {
  state: GameState;
  myPlayerId: string | null;
  boardTheme: BoardTheme;
  onMoveToken: (tokenId: number) => void;
  onHopStep?: (stepIdx: number) => void;
  onMoveAnimationDone?: (moveId: string) => void;
}

const COLOR_PALETTE: Record<
  Color,
  { fill: string; dark: string; light: string; glow: string }
> = {
  red: { fill: '#ef4444', dark: '#991b1b', light: '#fee2e2', glow: 'rgba(239,68,68,0.65)' },
  green: { fill: '#10b981', dark: '#065f46', light: '#d1fae5', glow: 'rgba(16,185,129,0.65)' },
  yellow: { fill: '#f59e0b', dark: '#92400e', light: '#fef3c7', glow: 'rgba(245,158,11,0.65)' },
  blue: { fill: '#3b82f6', dark: '#1e40af', light: '#dbeafe', glow: 'rgba(59,130,246,0.65)' },
};

function StarIcon({ cx, cy, color }: { cx: number; cy: number; color: string }) {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 0.34 : 0.15;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    pts.push(`${cx + r * Math.cos(angle)},${cy + r * Math.sin(angle)}`);
  }
  return <polygon points={pts.join(' ')} fill={color} opacity={0.92} />;
}

export const LudoBoard: React.FC<LudoBoardProps> = ({
  state,
  myPlayerId,
  boardTheme,
  onMoveToken,
  onHopStep,
  onMoveAnimationDone,
}) => {
  // Visual override for currently hopping token
  const [animatingToken, setAnimatingToken] = useState<{
    color: Color;
    tokenId: number;
    progress: number;
    stepIdx: number;
  } | null>(null);
  const [returningTokens, setReturningTokens] = useState<
    Array<{ color: Color; tokenId: number; progress: number }>
  >([]);
  const [bonkEffects, setBonkEffects] = useState<Array<{ id: string; xPct: number; yPct: number }>>([]);
  const lastProcessedMoveId = useRef<string | null>(null);

  const triggerVictimReturn = (
    captured: Array<{ color: Color; tokenId: number; progressLost: number }>,
  ) => {
    if (captured.length === 0) return;
    setReturningTokens(
      captured.map((c) => ({ color: c.color, tokenId: c.tokenId, progress: c.progressLost })),
    );
    window.setTimeout(() => {
      setReturningTokens(
        captured.map((c) => ({
          color: c.color,
          tokenId: c.tokenId,
          progress: Math.max(0, Math.floor(c.progressLost * 0.4)),
        })),
      );
    }, 380);
    window.setTimeout(() => {
      setReturningTokens([]);
    }, 820);
  };

  useEffect(() => {
    const move = state.lastMove;
    if (!move || move.moveId === lastProcessedMoveId.current) return;
    lastProcessedMoveId.current = move.moveId;

    const steps = move.pathProgresses;
    if (!steps || steps.length <= 1) {
      if (move.captured.length > 0) {
        const dest = getTokenCoord(move.color, move.tokenId, move.toProgress);
        const effId = `${move.moveId}-bonk`;
        setBonkEffects((prev) => [
          ...prev,
          { id: effId, xPct: ((dest.col + 0.5) / 15) * 100, yPct: ((dest.row + 0.5) / 15) * 100 },
        ]);
        triggerVictimReturn(move.captured);
        setTimeout(() => {
          setBonkEffects((prev) => prev.filter((e) => e.id !== effId));
        }, 1250);
      }
      onMoveAnimationDone?.(move.moveId);
      return;
    }

    let cancelled = false;
    let idx = 0;

    const tick = () => {
      if (cancelled) return;
      setAnimatingToken({
        color: move.color,
        tokenId: move.tokenId,
        progress: steps[idx],
        stepIdx: idx,
      });
      onHopStep?.(idx);
      idx += 1;
      if (idx < steps.length) {
        window.setTimeout(tick, 130);
      } else {
        window.setTimeout(() => {
          if (cancelled) return;
          setAnimatingToken(null);
          if (move.captured.length > 0) {
            const dest = getTokenCoord(move.color, move.tokenId, move.toProgress);
            const effId = `${move.moveId}-bonk`;
            setBonkEffects((prev) => [
              ...prev,
              {
                id: effId,
                xPct: ((dest.col + 0.5) / 15) * 100,
                yPct: ((dest.row + 0.5) / 15) * 100,
              },
            ]);
            triggerVictimReturn(move.captured);
            window.setTimeout(() => {
              setBonkEffects((prev) => prev.filter((e) => e.id !== effId));
            }, 1250);
          }
          onMoveAnimationDone?.(move.moveId);
        }, 145);
      }
    };

    tick();
    return () => {
      cancelled = true;
    };
  }, [state.lastMove, onHopStep, onMoveAnimationDone]);

  const currentColor = state.turnOrder[state.currentTurnIndex] ?? null;
  const currentPlayer = state.players.find((p) => p.color === currentColor && !p.removed) ?? null;
  const isMyTurnToMove =
    state.phase === 'playing' &&
    state.turnPhase === 'waiting_for_move' &&
    currentPlayer?.id === myPlayerId;

  const legalTokenIds = useMemo(() => {
    if (!isMyTurnToMove) return new Set<number>();
    return new Set(state.legalMoves.map((m) => m.tokenId));
  }, [isMyTurnToMove, state.legalMoves]);

  // Theme colors
  const themeStyle = useMemo(() => {
    if (boardTheme === 'neon') {
      return {
        cellBg: '#11182c',
        cellStroke: '#283558',
        yardInner: '#0a0f1e',
        starFill: '#fbbf24',
      };
    }
    if (boardTheme === 'wooden') {
      return {
        cellBg: '#fbf3e4',
        cellStroke: '#b98b5c',
        yardInner: '#fffaf0',
        starFill: '#d97706',
      };
    }
    return {
      cellBg: '#ffffff',
      cellStroke: '#cbd5e1',
      yardInner: '#ffffff',
      starFill: '#94a3b8',
    };
  }, [boardTheme]);

  // Build list of all tokens with visual coordinates & stacking offsets
  const renderedTokens = useMemo(() => {
    const rawTokens: Array<{
      playerId: string;
      color: Color;
      tokenId: number;
      progress: number;
      shielded: boolean;
      coord: { row: number; col: number };
      isAnimating: boolean;
    }> = [];

    for (const player of state.players) {
      if (player.isSpectator || player.removed || !player.color) continue;
      for (const token of player.tokens) {
        const isAnim =
          animatingToken?.color === player.color && animatingToken?.tokenId === token.id;
        const returning = returningTokens.find(
          (r) => r.color === player.color && r.tokenId === token.id,
        );
        const effectiveProgress = isAnim
          ? animatingToken.progress
          : returning
            ? returning.progress
            : token.progress;
        rawTokens.push({
          playerId: player.id,
          color: player.color,
          tokenId: token.id,
          progress: effectiveProgress,
          shielded: isTokenShielded(token, state.turnCount),
          coord: getTokenCoord(player.color, token.id, effectiveProgress),
          isAnimating: isAnim || Boolean(returning),
        });
      }
    }

    // Group by rounded square key so overlapping tokens fan out cleanly
    const groups = new Map<string, typeof rawTokens>();
    for (const item of rawTokens) {
      const key = `${item.coord.row.toFixed(2)},${item.coord.col.toFixed(2)}`;
      const list = groups.get(key) ?? [];
      list.push(item);
      groups.set(key, list);
    }

    const offsets2 = [
      { dx: -0.17, dy: 0 },
      { dx: 0.17, dy: 0 },
    ];
    const offsets3 = [
      { dx: 0, dy: -0.16 },
      { dx: -0.16, dy: 0.14 },
      { dx: 0.16, dy: 0.14 },
    ];
    const offsets4 = [
      { dx: -0.17, dy: -0.17 },
      { dx: 0.17, dy: -0.17 },
      { dx: -0.17, dy: 0.17 },
      { dx: 0.17, dy: 0.17 },
    ];

    const out: Array<
      (typeof rawTokens)[number] & {
        cx: number;
        cy: number;
        scale: number;
        isLegal: boolean;
        blockCount: number;
      }
    > = [];

    for (const group of groups.values()) {
      const n = group.length;
      const sameColorBlock =
        state.config.blockRule &&
        n >= 2 &&
        group[0].progress >= 0 &&
        group[0].progress <= 50 &&
        group.every((g) => g.color === group[0].color);

      group.forEach((t, idx) => {
        let dx = 0;
        let dy = 0;
        let scale = 1;
        if (n === 2) {
          dx = offsets2[idx].dx;
          dy = offsets2[idx].dy;
          scale = 0.82;
        } else if (n === 3) {
          dx = offsets3[idx].dx;
          dy = offsets3[idx].dy;
          scale = 0.76;
        } else if (n >= 4) {
          const o = offsets4[idx % 4];
          dx = o.dx;
          dy = o.dy;
          scale = 0.7;
        }

        const isLegal =
          isMyTurnToMove && t.color === currentColor && legalTokenIds.has(t.tokenId);

        out.push({
          ...t,
          cx: t.coord.col + 0.5 + dx,
          cy: t.coord.row + 0.5 + dy,
          scale,
          isLegal,
          blockCount: sameColorBlock && idx === 0 ? n : 0,
        });
      });
    }

    // Draw clickable legal tokens on top of others
    out.sort((a, b) => Number(a.isLegal) - Number(b.isLegal));
    return out;
  }, [state.players, state.turnCount, state.config.blockRule, animatingToken, returningTokens, isMyTurnToMove, currentColor, legalTokenIds]);

  // Helper to check if a track square is a colored start square
  const startColorByIndex = useMemo(() => {
    const map = new Map<number, Color>();
    for (const c of COLORS) map.set(START_TRACK_INDEX[c], c);
    return map;
  }, []);

  return (
    <div className={`board-frame theme-${boardTheme}`}>
      <svg viewBox="0 0 15 15" className="ludo-svg" role="img" aria-label="Ludo game board">
        <defs>
          <filter id="tokenShadow" x="-30%" y="-30%" width="160%" height="160%">
            <feDropShadow dx="0" dy="0.06" stdDeviation="0.05" floodColor="#000" floodOpacity="0.35" />
          </filter>
        </defs>

        {/* Base background */}
        <rect x={0} y={0} width={15} height={15} fill={themeStyle.cellBg} />

        {/* 52 Outer Track Cells */}
        {MAIN_TRACK_COORDS.map((coord, idx) => {
          const startColor = startColorByIndex.get(idx);
          const isStar = STAR_TRACK_INDICES.includes(idx);
          const fill = startColor ? COLOR_PALETTE[startColor].fill : themeStyle.cellBg;
          return (
            <g key={`track-${idx}`}>
              <rect
                x={coord.col}
                y={coord.row}
                width={1}
                height={1}
                fill={fill}
                stroke={themeStyle.cellStroke}
                strokeWidth={0.04}
              />
              {startColor && (
                <StarIcon cx={coord.col + 0.5} cy={coord.row + 0.5} color="#ffffff" />
              )}
              {isStar && (
                <StarIcon
                  cx={coord.col + 0.5}
                  cy={coord.row + 0.5}
                  color={boardTheme === 'neon' ? '#fbbf24' : themeStyle.starFill}
                />
              )}
            </g>
          );
        })}

        {/* Colored Home Columns */}
        {COLORS.map((color) =>
          HOME_COLUMN_COORDS[color].map((coord, step) => (
            <rect
              key={`hc-${color}-${step}`}
              x={coord.col}
              y={coord.row}
              width={1}
              height={1}
              fill={COLOR_PALETTE[color].fill}
              stroke={themeStyle.cellStroke}
              strokeWidth={0.04}
              opacity={boardTheme === 'neon' ? 0.88 : 0.92}
            />
          )),
        )}

        {/* 4 Corner Yards */}
        {(
          [
            { color: 'red' as Color, x: 0, y: 0 },
            { color: 'green' as Color, x: 9, y: 0 },
            { color: 'yellow' as Color, x: 9, y: 9 },
            { color: 'blue' as Color, x: 0, y: 9 },
          ] as const
        ).map(({ color, x, y }) => {
          const isActiveTurn = state.phase === 'playing' && currentColor === color;
          return (
            <g key={`yard-${color}`}>
              <rect
                x={x}
                y={y}
                width={6}
                height={6}
                fill={COLOR_PALETTE[color].fill}
                stroke={themeStyle.cellStroke}
                strokeWidth={0.05}
              />
              {isActiveTurn && (
                <rect
                  x={x + 0.14}
                  y={y + 0.14}
                  width={5.72}
                  height={5.72}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth={0.14}
                  rx={0.45}
                  opacity={0.9}
                />
              )}
              <rect
                x={x + 1}
                y={y + 1}
                width={4}
                height={4}
                rx={0.55}
                fill={themeStyle.yardInner}
                stroke={COLOR_PALETTE[color].dark}
                strokeWidth={0.06}
              />
              {/* 4 Yard Token Pads */}
              {[
                { cx: x + 2.35, cy: y + 2.35 },
                { cx: x + 3.65, cy: y + 2.35 },
                { cx: x + 2.35, cy: y + 3.65 },
                { cx: x + 3.65, cy: y + 3.65 },
              ].map((pad, idx) => (
                <circle
                  key={idx}
                  cx={pad.cx}
                  cy={pad.cy}
                  r={0.44}
                  fill={COLOR_PALETTE[color].light}
                  stroke={COLOR_PALETTE[color].fill}
                  strokeWidth={0.07}
                />
              ))}
            </g>
          );
        })}

        {/* Center 3x3 Home Goal Triangles */}
        <g>
          <polygon points="6,6 7.5,7.5 6,9" fill={COLOR_PALETTE.red.fill} stroke={themeStyle.cellStroke} strokeWidth={0.04} />
          <polygon points="6,6 9,6 7.5,7.5" fill={COLOR_PALETTE.green.fill} stroke={themeStyle.cellStroke} strokeWidth={0.04} />
          <polygon points="9,6 9,9 7.5,7.5" fill={COLOR_PALETTE.yellow.fill} stroke={themeStyle.cellStroke} strokeWidth={0.04} />
          <polygon points="6,9 9,9 7.5,7.5" fill={COLOR_PALETTE.blue.fill} stroke={themeStyle.cellStroke} strokeWidth={0.04} />
          <circle cx={7.5} cy={7.5} r={0.34} fill="#ffffff" stroke="#cbd5e1" strokeWidth={0.06} />
          <text
            x={7.5}
            y={7.61}
            textAnchor="middle"
            fontSize={0.34}
            fontWeight="bold"
            fill="#1e293b"
          >
            ★
          </text>
        </g>

        {/* Mystery Power-up Orbs */}
        {state.config.powerUpsEnabled &&
          state.orbs
            .filter((o) => o.active)
            .map((orb) => {
              const coord = MAIN_TRACK_COORDS[orb.trackIndex];
              return (
                <g key={`orb-${orb.trackIndex}`}>
                  <circle
                    cx={coord.col + 0.5}
                    cy={coord.row + 0.5}
                    r={0.34}
                    fill="#8b5cf6"
                    opacity={0.92}
                    stroke="#ede9fe"
                    strokeWidth={0.06}
                  />
                  <text
                    x={coord.col + 0.5}
                    y={coord.row + 0.63}
                    textAnchor="middle"
                    fontSize={0.42}
                    fontWeight="bold"
                    fill="#ffffff"
                  >
                    ?
                  </text>
                </g>
              );
            })}

        {/* Legal Move Destination Preview Markers */}
        {isMyTurnToMove &&
          currentColor &&
          state.legalMoves.map((move) => {
            const dest = getTokenCoord(currentColor, move.tokenId, move.toProgress);
            return (
              <circle
                key={`dest-${move.tokenId}`}
                cx={dest.col + 0.5}
                cy={dest.row + 0.5}
                r={0.28}
                fill="none"
                stroke={COLOR_PALETTE[currentColor].fill}
                strokeWidth={0.08}
                strokeDasharray="0.14 0.1"
                opacity={0.85}
                style={{ pointerEvents: 'none' }}
              />
            );
          })}

        {/* All Tokens */}
        {renderedTokens.map((token) => {
          const palette = COLOR_PALETTE[token.color];
          return (
            <g
              key={`tok-${token.color}-${token.tokenId}`}
              className={`token-group ${token.isLegal ? 'clickable' : ''}`}
              transform={`translate(${token.cx}, ${token.cy}) scale(${token.scale})`}
              onClick={() => {
                if (token.isLegal) {
                  onMoveToken(token.tokenId);
                }
              }}
              filter="url(#tokenShadow)"
            >
              {/* Generous mobile touch target for legal moves */}
              {token.isLegal && (
                <circle cx={0} cy={0} r={0.58} fill="transparent" />
              )}

              {/* Legal Move Pulse Ring */}
              {token.isLegal && (
                <circle
                  cx={0}
                  cy={0}
                  r={0.47}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth={0.1}
                  className="legal-ring"
                />
              )}
              {token.isLegal && (
                <circle
                  cx={0}
                  cy={0}
                  r={0.44}
                  fill="none"
                  stroke={palette.fill}
                  strokeWidth={0.08}
                  className="legal-ring"
                />
              )}

              {/* Shield Halo */}
              {token.shielded && (
                <circle
                  cx={0}
                  cy={0}
                  r={0.45}
                  fill="rgba(56, 189, 248, 0.25)"
                  stroke="#38bdf8"
                  strokeWidth={0.08}
                />
              )}

              {/* Pawn Outer & Inner Body */}
              <g className={token.isAnimating ? 'token-hopping' : undefined}>
                <circle
                  cx={0}
                  cy={0}
                  r={0.35}
                  fill={palette.fill}
                  stroke="#ffffff"
                  strokeWidth={0.08}
                />
                <circle cx={0} cy={0} r={0.21} fill={palette.dark} opacity={0.42} />
                <text
                  x={0}
                  y={0.09}
                  textAnchor="middle"
                  fontSize={0.25}
                  fontWeight="800"
                  fill="#ffffff"
                  style={{ pointerEvents: 'none' }}
                >
                  {token.tokenId + 1}
                </text>
              </g>

              {/* Block badge if 2+ tokens form a block */}
              {token.blockCount >= 2 && (
                <g transform="translate(0.24, -0.24)">
                  <circle cx={0} cy={0} r={0.16} fill="#0f172a" stroke="#ffffff" strokeWidth={0.04} />
                  <text
                    x={0}
                    y={0.06}
                    textAnchor="middle"
                    fontSize={0.18}
                    fontWeight="bold"
                    fill="#ffffff"
                  >
                    {token.blockCount}
                  </text>
                </g>
              )}
            </g>
          );
        })}
      </svg>

      {/* Capture Bonk Floating Popups */}
      {bonkEffects.map((b) => (
        <div
          key={b.id}
          className="floating-bonk"
          style={{ left: `${b.xPct}%`, top: `${b.yPct}%`, transform: 'translate(-50%, -50%)' }}
        >
          💥 BONK!
        </div>
      ))}
    </div>
  );
};
