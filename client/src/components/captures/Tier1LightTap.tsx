import React from 'react';
import type { CaptureAnimationProps } from './types';

export const Tier1LightTap: React.FC<CaptureAnimationProps> = ({ event, tierConfig }) => {
  return (
    <div className="cap-stage cap-tier-1">
      <div className="cap-poof">💨</div>
      <div className="cap-actors">
        <span className={`cap-pin cap-pin-${event.attacker.color} cap-flick-attacker`} />
        <span className="cap-impact-star">💥</span>
        <span className={`cap-pin cap-pin-${event.victim.color} cap-flick-victim`} />
      </div>
      <div className="cap-caption cap-caption-1">{tierConfig.caption}</div>
      <div className="cap-sub">
        {event.attacker.nickname} flicked {event.victim.nickname} ({event.progressLost} steps lost)
      </div>
    </div>
  );
};
