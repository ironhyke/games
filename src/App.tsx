import React, { useCallback, useEffect, useState } from 'react';
import {
  AVATAR_OPTIONS,
  CaptureEventPayload,
  ChatMessage,
  Color,
  DEFAULT_EVENTS_CONFIG,
  EmojiReaction,
  EventsConfig,
  GameState,
  GameWonEventPayload,
  PinClass,
  PowerUpType,
  RoomConfig,
} from './shared/index.js';
import { HelpCircle, Moon, Music, Palette, Settings, Sun, Volume2, VolumeX, X } from 'lucide-react';
import { soundEngine } from './audio/soundEngine';
import { CaptureOverlay, EXECUTION_VIDEO_CLIPS } from './components/captures/CaptureOverlay';
import { GameScreen } from './components/GameScreen';
import { LandingScreen } from './components/LandingScreen';
import { LobbyScreen } from './components/LobbyScreen';
import { BoardTheme } from './components/LudoBoard';
import { PlayerPreferences, SettingsModal } from './components/SettingsModal';
import { VictoryMemeOverlay } from './components/VictoryMemeOverlay';
import { loadMemesForCategory } from './memes/memeService';
import {
  clearStoredSession,
  emitWithAck,
  getSocket,
  loadStoredSession,
  saveStoredSession,
} from './socket';

