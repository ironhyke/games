import React from 'react';
import { CrewmatePin } from './CrewmatePin';
import type { CaptureAnimationProps } from './types';

export const Tier3HeavyStrike: React.FC<CaptureAnimationProps> = ({ event, tierConfig }) => {
  return (
    <div className="cap-stage cap-tier-3 cap-among-stage">
      <div className="cap-finisher-tag">TARGET ELIMINATED</div>
      <div className="cap-duel-stage">
        <div className="cap-scope-reticle">🎯</div>
        <div className="cap-slam-attacker">
          <CrewmatePin color={event.attacker.color} variant="attacker" />
        </div>
        <div className="cap-anvil-drop">⚡</div>
        <div className="cap-shatter-victim">
          <CrewmatePin color={event.victim.color} variant="victim" />
        </div>
      </div>
      <div className="cap-debris-row">✨ 💫 💥 ✨</div>
      <div className="cap-caption cap-caption-3">{tierConfig.caption}</div>
      <div className="cap-sub">
        {event.victim.nickname} got sniped — {event.progressLost} steps lost!
      </div>
    </div>
  );
};
