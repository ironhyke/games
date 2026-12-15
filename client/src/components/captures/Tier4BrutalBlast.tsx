import React from 'react';
import { CrewmatePin } from './CrewmatePin';
import type { CaptureAnimationProps } from './types';

export const Tier4BrutalBlast: React.FC<CaptureAnimationProps> = ({ event, tierConfig }) => {
  return (
    <div className="cap-stage cap-tier-4 cap-among-kill-bg">
      <div className="cap-slash-bar" />
      <div className="cap-finisher-tag">FINISHING MOVE • 360° BONK</div>
      <div className="cap-zoom-frame cap-duel-stage">
        <div className="cap-slam-attacker">
          <CrewmatePin color={event.attacker.color} variant="attacker" />
        </div>
        <div className="cap-blast-wave">💥⚡💥</div>
        <div className="cap-cannon-victim">
          <CrewmatePin color={event.victim.color} variant="victim" />
        </div>
      </div>
      <div className="cap-caption cap-caption-4">{tierConfig.caption}</div>
      <div className="cap-sub">
        {event.attacker.nickname} eliminated {event.victim.nickname} ({event.progressLost} steps lost!)
      </div>
    </div>
  );
};
