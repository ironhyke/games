export type MemeCategory = 'victory' | 'loser';
export type MemeRating = 'g' | 'pg';
export type MemeSource = 'auto' | 'local' | 'giphy' | 'tenor';

export interface MemeItem {
  id: string;
  title: string;
  url: string;
  mediaType: 'image' | 'video';
  tags: string[];
  category: MemeCategory;
  rating: MemeRating;
}

export interface MemeProvider {
  readonly name: string;
  isConfigured(): boolean;
  listMemes(category: MemeCategory, rating: MemeRating, tags: readonly string[]): Promise<MemeItem[]>;
}
