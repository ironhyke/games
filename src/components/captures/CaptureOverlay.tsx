import React, { useEffect } from 'react';
import {
  CaptureEventPayload,
  CaptureTierConfig,
  EventsConfig,
  mapProgressToCaptureTier,
} from '../../shared/index.js';
import { soundEngine } from '../../audio/soundEngine';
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

interface CaptureOverlayProps {
  event: CaptureEventPayload;
  eventsConfig: EventsConfig;
  reducedEffects: boolean;
  onComplete: () => void;
}

export const CaptureOverlay: React.FC<CaptureOverlayProps> = ({
  event,
  eventsConfig,
  reducedEffects,
  onComplete,
}) => {
  const tierConfig: CaptureTierConfig = mapProgressToCaptureTier(event.progressLost, eventsConfig);
  const TierComponent = TIER_COMPONENT_REGISTRY[tierConfig.component] ?? Tier1LightTap;
  const maxAllowed = tierConfig.tier === 5 ? 3500 : 2500;
  const durationMs = reducedEffects ? 1100 : Math.min(maxAllowed, tierConfig.durationMs);

  useEffect(() => {
    soundEngine.playCaptureTier(tierConfig.tier);
    const timer = window.setTimeout(onComplete, durationMs);
    return () => clearTimeout(timer);
  }, [event.eventId, tierConfig.tier, durationMs, onComplete]);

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
        <TierComponent event={event} tierConfig={tierConfig} />
      )}
      <div className="cap-skip-hint">Tap anywhere to skip</div>
    </div>
  );
};
