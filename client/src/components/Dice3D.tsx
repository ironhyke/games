import React, { useEffect, useState } from 'react';

interface Dice3DProps {
  value: number | null;
  rolling: boolean;
  accentColor?: string;
  onClick?: () => void;
  disabled?: boolean;
}

// 3x3 grid indices (0..8) for pips of each face 1..6
const PIP_LAYOUTS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

export const Dice3D: React.FC<Dice3DProps> = ({
  value,
  rolling,
  accentColor,
  onClick,
  disabled,
}) => {
  const [spinFace, setSpinFace] = useState(1);

  useEffect(() => {
    if (!rolling) return;
    const id = window.setInterval(() => {
      setSpinFace((prev) => (prev % 6) + 1);
    }, 85);
    return () => clearInterval(id);
  }, [rolling]);

  const face = rolling ? spinFace : (value ?? 1);
  const activePips = new Set(PIP_LAYOUTS[face] ?? PIP_LAYOUTS[1]);

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`dice-btn ${rolling ? 'rolling' : ''} ${!disabled ? 'interactive' : ''}`}
      aria-label={value ? `Dice showing ${value}` : 'Roll dice'}
      style={{
        boxShadow:
          accentColor && !disabled
            ? `0 6px 0 #cbd5e1, 0 0 18px ${accentColor}88`
            : '0 6px 0 #cbd5e1, 0 10px 20px rgba(15, 23, 42, 0.22)',
      }}
    >
      <div className="dice-face-flat">
        {Array.from({ length: 9 }).map((_, idx) =>
          activePips.has(idx) ? (
            <span
              key={idx}
              className={`dice-pip ${face === 1 || face === 6 ? 'red-pip' : ''}`}
            />
          ) : (
            <span key={idx} />
          ),
        )}
      </div>
      {value !== null && !rolling && (
        <span className="dice-number-tag">{value}</span>
      )}
    </button>
  );
};
