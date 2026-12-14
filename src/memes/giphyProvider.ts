import type { MemeCategory, MemeItem, MemeProvider, MemeRating } from './MemeProvider';

interface GiphyGif {
  id: string;
  title?: string;
  images?: {
    downsized_medium?: { url?: string };
    original?: { url?: string; mp4?: string };
  };
}

interface GiphyResponse {
  data?: GiphyGif[];
}

export class GiphyMemeProvider implements MemeProvider {
  readonly name = 'giphy';

  private getApiKey(): string {
    return (import.meta.env.VITE_GIPHY_API_KEY ?? '').trim();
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

    const query = encodeURIComponent(tags[0] || (category === 'victory' ? 'victory celebration' : 'sad cartoon'));
    const url = `https://api.giphy.com/v1/gifs/search?api_key=${encodeURIComponent(apiKey)}&q=${query}&limit=16&rating=${rating}&lang=en`;

    const res = await fetch(url);
    if (!res.ok) throw new Error(`GIPHY API error: ${res.status}`);
    const json = (await res.json()) as GiphyResponse;

    return (json.data ?? [])
      .map((gif): MemeItem | null => {
        const mediaUrl = gif.images?.downsized_medium?.url || gif.images?.original?.url;
        if (!mediaUrl) return null;
        return {
          id: `giphy-${gif.id}`,
          title: gif.title || 'Victory GIF',
          url: mediaUrl,
          mediaType: 'image',
          tags: [...tags],
          category,
          rating,
        };
      })
      .filter((x): x is MemeItem => x !== null);
  }
}
