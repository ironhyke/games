import React, { useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
import type { EventsConfig, GameWonEventPayload, UploadedMeme } from '../shared/index.js';
import { Volume2, VolumeX, X } from 'lucide-react';
import type { MemeItem, MemeRating, MemeSource } from '../memes/MemeProvider';
import { pickMemeWithShuffleBag } from '../memes/memeService';

interface VictoryMemeOverlayProps {
  event: GameWonEventPayload;
  eventsConfig: EventsConfig;
  memeSource: MemeSource;
  memeRating: MemeRating;
  showLoserReaction: boolean;
  uploadedMemes: readonly UploadedMeme[];
  onClose: () => void;
}

export const VictoryMemeOverlay: React.FC<VictoryMemeOverlayProps> = ({
  event,
  eventsConfig,
  memeSource,
  memeRating,
  showLoserReaction,
  uploadedMemes,
  onClose,
}) => {
  const [winnerMeme, setWinnerMeme] = useState<MemeItem | null>(null);
  const [loserMeme, setLoserMeme] = useState<MemeItem | null>(null);
  const [mediaFailed, setMediaFailed] = useState(false);
  const [videoMuted, setVideoMuted] = useState(true); // Muted by default for autoplay compliance

  const durationMs = Math.min(5000, Math.max(3000, eventsConfig.memes.durationMs || 4200));

  useEffect(() => {
    let active = true;
    confetti({ particleCount: 90, spread: 80, origin: { y: 0.55 } });

    pickMemeWithShuffleBag({
      category: 'victory',
      seed: event.seed,
      source: memeSource,
      rating: memeRating,
      config: eventsConfig,
      uploadedMemes,
    }).then((item) => {
      if (active) setWinnerMeme(item);
    });

    if (showLoserReaction && event.lastPlacePlayer) {
      pickMemeWithShuffleBag({
        category: 'loser',
        seed: event.seed ^ 0x9e3779b9,
        source: memeSource,
        rating: memeRating,
        config: eventsConfig,
      }).then((item) => {
        if (active) setLoserMeme(item);
      });
    }

    const timer = window.setTimeout(onClose, durationMs);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [event, eventsConfig, memeSource, memeRating, showLoserReaction, uploadedMemes, durationMs, onClose]);

  const headline =
    event.trigger === 'first_home'
      ? `${event.nickname} GOT 1ST PIN HOME!`
      : `${event.nickname} WINS!`;

  return (
    <div className="victory-meme-backdrop" onClick={onClose} role="dialog" aria-label="Victory Meme">
      <div className="victory-meme-card" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="icon-btn victory-meme-close"
          onClick={onClose}
          aria-label="Close meme"
        >
          <X size={16} />
        </button>

        <div className="victory-meme-headline">{headline}</div>

        <div className="victory-meme-media-wrap">
          {winnerMeme && !mediaFailed ? (
            winnerMeme.mediaType === 'video' ? (
              <div style={{ position: 'relative', width: '100%' }}>
                <video
                  src={winnerMeme.url}
                  autoPlay
                  loop
                  muted={videoMuted}
                  playsInline
                  className="victory-meme-media"
                  onError={() => setMediaFailed(true)}
                />
                <button
                  type="button"
                  className="icon-btn victory-unmute-btn"
                  onClick={() => setVideoMuted((m) => !m)}
                >
                  {videoMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                  <span>{videoMuted ? 'Tap to unmute' : 'Sound on'}</span>
                </button>
              </div>
            ) : (
              <img
                src={winnerMeme.url}
                alt={winnerMeme.title}
                className="victory-meme-media"
                onError={() => setMediaFailed(true)}
              />
            )
          ) : (
            <div className="victory-meme-fallback">
              <div style={{ fontSize: '4rem' }}>🏆🎉</div>
              <div style={{ fontWeight: 800, fontSize: '1.1rem' }}>Champion Celebration!</div>
            </div>
          )}
        </div>

        {winnerMeme && !mediaFailed && (
          <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
            {winnerMeme.title}
          </div>
        )}

        {showLoserReaction && event.lastPlacePlayer && loserMeme && (
          <div className="loser-reaction-pill">
            <img
              src={loserMeme.url}
              alt={loserMeme.title}
              className="loser-reaction-thumb"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
            <div style={{ textAlign: 'left', fontSize: '0.78rem' }}>
              <div style={{ fontWeight: 800 }}>{event.lastPlacePlayer.nickname} (Last Place)</div>
              <div style={{ color: 'var(--text-secondary)' }}>{loserMeme.title}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
