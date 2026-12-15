import React from 'react';
import { CrewmatePin } from './CrewmatePin';
import type { CaptureAnimationProps } from './types';

export const Tier2MediumHit: React.FC<CaptureAnimationProps> = ({ event, tierConfig }) => {
  return (
    <div className="cap-stage cap-tier-2 cap-among-stage">
      <div className="cap-finisher-tag">TACTICAL TAKEDOWN</div>
      <div className="cap-duel-stage">
        <div className="cap-slam-attacker">
          <CrewmatePin color={event.attacker.color} variant="attacker" />
        </div>
        <div className="cap-hitmarker cap-hitmarker-big">✕</div>
        <div className="cap-squash-victim">
          <CrewmatePin color={event.victim.color} variant="victim" />
        </div>
      </div>
      <div className="cap-dust-cloud">💨 💫 💨</div>
      <div className="cap-caption cap-caption-2">{tierConfig.caption}</div>
      <div className="cap-sub">
        {event.attacker.nickname} executed {event.victim.nickname} ({event.progressLost} steps lost!)
      </div>
    </div>
  );
};
