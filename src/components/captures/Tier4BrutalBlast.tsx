import React from 'react';
import type { CaptureAnimationProps } from './types';

export const Tier4BrutalBlast: React.FC<CaptureAnimationProps> = ({ event, tierConfig }) => {
  return (
    <div className="cap-stage cap-tier-4">
      <div className="cap-zoom-frame">
        <div className="cap-cannon-row">
          <span className="cap-cannon">💣</span>
          <span className="cap-blast-wave">💥🔥💥</span>
          <span className={`cap-pin cap-pin-${event.victim.color} cap-cannon-victim`} />
        </div>
        <div className="cap-debris-row">🎊 💨 ✨ 💥 🎊</div>
      </div>
      <div className="cap-caption cap-caption-4">{tierConfig.caption}</div>
      <div className="cap-sub">
        {event.attacker.nickname} blasted {event.victim.nickname} back {event.progressLost} steps!
      </div>
    </div>
  );
};
