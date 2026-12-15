import React from 'react';
import { CrewmatePin } from './CrewmatePin';
import type { CaptureAnimationProps } from './types';

export const Tier1LightTap: React.FC<CaptureAnimationProps> = ({ event, tierConfig }) => {
  return (
    <div className="cap-stage cap-tier-1 cap-among-stage">
      <div className="cap-finisher-tag">SNEAKY BONK</div>
      <div className="cap-duel-stage">
        <div className="cap-sneak-attacker">
          <CrewmatePin color={event.attacker.color} variant="attacker" />
        </div>
        <div className="cap-mallet">🔨</div>
        <div className="cap-hitmarker">✕</div>
        <div className="cap-flick-victim">
          <CrewmatePin color={event.victim.color} variant="victim" />
        </div>
      </div>
      <div className="cap-caption cap-caption-1">{tierConfig.caption}</div>
      <div className="cap-sub">
        {event.attacker.nickname} bonked {event.victim.nickname} ({event.progressLost} steps lost)
      </div>
    </div>
  );
};
