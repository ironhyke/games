import React from 'react';

interface Dice3DProps {
  value: number | null;
  rolling: boolean;
  accentColor?: string;
  onClick?: () => void;
  disabled?: boolean;
}

const FACE_TRANSFORMS: Record<number, string> = {
  1: 'rotateX(0deg) rotateY(0deg)',
  2: 'rotateY(-90deg)',
  3: 'rotateX(-90deg)',
  4: 'rotateX(90deg)',
  5: 'rotateY(90deg)',
  6: 'rotateY(180deg)',
};

// 3x3 grid indices (0..8) for pips of each face 1..6
const PIP_LAYOUTS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function DiceFace({ face, className }: { face: number; className: string }) {
  const activePips = new Set(PIP_LAYOUTS[face]);
  return (
    <div className={`dice-face ${className}`}>
      {Array.from({ length: 9 }).map((_, idx) =>
        activePips.has(idx) ? (
          <span key={idx} className={`dice-pip ${face === 1 || face === 6 ? 'red-pip' : ''}`} />
        ) : (
          <span key={idx} />
        ),
      )}
    </div>
  );
}

export const Dice3D: React.FC<Dice3DProps> = ({ value, rolling, accentColor, onClick, disabled }) => {
  const face = value ?? 1;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={value ? `Dice showing ${value}` : 'Roll dice'}
      style={{
        background: 'transparent',
        border: 'none',
        padding: 4,
        cursor: disabled ? 'default' : 'pointer',
        filter: accentColor && !disabled ? `drop-shadow(0 0 12px ${accentColor})` : undefined,
      }}
    >
      <div className="dice-scene">
        <div
          className={`dice-cube ${rolling ? 'rolling' : ''}`}
          style={{
            transform: rolling ? undefined : FACE_TRANSFORMS[face],
          }}
        >
          <DiceFace face={1} className="face-1" />
          <DiceFace face={2} className="face-2" />
          <DiceFace face={3} className="face-3" />
          <DiceFace face={4} className="face-4" />
          <DiceFace face={5} className="face-5" />
          <DiceFace face={6} className="face-6" />
        </div>
      </div>
    </button>
  );
};
