import React from 'react';
import type { CaptureAnimationProps } from './types';

export const Tier5MaxTragedy: React.FC<CaptureAnimationProps> = ({ event, tierConfig }) => {
  return (
    <div className="cap-stage cap-tier-5">
      <div className="cap-tragedy-banner">MAXIMUM TRAGEDY</div>
      <div className="cap-zoom-frame cap-tragedy-scene">
        <span className="cap-home-goal">🏠★</span>
        <span className={`cap-pin cap-pin-${event.victim.color} cap-reach-victim`} />
        <span className="cap-comet-hit">☄️💥</span>
      </div>
      <div className="cap-caption cap-caption-5">{tierConfig.caption}</div>
      <div className="cap-sub">
        {event.victim.nickname} was {56 - event.progressLost} steps from Home ({event.progressLost} lost)!
      </div>
    </div>
  );
};
