import { EventsConfig, ShuffleBag, UploadedMeme } from '../shared/index.js';
import type { MemeCategory, MemeItem, MemeProvider, MemeRating, MemeSource } from './MemeProvider';
import { GiphyMemeProvider } from './giphyProvider';
import { KlipyMemeProvider } from './klipyProvider';
import { LocalLibraryMemeProvider } from './localProvider';
import { TenorMemeProvider } from './tenorProvider';

const localProvider = new LocalLibraryMemeProvider();
const klipyProvider = new KlipyMemeProvider();
const giphyProvider = new GiphyMemeProvider();
const tenorProvider = new TenorMemeProvider();

const bags: Record<MemeCategory, ShuffleBag<MemeItem>> = {
  victory: new ShuffleBag<MemeItem>([]),
  loser: new ShuffleBag<MemeItem>([]),
  capture: new ShuffleBag<MemeItem>([]),
};
const lastBagKeys: Record<MemeCategory, string> = {
  victory: '',
  loser: '',
  capture: '',
};
const responseCache = new Map<string, MemeItem[]>();
const preloadedUrls = new Set<string>();

function preloadMeme(item: MemeItem): void {
  if (typeof window === 'undefined' || preloadedUrls.has(item.url)) return;
  preloadedUrls.add(item.url);
  if (item.mediaType === 'image') {
    const img = new Image();
    img.src = item.url;
  }
}

export function getProviderChain(source: MemeSource): MemeProvider[] {
  if (source === 'local') return [localProvider];
  if (source === 'klipy') return [klipyProvider, localProvider];
  if (source === 'giphy') return [giphyProvider, localProvider];
  if (source === 'tenor') return [tenorProvider, localProvider];
  // 'auto': try configured external APIs (KLIPY first), always fall back to local library
  const chain: MemeProvider[] = [];
  if (klipyProvider.isConfigured()) chain.push(klipyProvider);
  if (giphyProvider.isConfigured()) chain.push(giphyProvider);
  if (tenorProvider.isConfigured()) chain.push(tenorProvider);
  chain.push(localProvider);
  return chain;
}

export async function loadMemesForCategory(
  category: MemeCategory,
  source: MemeSource,
  rating: MemeRating,
  config: EventsConfig,
  uploadedMemes: readonly UploadedMeme[] = [],
): Promise<MemeItem[]> {
  const tags =
    category === 'victory'
      ? config.memes.victoryCategories
      : category === 'capture'
        ? config.memes.captureCategories ?? ['bonk cartoon', 'ouch funny']
        : config.memes.loserCategories;

  const cacheKey = `${source}:${category}:${rating}:${tags.join(',')}`;
  let items = responseCache.get(cacheKey) ?? [];

  if (items.length === 0) {
    for (const provider of getProviderChain(source)) {
      if (!provider.isConfigured()) continue;
      try {
        const fetched = await provider.listMemes(category, rating, tags);
        if (fetched.length > 0) {
          items = fetched;
          responseCache.set(cacheKey, items);
          break;
        }
      } catch {
        // fall through to next provider in chain
      }
    }
  }

  if (category === 'victory' && uploadedMemes.length > 0) {
    const customItems: MemeItem[] = uploadedMemes.map((u) => ({
      id: `upload-${u.id}`,
      title: `${u.title} (by ${u.uploaderName})`,
      url: u.dataUrl,
      mediaType: 'image',
      tags: ['custom'],
      category: 'victory',
      rating: 'g',
    }));
    items = [...customItems, ...items];
  }

  items.slice(0, 8).forEach(preloadMeme);
  return items;
}

export async function pickMemeWithShuffleBag(params: {
  category: MemeCategory;
  seed: number;
  source: MemeSource;
  rating: MemeRating;
  config: EventsConfig;
  uploadedMemes?: readonly UploadedMeme[];
}): Promise<MemeItem | null> {
  const items = await loadMemesForCategory(
    params.category,
    params.source,
    params.rating,
    params.config,
    params.uploadedMemes ?? [],
  );
  if (items.length === 0) return null;

  const bag = bags[params.category];
  const itemsKey = items.map((m) => m.id).join('|');
  if (itemsKey !== lastBagKeys[params.category]) {
    bag.setItems(items);
    lastBagKeys[params.category] = itemsKey;
  }

  const picked = bag.next(params.seed);
  if (picked) preloadMeme(picked);
  return picked;
}

export function isApiConfigured(source: 'klipy' | 'giphy' | 'tenor'): boolean {
  if (source === 'klipy') return klipyProvider.isConfigured();
  return source === 'giphy' ? giphyProvider.isConfigured() : tenorProvider.isConfigured();
}
