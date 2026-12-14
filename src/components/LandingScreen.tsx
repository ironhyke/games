import React, { useState } from 'react';
import { AVATAR_OPTIONS } from '../shared/index.js';
import { Dices, ShieldCheck, Sparkles, Users } from 'lucide-react';

interface LandingScreenProps {
  initialRoomCode: string;
  initialNickname: string;
  initialAvatar: string;
  busy: boolean;
  error: string | null;
  onCreateRoom: (nickname: string, avatar: string) => void;
  onJoinRoom: (roomCode: string, nickname: string, avatar: string, asSpectator: boolean) => void;
}

export const LandingScreen: React.FC<LandingScreenProps> = ({
  initialRoomCode,
  initialNickname,
  initialAvatar,
  busy,
  error,
  onCreateRoom,
  onJoinRoom,
}) => {
  const [nickname, setNickname] = useState(initialNickname);
  const [avatar, setAvatar] = useState(initialAvatar || AVATAR_OPTIONS[0]);
  const [roomCode, setRoomCode] = useState(initialRoomCode);
  const [asSpectator, setAsSpectator] = useState(false);

  const trimmedName = nickname.trim();

  return (
    <div className="landing-wrap">
      <div className="hero-banner">
        <div
          className="badge"
          style={{
            background: 'var(--bg-pill)',
            color: 'var(--accent)',
            padding: '6px 12px',
            marginBottom: 12,
            fontSize: '0.82rem',
          }}
        >
          <ShieldCheck size={15} /> Server-Verified Fair Dice • No Signups
        </div>
        <h1>Ludo Party</h1>
        <p>
          Classic 2–4 player online Ludo with friends. Create a room, share the 6-character code or link,
          and play right in your browser.
        </p>
      </div>

      {error && (
        <div
          className="card"
          style={{
            background: 'var(--red-soft)',
            borderColor: 'var(--red-main)',
            color: 'var(--text-primary)',
            padding: '12px 16px',
            fontWeight: 700,
          }}
        >
          {error}
        </div>
      )}

      <div className="landing-grid">
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 style={{ margin: 0, fontSize: '1.25rem' }}>1. Your Profile</h2>
          <div>
            <label
              htmlFor="nickname-input"
              style={{ display: 'block', fontWeight: 700, fontSize: '0.85rem', marginBottom: 6 }}
            >
              Nickname
            </label>
            <input
              id="nickname-input"
              className="input"
              maxLength={18}
              placeholder="e.g. DiceWizard"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
            />
          </div>

          <div>
            <span style={{ display: 'block', fontWeight: 700, fontSize: '0.85rem', marginBottom: 6 }}>
              Choose Avatar
            </span>
            <div className="avatar-grid">
              {AVATAR_OPTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  className={`avatar-btn ${avatar === emoji ? 'active' : ''}`}
                  onClick={() => setAvatar(emoji)}
                  aria-label={`Select avatar ${emoji}`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Sparkles size={20} color="var(--accent)" />
              <h2 style={{ margin: 0, fontSize: '1.25rem' }}>2. Start a New Room</h2>
            </div>
            <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
              You become the room host and can customize house rules, turn timer, and power-ups.
            </p>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !trimmedName}
              onClick={() => onCreateRoom(trimmedName, avatar)}
            >
              <Dices size={18} /> Create Private Room
            </button>
          </div>

          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Users size={20} color="var(--green-main)" />
              <h2 style={{ margin: 0, fontSize: '1.25rem' }}>Or Join a Friend</h2>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="input"
                maxLength={6}
                placeholder="6-CHAR CODE"
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                style={{ textTransform: 'uppercase', letterSpacing: '0.14em', fontWeight: 800 }}
              />
              <button
                type="button"
                className="btn btn-success"
                disabled={busy || !trimmedName || roomCode.trim().length !== 6}
                onClick={() => onJoinRoom(roomCode.trim(), trimmedName, avatar, asSpectator)}
                style={{ whiteSpace: 'nowrap' }}
              >
                Join Room
              </button>
            </div>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: '0.86rem',
                color: 'var(--text-secondary)',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={asSpectator}
                onChange={(e) => setAsSpectator(e.target.checked)}
              />
              Join as Spectator (watch without playing)
            </label>
          </div>
        </div>
      </div>
    </div>
  );
};
