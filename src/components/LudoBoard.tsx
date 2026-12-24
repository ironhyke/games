import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  COLORS,
  Color,
  DEFAULT_CHAOS_CONFIG,
  GameState,
  HOME_COLUMN_COORDS,
  MAIN_TRACK_COORDS,
  PinClass,
  STAR_TRACK_INDICES,
  START_TRACK_INDEX,
  SnipeTarget,
  getTokenCoord,
  isTokenShielded,
  progressToTrackIndex,
} from '../shared/index.js';

export type BoardTheme = 'classic' | 'neon' | 'wooden';

interface LudoBoardProps {
  state: GameState;
  myPlayerId: string | null;
  boardTheme: BoardTheme;
  snipeTargets?: SnipeTarget[];
  onSnipeTarget?: (color: Color, tokenId: number) => void;
  reducedEffects?: boolean;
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

/**
 * Clockwise SVG rotation (in degrees around 7.5, 7.5) so the player's own color
 * always sits in the bottom-left corner closest to the player.
 */
function getRotationForColor(color: Color | null): number {
  if (color === 'red') return 270;
  if (color === 'green') return 180;
  if (color === 'yellow') return 90;
  if (color === 'blue') return 0;
  return 270; // Default spectator view: Red bottom-left
}

function rotateBoardPoint(x: number, y: number, deg: number): { x: number; y: number } {
  const norm = ((deg % 360) + 360) % 360;
  if (norm === 90) return { x: 15 - y, y: x };
  if (norm === 180) return { x: 15 - x, y: 15 - y };
  if (norm === 270) return { x: y, y: 15 - x };
  return { x, y };
}

export const LudoBoard: React.FC<LudoBoardProps> = ({
  state,
  myPlayerId,
  boardTheme,
  snipeTargets = [],
  onSnipeTarget,
  reducedEffects = false,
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
  const [activeFx, setActiveFx] = useState(state.lastChaosEffect);
  const lastProcessedMoveId = useRef<string | null>(null);
  const lastProcessedFxId = useRef<string | null>(null);

  useEffect(() => {
    const fx = state.lastChaosEffect;
    if (!fx || fx.id === lastProcessedFxId.current) return;
    lastProcessedFxId.current = fx.id;
    setActiveFx(fx);
    const t = window.setTimeout(() => {
      setActiveFx((curr) => (curr?.id === fx.id ? null : curr));
    }, 1850);
    return () => clearTimeout(t);
  }, [state.lastChaosEffect]);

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

  const myPlayer = state.players.find((p) => p.id === myPlayerId && !p.removed) ?? null;
  const rotationDeg = getRotationForColor(myPlayer?.color ?? null);

  const pushBonkAt = useCallback(
    (moveId: string, color: Color, tokenId: number, progress: number) => {
      const dest = getTokenCoord(color, tokenId, progress);
      const rotated = rotateBoardPoint(dest.col + 0.5, dest.row + 0.5, rotationDeg);
      const effId = `${moveId}-bonk`;
      setBonkEffects((prev) => [
        ...prev,
        { id: effId, xPct: (rotated.x / 15) * 100, yPct: (rotated.y / 15) * 100 },
      ]);
      window.setTimeout(() => {
        setBonkEffects((prev) => prev.filter((e) => e.id !== effId));
      }, 1250);
    },
    [rotationDeg],
  );

  useEffect(() => {
    const move = state.lastMove;
    if (!move || move.moveId === lastProcessedMoveId.current) return;
    lastProcessedMoveId.current = move.moveId;

    const steps = move.pathProgresses;
    if (!steps || steps.length <= 1) {
      if (move.captured.length > 0) {
        pushBonkAt(move.moveId, move.color, move.tokenId, move.toProgress);
        triggerVictimReturn(move.captured);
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
            pushBonkAt(move.moveId, move.color, move.tokenId, move.toProgress);
            triggerVictimReturn(move.captured);
          }
          onMoveAnimationDone?.(move.moveId);
        }, 145);
      }
    };

    tick();
    return () => {
      cancelled = true;
    };
  }, [state.lastMove, onHopStep, onMoveAnimationDone, pushBonkAt]);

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
      pinClass: PinClass;
      eliminated: boolean;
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
        const effectiveProgress = token.eliminated
          ? -1
          : isAnim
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
          pinClass: token.pinClass ?? 'standard',
          eliminated: Boolean(token.eliminated),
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

  const shouldShake =
    Boolean(activeFx) &&
    !reducedEffects &&
    (activeFx?.type === 'snipe_laser' ||
      activeFx?.type === 'explosion' ||
      activeFx?.type === 'storm_strike');

  return (
    <div className={`board-frame theme-${boardTheme} ${shouldShake ? 'chaos-shake' : ''}`}>
      <svg viewBox="0 0 15 15" className="ludo-svg" role="img" aria-label="Ludo game board">
        <defs>
          <filter id="tokenShadow" x="-40%" y="-40%" width="180%" height="180%">
            <feDropShadow dx="0" dy="0.06" stdDeviation="0.04" floodColor="#000" floodOpacity="0.38" />
          </filter>
          <linearGradient id="pinShellGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="55%" stopColor="#e2e8f0" />
            <stop offset="100%" stopColor="#94a3b8" />
          </linearGradient>
          {COLORS.map((c) => (
            <radialGradient key={c} id={`pinGem-${c}`} cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.55" />
              <stop offset="32%" stopColor={COLOR_PALETTE[c].fill} />
              <stop offset="100%" stopColor={COLOR_PALETTE[c].dark} />
            </radialGradient>
          ))}
        </defs>

        {/* Base background */}
        <rect x={0} y={0} width={15} height={15} fill={themeStyle.cellBg} />

        {/* Rotated Board Group: prioritizes current player's color in bottom-left */}
        <g transform={`rotate(${rotationDeg}, 7.5, 7.5)`}>
          {/* 52 Outer Track Cells */}
          {MAIN_TRACK_COORDS.map((coord, idx) => {
            const startColor = startColorByIndex.get(idx);
            const isStar = STAR_TRACK_INDICES.includes(idx);
            const fill = startColor ? COLOR_PALETTE[startColor].fill : themeStyle.cellBg;
            // Home-column entry turn squares: 50=red, 11=green, 24=yellow, 37=blue
            const entryArrow =
              idx === 50
                ? { color: COLOR_PALETTE.red.fill, rot: 0 }
                : idx === 11
                  ? { color: COLOR_PALETTE.green.fill, rot: 90 }
                  : idx === 24
                    ? { color: COLOR_PALETTE.yellow.fill, rot: 180 }
                    : idx === 37
                      ? { color: COLOR_PALETTE.blue.fill, rot: 270 }
                      : null;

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
                {entryArrow && (
                  <g transform={`translate(${coord.col + 0.5}, ${coord.row + 0.5}) rotate(${entryArrow.rot})`}>
                    <path
                      d="M -0.22 0 L 0.16 0 M 0.04 -0.14 L 0.2 0 L 0.04 0.14"
                      fill="none"
                      stroke={entryArrow.color}
                      strokeWidth={0.075}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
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
            const owner = state.players.find((p) => p.color === color && !p.removed);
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
                    opacity={0.95}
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
                    fill={COLOR_PALETTE[color].fill}
                    stroke={COLOR_PALETTE[color].dark}
                    strokeWidth={0.05}
                    opacity={0.85}
                  />
                ))}
                {/* Rank Crown if player already finished */}
                {owner?.finishRank && (
                  <g transform={`translate(${x + 3}, ${y + 3}) rotate(${-rotationDeg})`}>
                    <text x={0} y={-0.1} textAnchor="middle" fontSize={1.7}>
                      👑
                    </text>
                    <text
                      x={0}
                      y={0.65}
                      textAnchor="middle"
                      fontSize={0.95}
                      fontWeight="900"
                      fill="#0f172a"
                      stroke="#ffffff"
                      strokeWidth={0.06}
                    >
                      #{owner.finishRank}
                    </text>
                  </g>
                )}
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
            <g transform={`translate(7.5, 7.5) rotate(${-rotationDeg})`}>
              <text
                x={0}
                y={0.12}
                textAnchor="middle"
                fontSize={0.36}
                fontWeight="bold"
                fill="#1e293b"
              >
                ★
              </text>
            </g>
          </g>

          {/* Portals */}
          {state.config.portalsEnabled &&
            DEFAULT_CHAOS_CONFIG.portals.map((pair, pIdx) =>
              pair.map((trackIdx) => {
                const coord = MAIN_TRACK_COORDS[trackIdx];
                const ringColor = pIdx === 0 ? '#06b6d4' : '#d946ef';
                return (
                  <g
                    key={`portal-${pIdx}-${trackIdx}`}
                    transform={`translate(${coord.col + 0.5}, ${coord.row + 0.5}) rotate(${-rotationDeg})`}
                    style={{ pointerEvents: 'none' }}
                  >
                    <circle cx={0} cy={0} r={0.41} fill={`${ringColor}28`} stroke={ringColor} strokeWidth={0.07} strokeDasharray="0.16 0.08" />
                    <text x={0} y={0.14} textAnchor="middle" fontSize={0.4}>
                      🌀
                    </text>
                  </g>
                );
              }),
            )}

          {/* Chaos Tiles (Boost ⚡ / Bomb 💣 / Loot 🎁) */}
          {state.config.chaosTilesEnabled &&
            state.chaosTiles.map((tile) => {
              const coord = MAIN_TRACK_COORDS[tile.trackIndex];
              const fill =
                tile.type === 'boost'
                  ? 'rgba(16, 185, 129, 0.24)'
                  : tile.type === 'bomb'
                    ? 'rgba(239, 68, 68, 0.26)'
                    : 'rgba(245, 158, 11, 0.24)';
              const icon = tile.type === 'boost' ? '⚡' : tile.type === 'bomb' ? '💣' : '🎁';
              return (
                <g
                  key={`ctile-${tile.trackIndex}`}
                  transform={`translate(${coord.col + 0.5}, ${coord.row + 0.5}) rotate(${-rotationDeg})`}
                  style={{ pointerEvents: 'none' }}
                >
                  <rect x={-0.42} y={-0.42} width={0.84} height={0.84} rx={0.14} fill={fill} />
                  <text x={0} y={0.15} textAnchor="middle" fontSize={0.44}>
                    {icon}
                  </text>
                </g>
              );
            })}

          {/* Storm Warnings & Active Strikes */}
          {state.config.stormEnabled &&
            state.stormWarnings.map((trackIdx) => {
              const coord = MAIN_TRACK_COORDS[trackIdx];
              return (
                <g
                  key={`swarn-${trackIdx}`}
                  transform={`translate(${coord.col + 0.5}, ${coord.row + 0.5}) rotate(${-rotationDeg})`}
                  style={{ pointerEvents: 'none' }}
                >
                  <rect
                    x={-0.46}
                    y={-0.46}
                    width={0.92}
                    height={0.92}
                    rx={0.12}
                    fill="rgba(234, 179, 8, 0.25)"
                    stroke="#eab308"
                    strokeWidth={0.07}
                    strokeDasharray="0.14 0.08"
                  />
                  <text x={0.28} y={-0.22} textAnchor="middle" fontSize={0.28}>
                    ⚠️
                  </text>
                </g>
              );
            })}
          {state.config.stormEnabled &&
            state.stormStrikes.map((trackIdx) => {
              const coord = MAIN_TRACK_COORDS[trackIdx];
              return (
                <g
                  key={`sstrike-${trackIdx}`}
                  transform={`translate(${coord.col + 0.5}, ${coord.row + 0.5}) rotate(${-rotationDeg})`}
                  style={{ pointerEvents: 'none' }}
                >
                  <rect
                    x={-0.46}
                    y={-0.46}
                    width={0.92}
                    height={0.92}
                    rx={0.12}
                    fill="rgba(168, 85, 247, 0.42)"
                    stroke="#c084fc"
                    strokeWidth={0.08}
                  />
                  <text x={0} y={0.16} textAnchor="middle" fontSize={0.46}>
                    🌩️
                  </text>
                </g>
              );
            })}

          {/* Mystery Power-up Orbs */}
          {state.config.powerUpsEnabled &&
            state.orbs
              .filter((o) => o.active)
              .map((orb) => {
                const coord = MAIN_TRACK_COORDS[orb.trackIndex];
                return (
                  <g
                    key={`orb-${orb.trackIndex}`}
                    transform={`translate(${coord.col + 0.5}, ${coord.row + 0.5}) rotate(${-rotationDeg})`}
                  >
                    <circle
                      cx={0}
                      cy={0}
                      r={0.34}
                      fill="#8b5cf6"
                      opacity={0.92}
                      stroke="#ede9fe"
                      strokeWidth={0.06}
                    />
                    <text
                      x={0}
                      y={0.14}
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

          {/* All Realistic 3D Teardrop Pins */}
          {renderedTokens.map((token) => {
            const palette = COLOR_PALETTE[token.color];
            const isFinished = token.progress === 56;
            const pinScale = isFinished ? token.scale * 0.68 : token.scale;
            const isSnipeTarget = snipeTargets.some(
              (s) => s.color === token.color && s.tokenId === token.tokenId,
            );
            const canInteract = !token.eliminated && (token.isLegal || isSnipeTarget);
            return (
              <g
                key={`tok-${token.color}-${token.tokenId}`}
                className={`token-group ${canInteract ? 'clickable' : ''}`}
                opacity={token.eliminated ? 0.28 : 1}
                transform={`translate(${token.cx}, ${token.cy}) rotate(${-rotationDeg}) scale(${pinScale})`}
                onClick={() => {
                  if (token.eliminated) return;
                  if (isSnipeTarget && onSnipeTarget) {
                    onSnipeTarget(token.color, token.tokenId);
                  } else if (token.isLegal) {
                    onMoveToken(token.tokenId);
                  }
                }}
              >
                {/* Generous touch target covering ground ring + pin head */}
                {canInteract && (
                  <ellipse cx={0} cy={-0.14} rx={0.5} ry={0.65} fill="transparent" />
                )}

                {/* Snipe Target Crosshair */}
                {isSnipeTarget && (
                  <g style={{ pointerEvents: 'none' }}>
                    <circle cx={0} cy={-0.34} r={0.54} fill="rgba(239, 68, 68, 0.2)" stroke="#ef4444" strokeWidth={0.09} strokeDasharray="0.16 0.08" />
                    <text x={0.34} y={-0.62} textAnchor="middle" fontSize={0.32}>🎯</text>
                  </g>
                )}

                {/* Ground anchor ring matching reference screenshot */}
                <ellipse
                  cx={0}
                  cy={0.16}
                  rx={0.27}
                  ry={0.12}
                  fill="rgba(15, 23, 42, 0.2)"
                  stroke={palette.dark}
                  strokeWidth={0.065}
                />

                {/* Legal Move Pulse Ring */}
                {token.isLegal && (
                  <circle
                    cx={0}
                    cy={-0.34}
                    r={0.45}
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth={0.09}
                    className="legal-ring"
                  />
                )}
                {token.isLegal && (
                  <circle
                    cx={0}
                    cy={-0.34}
                    r={0.42}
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
                    cy={-0.25}
                    r={0.5}
                    fill="rgba(56, 189, 248, 0.22)"
                    stroke="#38bdf8"
                    strokeWidth={0.07}
                  />
                )}

                {/* 3D Metallic Teardrop Pin Body */}
                <g className={token.isAnimating ? 'token-hopping' : undefined} filter="url(#tokenShadow)">
                  <path
                    d="M 0 0.16 C -0.22 -0.04, -0.34 -0.18, -0.34 -0.36 A 0.34 0.34 0 1 1 0.34 -0.36 C 0.34 -0.18, 0.22 -0.04, 0 0.16 Z"
                    fill="url(#pinShellGrad)"
                    stroke="#1e293b"
                    strokeWidth={0.045}
                    strokeLinejoin="round"
                  />
                  {/* Glossy colored dome inside pin head */}
                  <circle
                    cx={0}
                    cy={-0.36}
                    r={0.22}
                    fill={`url(#pinGem-${token.color})`}
                    stroke={palette.dark}
                    strokeWidth={0.03}
                  />
                  <ellipse
                    cx={-0.07}
                    cy={-0.44}
                    rx={0.075}
                    ry={0.045}
                    fill="#ffffff"
                    opacity={0.7}
                    transform="rotate(-25, -0.07, -0.44)"
                  />
                  <text
                    x={0}
                    y={-0.29}
                    textAnchor="middle"
                    fontSize={0.22}
                    fontWeight="800"
                    fill="#ffffff"
                    stroke="rgba(15,23,42,0.45)"
                    strokeWidth={0.02}
                    paintOrder="stroke"
                    style={{ pointerEvents: 'none' }}
                  >
                    {token.tokenId + 1}
                  </text>
                </g>

                {/* Class badge if Pin Classes active */}
                {state.config.pinClassesEnabled && token.pinClass !== 'standard' && !token.eliminated && (
                  <text
                    x={-0.34}
                    y={-0.55}
                    textAnchor="middle"
                    fontSize={0.28}
                    style={{ pointerEvents: 'none' }}
                  >
                    {DEFAULT_CHAOS_CONFIG.classes[token.pinClass].emoji}
                  </text>
                )}
                {token.eliminated && (
                  <text x={0} y={-0.25} textAnchor="middle" fontSize={0.42} style={{ pointerEvents: 'none' }}>
                    💀
                  </text>
                )}

                {/* Block badge if 2+ tokens form a block */}
                {token.blockCount >= 2 && (
                  <g transform="translate(0.28, -0.58)">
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

          {/* Laser / Snipe FX Beam inside rotated SVG coordinates */}
          {activeFx && activeFx.fromCoord && activeFx.toCoord && (
            <g style={{ pointerEvents: 'none' }}>
              <line
                x1={activeFx.fromCoord.col + 0.5}
                y1={activeFx.fromCoord.row + 0.5}
                x2={activeFx.toCoord.col + 0.5}
                y2={activeFx.toCoord.row + 0.5}
                stroke={activeFx.type === 'bishop_snipe' ? '#a855f7' : '#ef4444'}
                strokeWidth={0.22}
                strokeLinecap="round"
                opacity={0.9}
              />
              <line
                x1={activeFx.fromCoord.col + 0.5}
                y1={activeFx.fromCoord.row + 0.5}
                x2={activeFx.toCoord.col + 0.5}
                y2={activeFx.toCoord.row + 0.5}
                stroke="#ffffff"
                strokeWidth={0.07}
                strokeLinecap="round"
              />
              <circle
                cx={activeFx.toCoord.col + 0.5}
                cy={activeFx.toCoord.row + 0.5}
                r={0.55}
                fill="none"
                stroke="#f59e0b"
                strokeWidth={0.1}
              />
            </g>
          )}
        </g>
      </svg>

      {/* Chaos Event Toast */}
      {activeFx && (
        <div key={activeFx.id} className="chaos-banner-toast">
          <div style={{ fontWeight: 900, fontSize: '0.96rem' }}>{activeFx.title}</div>
          {activeFx.subtitle && (
            <div style={{ fontSize: '0.76rem', color: '#e2e8f0', marginTop: 2 }}>{activeFx.subtitle}</div>
          )}
        </div>
      )}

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
