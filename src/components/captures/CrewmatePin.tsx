import React from 'react';
import type { Color } from '../../shared/index.js';

const PIN_COLORS: Record<Color, { body: string; shade: string }> = {
  red: { body: '#ef4444', shade: '#991b1b' },
  green: { body: '#10b981', shade: '#065f46' },
  yellow: { body: '#f59e0b', shade: '#b45309' },
  blue: { body: '#3b82f6', shade: '#1e40af' },
};

interface CrewmatePinProps {
  color: Color;
  variant?: 'attacker' | 'victim' | 'ejected';
  className?: string;
}

export const CrewmatePin: React.FC<CrewmatePinProps> = ({
  color,
  variant = 'victim',
  className = '',
}) => {
  const palette = PIN_COLORS[color];
  const facingLeft = variant === 'victim';

  return (
    <svg
      viewBox="0 0 80 96"
      className={`crewmate-svg ${className}`}
      aria-hidden="true"
    >
      <g transform={facingLeft ? 'translate(80,0) scale(-1,1)' : undefined}>
        {/* Backpack */}
        <rect
          x="8"
          y="30"
          width="16"
          height="34"
          rx="7"
          fill={palette.shade}
          stroke="#0f172a"
          strokeWidth="4"
        />
        {/* Main Bean/Pin Body */}
        <path
          d="M 20 34 C 20 12, 64 12, 64 34 L 64 74 C 64 81, 58 85, 52 85 L 48 85 L 48 72 L 36 72 L 36 85 L 32 85 C 25 85, 20 81, 20 74 Z"
          fill={palette.body}
          stroke="#0f172a"
          strokeWidth="4"
          strokeLinejoin="round"
        />
        {/* Visor */}
        <rect
          x="36"
          y="24"
          width="30"
          height="20"
          rx="10"
          fill={variant === 'attacker' ? '#bae6fd' : '#e0f2fe'}
          stroke="#0f172a"
          strokeWidth="3.5"
        />
        {/* Visor Reflection */}
        <ellipse cx="48" cy="30" rx="8" ry="3.5" fill="#ffffff" opacity="0.85" />
        {/* Dramatic attacker glint or panicked victim sweat */}
        {variant === 'attacker' && (
          <path d="M 41 34 L 60 32" stroke="#ef4444" strokeWidth="3" strokeLinecap="round" />
        )}
        {variant === 'victim' && (
          <path
            d="M 18 14 C 14 20, 14 25, 18 25 C 22 25, 22 20, 18 14 Z"
            fill="#38bdf8"
            stroke="#0f172a"
            strokeWidth="2"
          />
        )}
      </g>
    </svg>
  );
};
