import { EventsConfig, ShuffleBag, UploadedMeme } from '../shared/index.js';
import type { MemeCategory, MemeItem, MemeProvider, MemeRating, MemeSource } from './MemeProvider';
import { GiphyMemeProvider } from './giphyProvider';
import { LocalLibraryMemeProvider } from './localProvider';
import { TenorMemeProvider } from './tenorProvider';

const localProvider = new LocalLibraryMemeProvider();
const giphyProvider = new GiphyMemeProvider();
const tenorProvider = new TenorMemeProvider();

const victoryBag = new ShuffleBag<MemeItem>([]);
const loserBag = new ShuffleBag<MemeItem>([]);
let lastVictoryKey = '';
let lastLoserKey = '';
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
  if (source === 'giphy') return [giphyProvider, localProvider];
  if (source === 'tenor') return [tenorProvider, localProvider];
  // 'auto': try configured external APIs first, always fall back to local library
  const chain: MemeProvider[] = [];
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
    category === 'victory' ? config.memes.victoryCategories : config.memes.loserCategories;

  let items: MemeItem[] = [];
  for (const provider of getProviderChain(source)) {
    if (!provider.isConfigured()) continue;
    try {
      const fetched = await provider.listMemes(category, rating, tags);
      if (fetched.length > 0) {
        items = fetched;
        break;
      }
    } catch {
      // fall through to next provider in chain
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

  items.slice(0, 6).forEach(preloadMeme);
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

  const bag = params.category === 'victory' ? victoryBag : loserBag;
  const itemsKey = items.map((m) => m.id).join('|');
  if (params.category === 'victory') {
    if (itemsKey !== lastVictoryKey) {
      bag.setItems(items);
      lastVictoryKey = itemsKey;
    }
  } else if (itemsKey !== lastLoserKey) {
    bag.setItems(items);
    lastLoserKey = itemsKey;
  }

  const picked = bag.next(params.seed);
  if (picked) preloadMeme(picked);
  return picked;
}

export function isApiConfigured(source: 'giphy' | 'tenor'): boolean {
  return source === 'giphy' ? giphyProvider.isConfigured() : tenorProvider.isConfigured();
}
