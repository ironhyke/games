import React from 'react';
import { Accessibility, Image, Music, ShieldAlert, Volume2, VolumeX, X } from 'lucide-react';
import type { MemeRating, MemeSource } from '../memes/MemeProvider';
import { isApiConfigured } from '../memes/memeService';

export interface PlayerPreferences {
  reducedEffects: boolean;
  memesEnabled: boolean;
  memeSource: MemeSource;
  memeRating: MemeRating;
  showLoserReaction: boolean;
}

interface SettingsModalProps {
  prefs: PlayerPreferences;
  muted: boolean;
  musicOn: boolean;
  onUpdatePrefs: (patch: Partial<PlayerPreferences>) => void;
  onToggleMute: () => void;
  onToggleMusic: () => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  prefs,
  muted,
  musicOn,
  onUpdatePrefs,
  onToggleMute,
  onToggleMusic,
  onClose,
}) => {
  const klipyReady = isApiConfigured('klipy');
  const giphyReady = isApiConfigured('giphy');
  const tenorReady = isApiConfigured('tenor');

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 75,
        background: 'rgba(10, 14, 28, 0.68)',
        display: 'grid',
        placeItems: 'center',
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        className="card"
        style={{ maxWidth: 480, width: '100%', display: 'flex', flexDirection: 'column', gap: 12 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0 }}>Game Settings</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close settings">
            <X size={16} />
          </button>
        </div>

        <label className="switch-row" style={{ cursor: 'pointer' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Sound Effects</div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                Mute all dice, hop, capture, and win audio
              </div>
            </div>
          </div>
          <input type="checkbox" checked={!muted} onChange={onToggleMute} />
        </label>

        <label className="switch-row" style={{ cursor: 'pointer' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Music size={18} />
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Background Music</div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                Gentle synthesized arcade melody
              </div>
            </div>
          </div>
          <input type="checkbox" checked={musicOn} onChange={onToggleMusic} />
        </label>

        <label className="switch-row" style={{ cursor: 'pointer' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Accessibility size={18} />
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Reduced Effects</div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                Replace capture cinematics with a quick flash &amp; caption
              </div>
            </div>
          </div>
          <input
            type="checkbox"
            checked={prefs.reducedEffects}
            onChange={(e) => onUpdatePrefs({ reducedEffects: e.target.checked })}
          />
        </label>

        <label className="switch-row" style={{ cursor: 'pointer' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Image size={18} />
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Show Victory Memes</div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                Display celebratory meme overlay on wins (when enabled in room)
              </div>
            </div>
          </div>
          <input
            type="checkbox"
            checked={prefs.memesEnabled}
            onChange={(e) => onUpdatePrefs({ memesEnabled: e.target.checked })}
          />
        </label>

        <div className="switch-row">
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Meme Source</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
              Local library always works offline; APIs fall back to local if unconfigured
            </div>
          </div>
          <select
            className="input"
            style={{ width: 'auto', padding: '7px 10px', fontSize: '0.84rem' }}
            value={prefs.memeSource}
            onChange={(e) => onUpdatePrefs({ memeSource: e.target.value as MemeSource })}
          >
            <option value="auto">Auto (API + Local)</option>
            <option value="klipy">KLIPY {klipyReady ? '(Active)' : '(No Key -> Local)'}</option>
            <option value="local">Local Library</option>
            <option value="giphy">GIPHY {giphyReady ? '' : '(No Key -> Local)'}</option>
            <option value="tenor">Tenor {tenorReady ? '' : '(No Key -> Local)'}</option>
          </select>
        </div>

        <div className="switch-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldAlert size={17} />
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Content Filter (API Rating)</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                Safe-search rating for GIPHY / Tenor results
              </div>
            </div>
          </div>
          <select
            className="input"
            style={{ width: 'auto', padding: '7px 10px', fontSize: '0.84rem' }}
            value={prefs.memeRating}
            onChange={(e) => onUpdatePrefs({ memeRating: e.target.value as MemeRating })}
          >
            <option value="g">G (All Ages)</option>
            <option value="pg">PG (Mild)</option>
          </select>
        </div>

        <label className="switch-row" style={{ cursor: 'pointer' }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Last-Place Reaction Meme</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
              Show a mini reaction thumbnail for the trailing player
            </div>
          </div>
          <input
            type="checkbox"
            checked={prefs.showLoserReaction}
            onChange={(e) => onUpdatePrefs({ showLoserReaction: e.target.checked })}
          />
        </label>
      </div>
    </div>
  );
};
