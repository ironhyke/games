import React from 'react';
import { CrewmatePin } from './CrewmatePin';
import type { CaptureAnimationProps } from './types';

export const Tier5MaxTragedy: React.FC<CaptureAnimationProps> = ({ event, tierConfig }) => {
  return (
    <div className="cap-stage cap-tier-5 cap-space-ejection">
      <div className="cap-tragedy-banner">PIN EJECTED • MAXIMUM TRAGEDY</div>
      <div className="cap-space-scene">
        <span className="cap-space-stars">✦ &nbsp; ✧ &nbsp; ★ &nbsp; ✦</span>
        <div className="cap-ejected-spin">
          <CrewmatePin color={event.victim.color} variant="ejected" />
        </div>
        <span className="cap-home-goal">🏠★</span>
      </div>
      <div className="cap-caption cap-caption-5">{tierConfig.caption}</div>
      <div className="cap-ejection-text">
        {event.victim.nickname} was ejected {56 - event.progressLost} steps from Home!
      </div>
    </div>
  );
};
