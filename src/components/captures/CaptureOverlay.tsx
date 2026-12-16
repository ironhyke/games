import React, { useEffect, useState } from 'react';
import {
  CaptureEventPayload,
  CaptureTierConfig,
  EventsConfig,
  mapProgressToCaptureTier,
} from '../../shared/index.js';
import { soundEngine } from '../../audio/soundEngine';
import type { MemeItem, MemeRating, MemeSource } from '../../memes/MemeProvider';
import { pickMemeWithShuffleBag } from '../../memes/memeService';
import { Tier1LightTap } from './Tier1LightTap';
import { Tier2MediumHit } from './Tier2MediumHit';
import { Tier3HeavyStrike } from './Tier3HeavyStrike';
import { Tier4BrutalBlast } from './Tier4BrutalBlast';
import { Tier5MaxTragedy } from './Tier5MaxTragedy';
import type { CaptureAnimationProps } from './types';

const TIER_COMPONENT_REGISTRY: Record<string, React.FC<CaptureAnimationProps>> = {
  Tier1LightTap,
  Tier2MediumHit,
  Tier3HeavyStrike,
  Tier4BrutalBlast,
  Tier5MaxTragedy,
};

export const EXECUTION_VIDEO_CLIPS = [
  '/videos/kill-1.mp4',
  '/videos/kill-2.mp4',
  '/videos/kill-3.mp4',
  '/videos/kill-4.mp4',
] as const;

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

interface CaptureOverlayProps {
  event: CaptureEventPayload;
  eventsConfig: EventsConfig;
  reducedEffects: boolean;
  showMemes: boolean;
  memeSource: MemeSource;
  memeRating: MemeRating;
  onComplete: () => void;
}

export const CaptureOverlay: React.FC<CaptureOverlayProps> = ({
  event,
  eventsConfig,
  reducedEffects,
  showMemes,
  memeSource,
  memeRating,
  onComplete,
}) => {
  const [captureGif, setCaptureGif] = useState<MemeItem | null>(null);
  const [gifFailed, setGifFailed] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);

  const tierConfig: CaptureTierConfig = mapProgressToCaptureTier(event.progressLost, eventsConfig);
  const TierComponent = TIER_COMPONENT_REGISTRY[tierConfig.component] ?? Tier1LightTap;
  const maxAllowed = tierConfig.tier === 5 ? 3500 : 2500;
  const baseDuration = Math.max(tierConfig.durationMs, 2150);
  const durationMs = reducedEffects ? 1100 : Math.min(maxAllowed, baseDuration);

  const seed = hashSeed(event.eventId);
  const clipUrl = EXECUTION_VIDEO_CLIPS[seed % EXECUTION_VIDEO_CLIPS.length];

  useEffect(() => {
    soundEngine.playCaptureTier(tierConfig.tier);
    const timer = window.setTimeout(onComplete, durationMs);
    return () => clearTimeout(timer);
  }, [event.eventId, tierConfig.tier, durationMs, onComplete]);

  useEffect(() => {
    if (!showMemes || reducedEffects) return;
    let active = true;
    pickMemeWithShuffleBag({
      category: 'capture',
      seed,
      source: memeSource,
      rating: memeRating,
      config: eventsConfig,
    }).then((item) => {
      if (active) setCaptureGif(item);
    });
    return () => {
      active = false;
    };
  }, [event.eventId, seed, showMemes, reducedEffects, memeSource, memeRating, eventsConfig]);

  return (
    <div
      className={`capture-overlay ${reducedEffects ? 'reduced' : `tier-${tierConfig.tier}`}`}
      onClick={onComplete}
      role="button"
      tabIndex={0}
      aria-label="Skip capture animation"
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') onComplete();
      }}
    >
      {reducedEffects ? (
        <div className="cap-reduced-card">
          <div className="cap-caption">{tierConfig.caption}</div>
          <div className="cap-sub">
            {event.attacker.nickname} captured {event.victim.nickname} (-{event.progressLost} steps)
          </div>
        </div>
      ) : (
        <div className="cap-stack">
          {!videoFailed ? (
            <div className={`cap-stage cap-among-kill-bg cap-tier-${tierConfig.tier}`}>
              <div className="cap-finisher-tag">
                TIER {tierConfig.tier} • {tierConfig.vibe.toUpperCase()}
              </div>
              <div className="cap-video-wrap">
                <video
                  key={clipUrl}
                  src={clipUrl}
                  autoPlay
                  muted
                  playsInline
                  loop
                  className="cap-exec-video"
                  onError={() => setVideoFailed(true)}
                />
              </div>
              <div className={`cap-caption cap-caption-${tierConfig.tier}`}>{tierConfig.caption}</div>
              <div className="cap-sub">
                {event.attacker.nickname} executed {event.victim.nickname} (-{event.progressLost} steps)
              </div>
            </div>
          ) : (
            <TierComponent event={event} tierConfig={tierConfig} />
          )}

          {showMemes && captureGif && !gifFailed && (
            <div className="cap-gif-card">
              <img
                src={captureGif.url}
                alt={captureGif.title}
                className="cap-meme-gif"
                onError={() => setGifFailed(true)}
              />
            </div>
          )}
        </div>
      )}
      <div className="cap-skip-hint">Tap anywhere to skip</div>
    </div>
  );
};
