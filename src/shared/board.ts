import { Color, Coord } from './types.js';

export const TRACK_LENGTH = 52;
export const HOME_COLUMN_END = 55;
export const FINISHED_PROGRESS = 56;

export const START_TRACK_INDEX: Record<Color, number> = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

export const STAR_TRACK_INDICES: readonly number[] = [8, 21, 34, 47] as const;
export const SAFE_TRACK_INDICES: ReadonlySet<number> = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
export const POWERUP_SPAWN_INDICES: readonly number[] = [4, 17, 30, 43] as const;

/**
 * Clockwise 52-square outer track coordinates on a 15x15 grid (0..14).
 * Index 0 is Red's start square at (6, 1).
 */
export const MAIN_TRACK_COORDS: readonly Coord[] = [
  // 0..4: Red arm top row (left -> right)
  { row: 6, col: 1 },
  { row: 6, col: 2 },
  { row: 6, col: 3 },
  { row: 6, col: 4 },
  { row: 6, col: 5 },
  // 5..10: Top arm left col (bottom -> top)
  { row: 5, col: 6 },
  { row: 4, col: 6 },
  { row: 3, col: 6 },
  { row: 2, col: 6 }, // 8: Star
  { row: 1, col: 6 },
  { row: 0, col: 6 },
  // 11..12: Top bridge
  { row: 0, col: 7 }, // 11: Green home column entry turn
  { row: 0, col: 8 },
  // 13..17: Top arm right col (top -> bottom)
  { row: 1, col: 8 }, // 13: Green start
  { row: 2, col: 8 },
  { row: 3, col: 8 },
  { row: 4, col: 8 },
  { row: 5, col: 8 },
  // 18..23: Right arm top row (left -> right)
  { row: 6, col: 9 },
  { row: 6, col: 10 },
  { row: 6, col: 11 },
  { row: 6, col: 12 }, // 21: Star
  { row: 6, col: 13 },
  { row: 6, col: 14 },
  // 24..25: Right bridge
  { row: 7, col: 14 }, // 24: Yellow home column entry turn
  { row: 8, col: 14 },
  // 26..30: Right arm bottom row (right -> left)
  { row: 8, col: 13 }, // 26: Yellow start
  { row: 8, col: 12 },
  { row: 8, col: 11 },
  { row: 8, col: 10 },
  { row: 8, col: 9 },
  // 31..36: Bottom arm right col (top -> bottom)
  { row: 9, col: 8 },
  { row: 10, col: 8 },
  { row: 11, col: 8 },
  { row: 12, col: 8 }, // 34: Star
  { row: 13, col: 8 },
  { row: 14, col: 8 },
  // 37..38: Bottom bridge
  { row: 14, col: 7 }, // 37: Blue home column entry turn
  { row: 14, col: 6 },
  // 39..43: Bottom arm left col (bottom -> top)
  { row: 13, col: 6 }, // 39: Blue start
  { row: 12, col: 6 },
  { row: 11, col: 6 },
  { row: 10, col: 6 },
  { row: 9, col: 6 },
  // 44..49: Left arm bottom row (right -> left)
  { row: 8, col: 5 },
  { row: 8, col: 4 },
  { row: 8, col: 3 },
  { row: 8, col: 2 }, // 47: Star
  { row: 8, col: 1 },
  { row: 8, col: 0 },
  // 50..51: Left bridge
  { row: 7, col: 0 }, // 50: Red home column entry turn
  { row: 6, col: 0 },
] as const;

export const HOME_COLUMN_COORDS: Record<Color, readonly Coord[]> = {
  red: [
    { row: 7, col: 1 },
    { row: 7, col: 2 },
    { row: 7, col: 3 },
    { row: 7, col: 4 },
    { row: 7, col: 5 },
  ],
  green: [
    { row: 1, col: 7 },
    { row: 2, col: 7 },
    { row: 3, col: 7 },
    { row: 4, col: 7 },
    { row: 5, col: 7 },
  ],
  yellow: [
    { row: 7, col: 13 },
    { row: 7, col: 12 },
    { row: 7, col: 11 },
    { row: 7, col: 10 },
    { row: 7, col: 9 },
  ],
  blue: [
    { row: 13, col: 7 },
    { row: 12, col: 7 },
    { row: 11, col: 7 },
    { row: 10, col: 7 },
    { row: 9, col: 7 },
  ],
};

export const YARD_SLOT_COORDS: Record<Color, readonly Coord[]> = {
  red: [
    { row: 1.85, col: 1.85 },
    { row: 1.85, col: 3.15 },
    { row: 3.15, col: 1.85 },
    { row: 3.15, col: 3.15 },
  ],
  green: [
    { row: 1.85, col: 10.85 },
    { row: 1.85, col: 12.15 },
    { row: 3.15, col: 10.85 },
    { row: 3.15, col: 12.15 },
  ],
  yellow: [
    { row: 10.85, col: 10.85 },
    { row: 10.85, col: 12.15 },
    { row: 12.15, col: 10.85 },
    { row: 12.15, col: 12.15 },
  ],
  blue: [
    { row: 10.85, col: 1.85 },
    { row: 10.85, col: 3.15 },
    { row: 12.15, col: 1.85 },
    { row: 12.15, col: 3.15 },
  ],
};

export const FINISH_TRIANGLE_COORDS: Record<Color, Coord> = {
  red: { row: 7, col: 6.2 },
  green: { row: 6.2, col: 7 },
  yellow: { row: 7, col: 7.8 },
  blue: { row: 7.8, col: 7 },
};

/**
 * Convert a token's progress (0..50) to its global track index (0..51).
 * Returns null if the token is in the yard (-1) or in its private home column / finished (51..56).
 */
export function progressToTrackIndex(color: Color, progress: number): number | null {
  if (progress < 0 || progress > 50) return null;
  return (START_TRACK_INDEX[color] + progress) % TRACK_LENGTH;
}

export function isSafeTrackIndex(trackIndex: number): boolean {
  return SAFE_TRACK_INDICES.has(trackIndex);
}

/**
 * Get the board coordinate for a token given its color, tokenId, and progress.
 */
export function getTokenCoord(color: Color, tokenId: number, progress: number): Coord {
  if (progress < 0) {
    return YARD_SLOT_COORDS[color][tokenId];
  }
  if (progress <= 50) {
    const idx = progressToTrackIndex(color, progress)!;
    return MAIN_TRACK_COORDS[idx];
  }
  if (progress <= HOME_COLUMN_END) {
    return HOME_COLUMN_COORDS[color][progress - 51];
  }
  return FINISH_TRIANGLE_COORDS[color];
}
