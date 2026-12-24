import React, { useState } from 'react';
import {
  COLORS,
  Color,
  DEFAULT_CHAOS_CONFIG,
  GameModeId,
  GameState,
  PIN_CLASSES,
  PinClass,
  RoomConfig,
  WinCondition,
} from '../shared/index.js';
import { Check, Copy, Crown, Eye, ImagePlus, LogOut, Play, Shield, Sparkles, Swords } from 'lucide-react';

interface LobbyScreenProps {
  state: GameState;
  myPlayerId: string;
  error: string | null;
  onSelectColor: (color: Color | null) => void;
  onSelectPinClasses: (classes: PinClass[]) => void;
  onToggleReady: () => void;
  onUpdateConfig: (patch: Partial<RoomConfig>) => void;
  onUploadMeme: (title: string, dataUrl: string) => void;
  onStartGame: () => void;
  onLeaveRoom: () => void;
  onRemovePlayer: (playerId: string) => void;
}

const COLOR_HEX: Record<Color, string> = {
  red: '#ef4444',
  green: '#10b981',
  yellow: '#f59e0b',
  blue: '#3b82f6',
};

export const LobbyScreen: React.FC<LobbyScreenProps> = ({
  state,
  myPlayerId,
  error,
  onSelectColor,
  onSelectPinClasses,
  onToggleReady,
  onUpdateConfig,
  onUploadMeme,
  onStartGame,
  onLeaveRoom,
  onRemovePlayer,
}) => {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const me = state.players.find((p) => p.id === myPlayerId);
  const isHost = Boolean(me?.isHost);

  const activePlayers = state.players.filter((p) => !p.isSpectator && !p.removed);
  const spectators = state.players.filter((p) => p.isSpectator && !p.removed);
  const takenColors = new Map<Color, string>();
  activePlayers.forEach((p) => {
    if (p.color) takenColors.set(p.color, p.id);
  });

  const shareUrl = `${window.location.origin}/?room=${state.roomCode}`;

  const copyText = async (text: string, which: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'code') {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 1800);
      } else {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 1800);
      }
    } catch {
      // ignore clipboard restrictions
    }
  };

  const canStart =
    isHost &&
    activePlayers.filter((p) => p.connected).length >= 2 &&
    activePlayers.every((p) => p.isHost || p.isReady || !p.connected);

  return (
    <div className="lobby-wrap">
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <h2 style={{ margin: 0 }}>Game Lobby</h2>
          <button type="button" className="icon-btn" onClick={onLeaveRoom}>
            <LogOut size={15} /> Leave
          </button>
        </div>

        <div className="room-code-box">
          <div>
            <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
              ROOM CODE
            </div>
            <div className="room-code-text">{state.roomCode}</div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-secondary" onClick={() => copyText(state.roomCode, 'code')}>
              {copiedCode ? <Check size={16} /> : <Copy size={16} />}
              {copiedCode ? 'Copied!' : 'Copy Code'}
            </button>
            <button type="button" className="btn btn-primary" onClick={() => copyText(shareUrl, 'link')}>
              {copiedLink ? <Check size={16} /> : <Copy size={16} />}
              {copiedLink ? 'Link Copied!' : 'Copy Invite Link'}
            </button>
          </div>
        </div>

        {error && (
          <div
            style={{
              padding: '10px 14px',
              borderRadius: 12,
              background: 'var(--red-soft)',
              border: '1px solid var(--red-main)',
              fontWeight: 700,
              fontSize: '0.9rem',
            }}
          >
            {error}
          </div>
        )}

        <div>
          <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: 8 }}>
            Pick Your Color (or Spectate)
          </div>
          <div className="color-picker-row">
            {COLORS.map((color) => {
              const ownerId = takenColors.get(color);
              const takenByOther = Boolean(ownerId && ownerId !== myPlayerId);
              const selected = me?.color === color;
              return (
                <button
                  key={color}
                  type="button"
                  disabled={takenByOther}
                  className={`color-chip ${selected ? 'selected' : ''}`}
                  onClick={() => onSelectColor(color)}
                  style={{ opacity: takenByOther ? 0.42 : 1 }}
                >
                  <span className="color-dot" style={{ background: COLOR_HEX[color] }} />
                  <span style={{ textTransform: 'capitalize' }}>{color}</span>
                </button>
              );
            })}
            <button
              type="button"
              className={`color-chip ${me?.isSpectator ? 'selected' : ''}`}
              onClick={() => onSelectColor(null)}
            >
              <Eye size={18} />
              <span>Watch</span>
            </button>
          </div>
        </div>

        {state.config.pinClassesEnabled && me && !me.isSpectator && (
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Swords size={15} color="#8b5cf6" /> Your Pin Class Loadout (#1–#4)
            </div>
            <div className="loadout-grid">
              {[0, 1, 2, 3].map((idx) => {
                const chosen: PinClass = me.pinClasses?.[idx] ?? 'standard';
                const info = DEFAULT_CHAOS_CONFIG.classes[chosen];
                return (
                  <div
                    key={idx}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 12,
                      border: '1.5px solid var(--border-color)',
                      background: 'var(--bg-card-alt)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem', fontWeight: 800 }}>
                      <span>Pin #{idx + 1}</span>
                      <span>{info.emoji} {info.label}</span>
                    </div>
                    <select
                      className="input"
                      style={{ padding: '5px 8px', fontSize: '0.82rem' }}
                      value={chosen}
                      onChange={(e) => {
                        const next = [...(me.pinClasses ?? ['standard', 'bishop', 'sniper', 'ninja'])] as PinClass[];
                        next[idx] = e.target.value as PinClass;
                        onSelectPinClasses(next);
                      }}
                    >
                      {PIN_CLASSES.map((c) => (
                        <option key={c} value={c}>
                          {DEFAULT_CHAOS_CONFIG.classes[c].emoji} {DEFAULT_CHAOS_CONFIG.classes[c].label}
                        </option>
                      ))}
                    </select>
                    <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)' }}>
                      {info.abilityName}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div>
          <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: 8 }}>
            Players ({activePlayers.length}/4)
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {activePlayers.map((p) => (
              <div
                key={p.id}
                className="switch-row"
                style={{
                  borderColor: p.color ? COLOR_HEX[p.color] : 'var(--border-color)',
                  borderWidth: 2,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: '1.45rem' }}>{p.avatar}</span>
                  <div>
                    <div style={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
                      {p.nickname}
                      {p.id === myPlayerId && (
                        <span className="badge" style={{ background: 'var(--bg-pill)', color: 'var(--accent)' }}>
                          You
                        </span>
                      )}
                      {p.isHost && (
                        <span className="badge" style={{ background: 'var(--yellow-soft)', color: 'var(--yellow-dark)' }}>
                          <Crown size={12} /> Host
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                      {p.color ? p.color.toUpperCase() : 'No color'} •{' '}
                      {p.connected ? 'Online' : 'Disconnected'}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {!p.connected && isHost && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: '6px 10px', fontSize: '0.78rem' }}
                      onClick={() => onRemovePlayer(p.id)}
                    >
                      Remove
                    </button>
                  )}
                  <span
                    className="badge"
                    style={{
                      background: p.isHost || p.isReady ? 'var(--green-soft)' : 'var(--bg-pill)',
                      color: p.isHost || p.isReady ? 'var(--green-dark)' : 'var(--text-secondary)',
                      padding: '5px 10px',
                    }}
                  >
                    {p.isHost ? 'Host Ready' : p.isReady ? 'Ready' : 'Not Ready'}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {spectators.length > 0 && (
            <div style={{ marginTop: 10, fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              Spectators: {spectators.map((s) => `${s.avatar} ${s.nickname}`).join(', ')}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {!me?.isSpectator && !isHost && (
            <button
              type="button"
              className={`btn ${me?.isReady ? 'btn-secondary' : 'btn-success'}`}
              style={{ flex: 1 }}
              onClick={onToggleReady}
            >
              {me?.isReady ? 'Cancel Ready' : 'I am Ready!'}
            </button>
          )}
          {isHost && (
            <button
              type="button"
              className="btn btn-success"
              style={{ flex: 1 }}
              disabled={!canStart}
              onClick={onStartGame}
            >
              <Play size={18} />
              {activePlayers.length < 2
                ? 'Need at least 2 players'
                : !canStart
                  ? 'Waiting for players to Ready up'
                  : 'Start Match'}
            </button>
          )}
        </div>
      </div>

      {/* Room Rules & Settings */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h3 style={{ margin: 0 }}>Mode &amp; House Rules</h3>
          <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
            {isHost ? 'You control settings' : 'Host controls settings'}
          </span>
        </div>

        {/* Game Mode Presets */}
        <div>
          <div style={{ fontWeight: 700, fontSize: '0.82rem', marginBottom: 6, color: 'var(--text-secondary)' }}>
            Game Mode
          </div>
          <div className="mode-grid">
            {(Object.keys(DEFAULT_CHAOS_CONFIG.modes) as GameModeId[]).map((modeId) => {
              const modeInfo = DEFAULT_CHAOS_CONFIG.modes[modeId];
              const active = state.config.mode === modeId;
              return (
                <button
                  key={modeId}
                  type="button"
                  disabled={!isHost}
                  className={`mode-pill ${active ? 'active' : ''}`}
                  onClick={() => onUpdateConfig({ mode: modeId })}
                >
                  <div style={{ fontWeight: 800, fontSize: '0.82rem' }}>{modeInfo.label}</div>
                  <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)', lineHeight: 1.25, marginTop: 2 }}>
                    {modeInfo.description}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Win Condition */}
        <div className="switch-row">
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Win Condition</div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              Classic (4 home), Points (200 pts), or Last Pin Standing
            </div>
          </div>
          <select
            className="input"
            style={{ width: 'auto', padding: '7px 10px', fontSize: '0.85rem' }}
            disabled={!isHost}
            value={state.config.winCondition}
            onChange={(e) => onUpdateConfig({ mode: 'custom', winCondition: e.target.value as WinCondition })}
          >
            <option value="classic">Classic (All 4 Home)</option>
            <option value="points">Points Race (200 pts)</option>
            <option value="last_pin_standing">Last Pin Standing</option>
          </select>
        </div>

        <div className="switch-row">
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Turn Timer</div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              Auto-rolls &amp; moves the most advanced pin when time runs out
            </div>
          </div>
          <select
            className="input"
            style={{ width: 'auto', padding: '7px 10px', fontSize: '0.88rem' }}
            disabled={!isHost}
            value={state.config.turnTimerSeconds}
            onChange={(e) => onUpdateConfig({ turnTimerSeconds: Number(e.target.value) })}
          >
            <option value={10}>10s (Blitz)</option>
            <option value={15}>15s (Fast)</option>
            <option value={30}>30s (Classic)</option>
            <option value={45}>45s</option>
            <option value={60}>60s</option>
            <option value={0}>No limit</option>
          </select>
        </div>

        <label className="switch-row" style={{ cursor: isHost ? 'pointer' : 'default' }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Shield size={15} /> Stack Tokens as Blocks
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              2+ same-color tokens on a square form a blockade opponents cannot pass or capture
            </div>
          </div>
          <input
            type="checkbox"
            disabled={!isHost}
            checked={state.config.blockRule}
            onChange={(e) => onUpdateConfig({ blockRule: e.target.checked })}
          />
        </label>

        <label className="switch-row" style={{ cursor: isHost ? 'pointer' : 'default' }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Bonus Roll on Capture / Home</div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              Get an extra dice roll when you bonk an opponent or bring a token home
            </div>
          </div>
          <input
            type="checkbox"
            disabled={!isHost}
            checked={state.config.bonusRollOnCaptureOrHome}
            onChange={(e) => onUpdateConfig({ bonusRollOnCaptureOrHome: e.target.checked })}
          />
        </label>

        <label className="switch-row" style={{ cursor: isHost ? 'pointer' : 'default' }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Rank 2nd &amp; 3rd Place</div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              Keep playing after the 1st winner finishes so everyone gets ranked
            </div>
          </div>
          <input
            type="checkbox"
            disabled={!isHost}
            checked={state.config.continueAfterFirstWin}
            onChange={(e) => onUpdateConfig({ continueAfterFirstWin: e.target.checked })}
          />
        </label>

        <label className="switch-row" style={{ cursor: isHost ? 'pointer' : 'default' }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Sparkles size={15} color="#8b5cf6" /> Power-Up Mode
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              Optional mystery orbs grant fair server-picked Shield &amp; Double Step cards (OFF for classic)
            </div>
          </div>
          <input
            type="checkbox"
            disabled={!isHost}
            checked={state.config.powerUpsEnabled}
            onChange={(e) => onUpdateConfig({ powerUpsEnabled: e.target.checked })}
          />
        </label>

        <label className="switch-row" style={{ cursor: isHost ? 'pointer' : 'default' }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Balanced Dice Bag (Anti-Streak)</div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              Shuffled 12-die bag per player: equal 1–6 odds, stops runaway 20-six streaks (uncheck for pure random)
            </div>
          </div>
          <input
            type="checkbox"
            disabled={!isHost}
            checked={state.config.balancedDice}
            onChange={(e) => onUpdateConfig({ balancedDice: e.target.checked })}
          />
        </label>

        <label className="switch-row" style={{ cursor: isHost ? 'pointer' : 'default' }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Auto-Move Single Choice</div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              Automatically move when only one pin can legally move (e.g. 1 pin on field or 1 pin left)
            </div>
          </div>
          <input
            type="checkbox"
            disabled={!isHost}
            checked={state.config.autoMoveSingleOption}
            onChange={(e) => onUpdateConfig({ autoMoveSingleOption: e.target.checked })}
          />
        </label>

        {/* Chaos Mechanics Toggles (Host can customize any toggle -> switches mode to custom) */}
        <details style={{ marginTop: 4 }} open={state.config.mode !== 'classic'}>
          <summary style={{ cursor: 'pointer', fontWeight: 800, fontSize: '0.88rem', color: 'var(--accent)', padding: '6px 0' }}>
            ⚡ Chaos Mechanics Toggles ({state.config.mode === 'classic' ? 'Expand to customize' : 'Active in this mode'})
          </summary>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
            {(
              [
                ['pinClassesEnabled', 'Pin Classes (Bishop/Sniper/Ninja/Tank)', 'Each pin has an active ability with cooldown & uses'],
                ['snipeEnabled', 'Bishop & Sniper Snipes', 'Long-range diagonal or straight-line snipes off-track'],
                ['alliancesEnabled', 'Alliances & Betrayals', '4-turn truces; breaking one deducts points & adds bounty'],
                ['bountiesEnabled', 'Leader Bounties', 'Bonus points for knocking out marked high-streak players'],
                ['tradeEnabled', 'Card & Point Trading', 'Send live power-up and point swaps mid-match'],
                ['pleadEnabled', 'Mercy Pleas', 'Plead for 1-round immunity; sparing grants mercy points'],
                ['chaosTilesEnabled', 'Chaos Board Tiles (⚡💣🎁)', 'Speed boosts, bombs (-5 steps), and free loot tiles'],
                ['stormEnabled', 'Storm Strikes', 'Warned lightning strikes every 5 turns push pins back'],
                ['portalsEnabled', 'Warp Portals (🌀)', 'Paired portals teleport pins across opposite sides'],
                ['catchUpLootEnabled', 'Catch-Up Care Packages', 'Trailing players receive fair bonus cards'],
                ['shortTrackEnabled', 'Short Track (Speed Chaos)', 'Half-length outer ring turning home at step 24'],
              ] as Array<[keyof RoomConfig, string, string]>
            ).map(([key, title, desc]) => (
              <label key={key} className="switch-row" style={{ cursor: isHost ? 'pointer' : 'default' }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>{title}</div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>{desc}</div>
                </div>
                <input
                  type="checkbox"
                  disabled={!isHost}
                  checked={Boolean(state.config[key])}
                  onChange={(e) => onUpdateConfig({ mode: 'custom', [key]: e.target.checked })}
                />
              </label>
            ))}
          </div>
        </details>

        <label className="switch-row" style={{ cursor: isHost ? 'pointer' : 'default' }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Victory Memes</div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              Show a celebratory meme overlay when a player wins
            </div>
          </div>
          <input
            type="checkbox"
            disabled={!isHost}
            checked={state.config.memesEnabled}
            onChange={(e) => onUpdateConfig({ memesEnabled: e.target.checked })}
          />
        </label>

        {state.config.memesEnabled && (
          <>
            <label className="switch-row" style={{ cursor: isHost ? 'pointer' : 'default' }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>Meme on First Pin Home</div>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                  Also celebrate when a player lands their very first pin in Home
                </div>
              </div>
              <input
                type="checkbox"
                disabled={!isHost}
                checked={state.config.memeOnFirstHome}
                onChange={(e) => onUpdateConfig({ memeOnFirstHome: e.target.checked })}
              />
            </label>

            <label className="switch-row" style={{ cursor: isHost ? 'pointer' : 'default' }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>Last-Place Reaction Meme</div>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                  Show a mini reaction meme for the trailing player
                </div>
              </div>
              <input
                type="checkbox"
                disabled={!isHost}
                checked={state.config.memeShowLoserReaction}
                onChange={(e) => onUpdateConfig({ memeShowLoserReaction: e.target.checked })}
              />
            </label>

            <div className="switch-row" style={{ flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <ImagePlus size={15} /> Custom Victory Meme (Optional)
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                  PNG/GIF/WebP under 200 KB • {state.uploadedMemes.length} uploaded in room
                </div>
              </div>
              <label className="btn btn-secondary" style={{ padding: '7px 12px', fontSize: '0.8rem' }}>
                Upload
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/gif,image/webp"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      if (typeof reader.result === 'string') {
                        onUploadMeme(file.name.replace(/\.[^.]+$/, ''), reader.result);
                      }
                    };
                    reader.readAsDataURL(file);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
