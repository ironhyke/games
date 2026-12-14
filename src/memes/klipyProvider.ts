import type { MemeCategory, MemeItem, MemeProvider, MemeRating } from './MemeProvider';

interface KlipyMediaFormat {
  url?: string;
}

interface KlipyResult {
  id: string | number;
  type?: string;
  title?: string;
  content_description?: string;
  media_formats?: {
    mediumgif?: KlipyMediaFormat;
    gif?: KlipyMediaFormat;
    tinygif?: KlipyMediaFormat;
  };
}

interface KlipyResponse {
  results?: KlipyResult[];
}

export class KlipyMemeProvider implements MemeProvider {
  readonly name = 'klipy';

  private getApiKey(): string {
    return (import.meta.env.VITE_KLIPY_API_KEY ?? '').trim();
  }

  isConfigured(): boolean {
    return this.getApiKey().length > 0;
  }

  async listMemes(
    category: MemeCategory,
    rating: MemeRating,
    tags: readonly string[],
  ): Promise<MemeItem[]> {
    const apiKey = this.getApiKey();
    if (!apiKey) return [];

    const contentFilter = rating === 'g' ? 'high' : 'medium';
    const defaultQuery =
      category === 'victory'
        ? 'victory celebration'
        : category === 'capture'
          ? 'bonk cartoon'
          : 'crying cartoon';

    // Query up to 2 tags in parallel so ShuffleBag has rich variety
    const queries = tags.length > 1 ? [tags[0], tags[1]] : [tags[0] || defaultQuery];

    const batches = await Promise.all(
      queries.map(async (rawTag) => {
        const q = encodeURIComponent(rawTag);
        const url = `https://api.klipy.com/v2/search?q=${q}&key=${encodeURIComponent(apiKey)}&limit=12&contentfilter=${contentFilter}&media_filter=gif,mediumgif,tinygif`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`KLIPY API error: ${res.status}`);
        const json = (await res.json()) as KlipyResponse;
        return json.results ?? [];
      }),
    );

    const seenIds = new Set<string>();
    const items: MemeItem[] = [];
    for (const row of batches.flat()) {
      if (row.type === 'ad') continue;
      const idStr = String(row.id);
      if (seenIds.has(idStr)) continue;
      const gifUrl =
        row.media_formats?.mediumgif?.url ||
        row.media_formats?.gif?.url ||
        row.media_formats?.tinygif?.url;
      if (!gifUrl) continue;
      seenIds.add(idStr);
      items.push({
        id: `klipy-${idStr}`,
        title: row.title || row.content_description || 'KLIPY Reaction',
        url: gifUrl,
        mediaType: 'image',
        tags: [...tags],
        category,
        rating,
      });
    }

    return items;
  }
}