function getRoomCodeFromUrl(): string {
  const params = new URLSearchParams(window.location.search);
  return (params.get('room') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export default function App() {
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [myPlayerId, setMyPlayerId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [reactions, setReactions] = useState<EmojiReaction[]>([]);
  const [showRules, setShowRules] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [socketConnected, setSocketConnected] = useState(() => getSocket().connected);
  const [eventsConfig, setEventsConfig] = useState<EventsConfig>(DEFAULT_EVENTS_CONFIG);
  const [activeCapture, setActiveCapture] = useState<CaptureEventPayload | null>(null);
  const [activeWinMeme, setActiveWinMeme] = useState<GameWonEventPayload | null>(null);

  const [prefs, setPrefs] = useState<PlayerPreferences>(() => {
    try {
      const raw = localStorage.getItem('ludo_player_prefs');
      if (raw) return { reducedEffects: false, memesEnabled: true, memeSource: 'auto', memeRating: 'g', showLoserReaction: true, ...JSON.parse(raw) };
    } catch {
      // ignore
    }
    return {
      reducedEffects: false,
      memesEnabled: true,
      memeSource: 'auto',
      memeRating: 'g',
      showLoserReaction: true,
    };
  });

  const updatePrefs = useCallback((patch: Partial<PlayerPreferences>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem('ludo_player_prefs', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const [uiTheme, setUiTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('ludo_ui_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });
  const [boardTheme, setBoardTheme] = useState<BoardTheme>(() => {
    const saved = localStorage.getItem('ludo_board_theme');
    return saved === 'neon' || saved === 'wooden' ? saved : 'classic';
  });
  const [muted, setMuted] = useState(false);
  const [musicOn, setMusicOn] = useState(false);

  const stored = loadStoredSession();

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', uiTheme);
    localStorage.setItem('ludo_ui_theme', uiTheme);
  }, [uiTheme]);

  useEffect(() => {
    localStorage.setItem('ludo_board_theme', boardTheme);
  }, [boardTheme]);

  // Load runtime events config so tiers, durations, and meme categories can be tweaked without rebuilding
  useEffect(() => {
    fetch('/config/events.config.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg: EventsConfig | null) => {
        if (cfg && Array.isArray(cfg.captureTiers) && cfg.memes) {
          setEventsConfig(cfg);
        }
      })
      .catch(() => {});
  }, []);

  // Preload execution videos + victory, capture, and loser memes during gameplay
  useEffect(() => {
    if (!gameState || gameState.phase !== 'playing') return;
    EXECUTION_VIDEO_CLIPS.forEach((url) => {
      fetch(url).catch(() => {});
    });
    if (!prefs.memesEnabled || !gameState.config.memesEnabled) return;
    loadMemesForCategory(
      'victory',
      prefs.memeSource,
      prefs.memeRating,
      eventsConfig,
      gameState.uploadedMemes,
    ).catch(() => {});
    loadMemesForCategory('capture', prefs.memeSource, prefs.memeRating, eventsConfig).catch(() => {});
    loadMemesForCategory('loser', prefs.memeSource, prefs.memeRating, eventsConfig).catch(() => {});
  }, [
    gameState?.phase,
    gameState?.config.memesEnabled,
    gameState?.uploadedMemes,
    prefs.memesEnabled,
    prefs.memeSource,
    prefs.memeRating,
    eventsConfig,
  ]);

  const showError = useCallback((msg: string) => {
    setError(msg);
    window.setTimeout(() => {
      setError((curr) => (curr === msg ? null : curr));
    }, 4000);
  }, []);

  // Wire Socket.IO listeners + auto-rejoin on connect
  useEffect(() => {
    const socket = getSocket();

    const onState = (nextState: GameState) => {
      setGameState(nextState);
    };

    const onChat = (msg: ChatMessage) => {
      setChatMessages((prev) => [...prev.slice(-79), msg]);
    };

    const onEmoji = (reaction: EmojiReaction) => {
      setReactions((prev) => [...prev, reaction]);
      window.setTimeout(() => {
        setReactions((prev) => prev.filter((r) => r.id !== reaction.id));
      }, 2250);
    };

    const onCapture = (payload: CaptureEventPayload) => {
      window.setTimeout(() => {
        setActiveCapture(payload);
      }, 280);
    };

    const onGameWon = (payload: GameWonEventPayload) => {
      setActiveWinMeme(payload);
    };

    const tryAutoRejoin = async () => {
      const saved = loadStoredSession();
      const urlCode = getRoomCodeFromUrl();
      if (!saved) return;
      if (urlCode && urlCode !== saved.roomCode) return;

      const res = await emitWithAck<{
        ok: boolean;
        roomCode?: string;
        playerId?: string;
        sessionToken?: string;
        state?: GameState;
      }>('room:join', {
        roomCode: saved.roomCode,
        nickname: saved.nickname,
        avatar: saved.avatar,
        sessionToken: saved.sessionToken,
      });

      if (res.ok && res.state && res.playerId) {
        setGameState(res.state);
        setMyPlayerId(res.playerId);
      } else {
        clearStoredSession();
      }
    };

    const onConnect = () => {
      setSocketConnected(true);
      tryAutoRejoin();
    };
    const onDisconnect = () => {
      setSocketConnected(false);
    };

    socket.on('room:state', onState);
    socket.on('chat:message', onChat);
    socket.on('emoji:reaction', onEmoji);
    socket.on('CAPTURE', onCapture);
    socket.on('GAME_WON', onGameWon);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);

    if (socket.connected) {
      setSocketConnected(true);
      tryAutoRejoin();
    }

    return () => {
      socket.off('room:state', onState);
      socket.off('chat:message', onChat);
      socket.off('emoji:reaction', onEmoji);
      socket.off('CAPTURE', onCapture);
      socket.off('GAME_WON', onGameWon);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
    };
  }, []);

  const handleCreateRoom = async (nickname: string, avatar: string) => {
    setBusy(true);
    setError(null);
    const res = await emitWithAck<{
      ok: boolean;
      error?: string;
      roomCode?: string;
      playerId?: string;
      sessionToken?: string;
      state?: GameState;
    }>('room:create', { nickname, avatar });
    setBusy(false);

    if (!res.ok || !res.state || !res.roomCode || !res.playerId || !res.sessionToken) {
      showError(res.error ?? 'Could not create room');
      return;
    }

    saveStoredSession({
      roomCode: res.roomCode,
      playerId: res.playerId,
      sessionToken: res.sessionToken,
      nickname,
      avatar,
    });
    window.history.replaceState(null, '', `/?room=${res.roomCode}`);
    setMyPlayerId(res.playerId);
    setGameState(res.state);
    setChatMessages([]);
  };

  const handleJoinRoom = async (
    roomCode: string,
    nickname: string,
    avatar: string,
    asSpectator: boolean,
  ) => {
    setBusy(true);
    setError(null);
    const res = await emitWithAck<{
      ok: boolean;
      error?: string;
      roomCode?: string;
      playerId?: string;
      sessionToken?: string;
      state?: GameState;
    }>('room:join', { roomCode, nickname, avatar, asSpectator });
    setBusy(false);

    if (!res.ok || !res.state || !res.roomCode || !res.playerId || !res.sessionToken) {
      showError(res.error ?? 'Could not join room');
      return;
    }

    saveStoredSession({
      roomCode: res.roomCode,
      playerId: res.playerId,
      sessionToken: res.sessionToken,
      nickname,
      avatar,
    });
    window.history.replaceState(null, '', `/?room=${res.roomCode}`);
    setMyPlayerId(res.playerId);
    setGameState(res.state);
    setChatMessages([]);
  };

  const handleLeaveRoom = () => {
    clearStoredSession();
    window.history.replaceState(null, '', '/');
    const socket = getSocket();
    socket.disconnect();
    socket.connect();
    setGameState(null);
    setMyPlayerId(null);
    setChatMessages([]);
  };

  const runAction = async (event: string, payload?: unknown) => {
    const res = await emitWithAck<{ ok: boolean; error?: string }>(event, payload);
    if (!res.ok && res.error) {
      showError(res.error);
    }
  };

  const cycleBoardTheme = () => {
    setBoardTheme((prev) => (prev === 'classic' ? 'neon' : prev === 'neon' ? 'wooden' : 'classic'));
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  const toggleMusic = () => {
    const next = !musicOn;
    setMusicOn(next);
    soundEngine.setMusicEnabled(next);
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-badge">🎲</div>
          <span className="font-display">Ludo Party</span>
          {!socketConnected && (
            <span
              className="badge"
              style={{ background: 'var(--yellow-soft)', color: 'var(--yellow-dark)' }}
              title="Connecting to multiplayer server (free servers may take ~30s to wake up)"
            >
              Connecting...
            </span>
          )}
        </div>

        <div className="topbar-controls">
          <button type="button" className="icon-btn" onClick={cycleBoardTheme} title="Switch board theme">
            <Palette size={15} />
            <span style={{ textTransform: 'capitalize' }}>{boardTheme}</span>
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={() => setUiTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            title="Toggle light/dark mode"
          >
            {uiTheme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={toggleMusic}
            title="Toggle background music"
            style={{ opacity: musicOn && !muted ? 1 : 0.7 }}
          >
            <Music size={15} />
            <span className="hide-xs">{musicOn && !muted ? 'Music On' : 'Music Off'}</span>
          </button>

          <button type="button" className="icon-btn" onClick={toggleMute} title="Mute/unmute audio">
            {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </button>

          <button type="button" className="icon-btn" onClick={() => setShowSettings(true)} title="Settings">
            <Settings size={15} />
          </button>

          <button type="button" className="icon-btn" onClick={() => setShowRules(true)} title="How to play">
            <HelpCircle size={15} />
          </button>
        </div>
      </header>

      <main style={{ flex: 1 }}>
        {!gameState || !myPlayerId ? (
          <LandingScreen
            initialRoomCode={getRoomCodeFromUrl()}
            initialNickname={stored?.nickname ?? ''}
            initialAvatar={stored?.avatar ?? AVATAR_OPTIONS[0]}
            busy={busy}
            error={error}
            onCreateRoom={handleCreateRoom}
            onJoinRoom={handleJoinRoom}
          />
        ) : gameState.phase === 'lobby' ? (
          <LobbyScreen
            state={gameState}
            myPlayerId={myPlayerId}
            error={error}
            onSelectColor={(color: Color | null) => runAction('lobby:selectColor', { color })}
            onSelectPinClasses={(classes: PinClass[]) =>
              runAction('lobby:selectPinClasses', { classes })
            }
            onToggleReady={() => runAction('lobby:ready', {})}
            onUpdateConfig={(patch: Partial<RoomConfig>) => runAction('lobby:updateConfig', patch)}
            onUploadMeme={(title: string, dataUrl: string) =>
              runAction('lobby:uploadMeme', { title, dataUrl })
            }
            onStartGame={() => runAction('game:start', {})}
            onLeaveRoom={handleLeaveRoom}
            onRemovePlayer={(targetPlayerId: string) =>
              runAction('room:removePlayer', { targetPlayerId })
            }
          />
        ) : (
          <GameScreen
            state={gameState}
            myPlayerId={myPlayerId}
            boardTheme={boardTheme}
            reducedEffects={prefs.reducedEffects}
            chatMessages={chatMessages}
            reactions={reactions}
            error={error}
            onRollDice={() => runAction('game:roll', {})}
            onMoveToken={(tokenId: number) => runAction('game:move', { tokenId })}
            onUsePowerUp={(powerUp: PowerUpType) => runAction('game:powerup', { powerUp })}
            onUsePinAbility={(tokenId: number, targetColor?: Color, targetTokenId?: number) =>
              runAction('chaos:ability', { tokenId, targetColor, targetTokenId })
            }
            onProposeAlliance={(targetPlayerId: string) =>
              runAction('chaos:alliancePropose', { targetPlayerId })
            }
            onRespondAlliance={(offerId: string, accept: boolean) =>
              runAction('chaos:allianceRespond', { offerId, accept })
            }
            onOfferTrade={(
              targetPlayerId: string,
              offerPowerUp: PowerUpType | null,
              requestPowerUp: PowerUpType | null,
              offerPoints: number,
            ) =>
              runAction('chaos:tradeOffer', {
                targetPlayerId,
                offerPowerUp,
                requestPowerUp,
                offerPoints,
              })
            }
            onRespondTrade={(tradeId: string, accept: boolean) =>
              runAction('chaos:tradeRespond', { tradeId, accept })
            }
            onSendPlea={(targetPlayerId: string, message: string) =>
              runAction('chaos:pleaSend', { targetPlayerId, message })
            }
            onRespondPlea={(pleaId: string, grantMercy: boolean) =>
              runAction('chaos:pleaRespond', { pleaId, grantMercy })
            }
            onSendChat={(text: string) => runAction('chat:send', { text })}
            onSendEmoji={(emoji: string) => runAction('emoji:send', { emoji })}
            onRemovePlayer={(targetPlayerId: string) =>
              runAction('room:removePlayer', { targetPlayerId })
            }
            onRematch={(toLobby: boolean) => runAction('game:rematch', { toLobby })}
            onLeaveRoom={handleLeaveRoom}
          />
        )}
      </main>

      {activeCapture && (
        <CaptureOverlay
          event={activeCapture}
          eventsConfig={eventsConfig}
          reducedEffects={prefs.reducedEffects}
          showMemes={prefs.memesEnabled && (gameState?.config.memesEnabled ?? true)}
          memeSource={prefs.memeSource}
          memeRating={prefs.memeRating}
          onComplete={() => setActiveCapture(null)}
        />
      )}

      {activeWinMeme && prefs.memesEnabled && (gameState?.config.memesEnabled ?? true) && (
        <VictoryMemeOverlay
          event={activeWinMeme}
          eventsConfig={eventsConfig}
          memeSource={prefs.memeSource}
          memeRating={prefs.memeRating}
          showLoserReaction={prefs.showLoserReaction && (gameState?.config.memeShowLoserReaction ?? true)}
          uploadedMemes={gameState?.uploadedMemes ?? []}
          onClose={() => setActiveWinMeme(null)}
        />
      )}

      {showSettings && (
        <SettingsModal
          prefs={prefs}
          muted={muted}
          musicOn={musicOn}
          onUpdatePrefs={updatePrefs}
          onToggleMute={toggleMute}
          onToggleMusic={toggleMusic}
          onClose={() => setShowSettings(false)}
        />
      )}

      {showRules && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 70,
            background: 'rgba(10, 14, 28, 0.65)',
            display: 'grid',
            placeItems: 'center',
            padding: 16,
          }}
          onClick={() => setShowRules(false)}
        >
          <div
            className="card"
            style={{ maxWidth: 520, width: '100%', display: 'flex', flexDirection: 'column', gap: 10 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0 }}>Ludo Rules &amp; Fairness</h2>
              <button type="button" className="icon-btn" onClick={() => setShowRules(false)}>
                <X size={16} />
              </button>
            </div>
            <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6, fontSize: '0.92rem' }}>
              <li>Roll a <strong>6</strong> to bring a token out of your yard onto your Start square.</li>
              <li>Rolling a <strong>6</strong> grants an extra roll — but three 6s in a row forfeits your turn!</li>
              <li>Land on an opponent&apos;s token to bonk it back to its yard (except on Star &amp; Start safe squares).</li>
              <li>Enter your colored Home Column and land on the center Home triangle with an <strong>exact roll</strong>.</li>
              <li><strong>Fairness:</strong> Every dice roll uses server-side <code>crypto.randomInt(1, 7)</code> (unweighted, equal 1/6 probability) and all moves are verified by the server.</li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
