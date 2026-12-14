import type { MemeCategory, MemeItem, MemeProvider, MemeRating } from './MemeProvider';

interface TenorMediaFormat {
  url?: string;
}

interface TenorResult {
  id: string;
  content_description?: string;
  media_formats?: {
    tinygif?: TenorMediaFormat;
    gif?: TenorMediaFormat;
    mp4?: TenorMediaFormat;
  };
}

interface TenorResponse {
  results?: TenorResult[];
}

export class TenorMemeProvider implements MemeProvider {
  readonly name = 'tenor';

  private getApiKey(): string {
    return (import.meta.env.VITE_TENOR_API_KEY ?? '').trim();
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
    const query = encodeURIComponent(tags[0] || (category === 'victory' ? 'victory celebration' : 'sad cartoon'));
    const url = `https://tenor.googleapis.com/v2/search?q=${query}&key=${encodeURIComponent(apiKey)}&limit=16&contentfilter=${contentFilter}&media_filter=gif,tinygif`;

    const res = await fetch(url);
    if (!res.ok) throw new Error(`Tenor API error: ${res.status}`);
    const json = (await res.json()) as TenorResponse;

    return (json.results ?? [])
      .map((item): MemeItem | null => {
        const gifUrl = item.media_formats?.gif?.url || item.media_formats?.tinygif?.url;
        if (!gifUrl) return null;
        return {
          id: `tenor-${item.id}`,
          title: item.content_description || 'Victory Reaction',
          url: gifUrl,
          mediaType: 'image',
          tags: [...tags],
          category,
          rating,
        };
      })
      .filter((x): x is MemeItem => x !== null);
  }
}
