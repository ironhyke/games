import rawEventsConfig from './eventsConfig.json' with { type: 'json' };
import { Color } from './types.js';

export type CaptureTierNumber = 1 | 2 | 3 | 4 | 5;

export interface CaptureTierConfig {
  tier: CaptureTierNumber;
  minProgress: number;
  maxProgress: number;
  vibe: string;
  caption: string;
  durationMs: number;
  sound: string;
  component: string;
}

export interface MemeEventsConfig {
  durationMs: number;
  safeRating: 'g' | 'pg';
  victoryCategories: string[];
  loserCategories: string[];
  captureCategories?: string[];
}

export interface EventsConfig {
  captureTiers: CaptureTierConfig[];
  memes: MemeEventsConfig;
}

export interface CaptureEventPayload {
  eventId: string;
  attacker: {
    playerId: string;
    color: Color;
    nickname: string;
  };
  victim: {
    playerId: string;
    color: Color;
    nickname: string;
  };
  pinId: number;
  progressLost: number;
  fromTrackIndex: number;
  tier: CaptureTierNumber;
}

export interface GameWonEventPayload {
  eventId: string;
  playerId: string;
  color: Color;
  nickname: string;
  finishRank: number;
  seed: number;
  trigger: 'win' | 'first_home';
  lastPlacePlayer: {
    playerId: string;
    color: Color | null;
    nickname: string;
  } | null;
}

export const DEFAULT_EVENTS_CONFIG: EventsConfig = rawEventsConfig as EventsConfig;

/**
 * Maps a victim token's lost progress (0..56) to its configured capture tier (1..5).
 */
export function mapProgressToCaptureTier(
  progressLost: number,
  config: EventsConfig = DEFAULT_EVENTS_CONFIG,
): CaptureTierConfig {
  const clamped = Math.max(0, Math.min(56, Math.floor(progressLost)));
  const sorted = [...config.captureTiers].sort((a, b) => a.minProgress - b.minProgress);
  for (const tier of sorted) {
    if (clamped >= tier.minProgress && clamped <= tier.maxProgress) {
      return tier;
    }
  }
  return sorted[sorted.length - 1];
}

/**
 * Deterministic 32-bit PRNG (Mulberry32) so all room clients select the same meme for a server seed.
 */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Shuffle-bag that yields every item once before reshuffling, avoiding immediate repeats.
 */
export class ShuffleBag<T> {
  private items: T[];
  private bag: T[] = [];
  private lastItem: T | null = null;
  private rng: () => number;

  constructor(items: readonly T[], seed = 1337) {
    this.items = [...items];
    this.rng = createSeededRng(seed);
    this.refill(this.rng);
  }

  setItems(items: readonly T[]): void {
    this.items = [...items];
    this.bag = [];
    this.lastItem = null;
    this.refill(this.rng);
  }

  private refill(rng: () => number): void {
    if (this.items.length === 0) {
      this.bag = [];
      return;
    }
    const copy = [...this.items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    // Avoid back-to-back repeat across bag refills when multiple items exist
    if (copy.length > 1 && this.lastItem !== null && copy[copy.length - 1] === this.lastItem) {
      [copy[0], copy[copy.length - 1]] = [copy[copy.length - 1], copy[0]];
    }
    this.bag = copy;
  }

  next(overrideSeed?: number): T | null {
    if (this.items.length === 0) return null;
    if (this.bag.length === 0) {
      const rng = overrideSeed !== undefined ? createSeededRng(overrideSeed) : this.rng;
      this.refill(rng);
    } else if (overrideSeed !== undefined && this.bag.length > 1) {
      // Deterministic index inside remaining bag when server provides a per-event seed
      const rng = createSeededRng(overrideSeed);
      const idx = Math.floor(rng() * this.bag.length);
      const picked = this.bag.splice(idx, 1)[0];
      this.lastItem = picked;
      return picked;
    }
    const picked = this.bag.pop()!;
    this.lastItem = picked;
    return picked;
  }

  remaining(): number {
    return this.bag.length;
  }
}
