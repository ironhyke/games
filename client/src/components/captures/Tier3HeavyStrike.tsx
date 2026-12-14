import React from 'react';
import type { CaptureAnimationProps } from './types';

export const Tier3HeavyStrike: React.FC<CaptureAnimationProps> = ({ event, tierConfig }) => {
  return (
    <div className="cap-stage cap-tier-3">
      <div className="cap-anvil-drop">⚡ 🪨 ⚡</div>
      <div className="cap-actors">
        <span className={`cap-pin cap-pin-${event.attacker.color}`} />
        <span className={`cap-pin cap-pin-${event.victim.color} cap-shatter-victim`} />
      </div>
      <div className="cap-debris-row">✨ 💫 💥 ✨</div>
      <div className="cap-caption cap-caption-3">{tierConfig.caption}</div>
      <div className="cap-sub">
        {event.victim.nickname} lost {event.progressLost} hard-earned steps!
      </div>
    </div>
  );
};
