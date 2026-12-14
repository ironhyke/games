import type { MemeCategory, MemeItem, MemeProvider, MemeRating } from './MemeProvider';

interface LocalManifestEntry {
  id: string;
  file: string;
  title?: string;
  tags?: string[];
  category?: MemeCategory;
  rating?: MemeRating;
}

interface LocalManifest {
  memes: LocalManifestEntry[];
}

const VIDEO_EXT = /\.(mp4|webm)$/i;

export class LocalLibraryMemeProvider implements MemeProvider {
  readonly name = 'local';
  private cache: MemeItem[] | null = null;

  isConfigured(): boolean {
    return true;
  }

  async listMemes(category: MemeCategory, rating: MemeRating): Promise<MemeItem[]> {
    if (!this.cache) {
      const res = await fetch('/memes/manifest.json');
      if (!res.ok) throw new Error('Failed to load local meme manifest');
      const data = (await res.json()) as LocalManifest;
      this.cache = (data.memes ?? []).map((entry) => ({
        id: entry.id,
        title: entry.title ?? entry.id,
        url: `/memes/${entry.file}`,
        mediaType: VIDEO_EXT.test(entry.file) ? 'video' : 'image',
        tags: entry.tags ?? [],
        category: entry.category ?? 'victory',
        rating: entry.rating ?? 'g',
      }));
    }

    const effectiveCategory = category === 'capture' ? 'loser' : category;
    return this.cache.filter((m) => {
      if (m.category !== effectiveCategory && m.category !== category) return false;
      if (rating === 'g' && m.rating !== 'g') return false;
      return true;
    });
  }
}
