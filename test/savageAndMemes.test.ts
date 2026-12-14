import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EVENTS_CONFIG,
  ShuffleBag,
  mapProgressToCaptureTier,
} from '../src/shared/index.js';

describe('Capture tier mapping', () => {
  it('maps exact boundary values accurately across tiers 1-5', () => {
    expect(mapProgressToCaptureTier(0).tier).toBe(1);
    expect(mapProgressToCaptureTier(10).tier).toBe(1);

    expect(mapProgressToCaptureTier(11).tier).toBe(2);
    expect(mapProgressToCaptureTier(25).tier).toBe(2);

    expect(mapProgressToCaptureTier(26).tier).toBe(3);
    expect(mapProgressToCaptureTier(40).tier).toBe(3);

    expect(mapProgressToCaptureTier(41).tier).toBe(4);
    expect(mapProgressToCaptureTier(50).tier).toBe(4);

    expect(mapProgressToCaptureTier(51).tier).toBe(5);
    expect(mapProgressToCaptureTier(56).tier).toBe(5);
  });

  it('clamps out-of-range progress safely and respects custom JSON config', () => {
    expect(mapProgressToCaptureTier(-5).tier).toBe(1);
    expect(mapProgressToCaptureTier(99).tier).toBe(5);

    const custom = {
      ...DEFAULT_EVENTS_CONFIG,
      captureTiers: [
        { ...DEFAULT_EVENTS_CONFIG.captureTiers[0], minProgress: 0, maxProgress: 5, caption: 'Boop!' },
        { ...DEFAULT_EVENTS_CONFIG.captureTiers[1], minProgress: 6, maxProgress: 56, caption: 'Mega!' },
      ],
    };
    expect(mapProgressToCaptureTier(5, custom).caption).toBe('Boop!');
    expect(mapProgressToCaptureTier(6, custom).caption).toBe('Mega!');
  });
});

describe('ShuffleBag for Victory Memes', () => {
  it('returns every meme once per cycle without repeats', () => {
    const items = ['m1', 'm2', 'm3', 'm4', 'm5'];
    const bag = new ShuffleBag(items, 42);

    const firstCycle = items.map(() => bag.next());
    expect(new Set(firstCycle).size).toBe(items.length);

    // Second cycle also yields all items without repeating the last item from cycle 1 immediately
    const firstOfSecondCycle = bag.next();
    expect(firstOfSecondCycle).not.toBe(firstCycle[firstCycle.length - 1]);
  });

  it('produces identical selection for two clients using the same server seed', () => {
    const items = ['a', 'b', 'c', 'd', 'e', 'f'];
    const clientA = new ShuffleBag(items, 100);
    const clientB = new ShuffleBag(items, 100);

    const serverSeed = 987654321;
    expect(clientA.next(serverSeed)).toBe(clientB.next(serverSeed));
    expect(clientA.next(serverSeed + 1)).toBe(clientB.next(serverSeed + 1));
  });
});
