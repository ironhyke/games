import React from 'react';
import type { CaptureAnimationProps } from './types';

export const Tier2MediumHit: React.FC<CaptureAnimationProps> = ({ event, tierConfig }) => {
  return (
    <div className="cap-stage cap-tier-2">
      <div className="cap-dust-cloud">☁️ 💨 ☁️</div>
      <div className="cap-actors">
        <span className={`cap-pin cap-pin-${event.attacker.color} cap-slam-attacker`} />
        <span className={`cap-pin cap-pin-${event.victim.color} cap-squash-victim`} />
      </div>
      <div className="cap-caption cap-caption-2">{tierConfig.caption}</div>
      <div className="cap-sub">
        {event.attacker.nickname} flattened {event.victim.nickname} ({event.progressLost} steps lost!)
      </div>
    </div>
  );
};
