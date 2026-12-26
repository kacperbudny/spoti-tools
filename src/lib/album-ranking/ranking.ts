import type { Album } from "@/lib/random-album/album";
import type { AlbumType } from "@/lib/random-album/album-types";

export const RANKED_PAGE_SIZE = 20;

export type RankingEntry = {
  albumId: string;
  position: number;
};

export type RankingStore = {
  load(userId: string): Promise<RankingEntry[]>;
  replace(userId: string, albumIds: string[]): Promise<void>;
};

export type SpotifyRankingSource = {
  getAlbums(ids: string[]): Promise<Array<Album | null>>;
  checkSavedAlbums(ids: string[]): Promise<boolean[]>;
};

export type RankedSlot =
  | {
      kind: "available";
      rank: number;
      albumId: string;
      title: string;
      artists: string[];
      year: number | null;
      type: AlbumType;
      coverUrl?: string;
      listenUrl: string;
      inLibrary: boolean;
    }
  | {
      kind: "unavailable";
      rank: number;
      albumId: string;
      listenUrl: string | null;
      inLibrary: boolean;
    };

export type RankedPage = {
  slots: RankedSlot[];
  page: number;
  pageCount: number;
  total: number;
};

export async function loadRanking(
  store: RankingStore,
  userId: string,
): Promise<RankingEntry[]> {
  const entries = await store.load(userId);
  return entries.toSorted((a, b) => a.position - b.position);
}

export async function unrank(
  store: RankingStore,
  userId: string,
  albumId: string,
): Promise<RankingEntry[]> {
  const remaining = (await loadRanking(store, userId))
    .filter((entry) => entry.albumId !== albumId)
    .map((entry) => entry.albumId);

  await store.replace(userId, remaining);
  return loadRanking(store, userId);
}

export async function rankedPage(
  store: RankingStore,
  source: SpotifyRankingSource,
  userId: string,
  page: number,
): Promise<RankedPage> {
  const ranking = await loadRanking(store, userId);
  const total = ranking.length;
  const pageCount = total === 0 ? 0 : Math.ceil(total / RANKED_PAGE_SIZE);
  const safePage = pageCount === 0 ? 1 : Math.min(Math.max(page, 1), pageCount);
  const start = (safePage - 1) * RANKED_PAGE_SIZE;
  const pageEntries = ranking.slice(start, start + RANKED_PAGE_SIZE);
  const ids = pageEntries.map((entry) => entry.albumId);

  if (ids.length === 0) {
    return { slots: [], page: safePage, pageCount, total };
  }

  const [albums, saved] = await Promise.all([
    source.getAlbums(ids),
    source.checkSavedAlbums(ids),
  ]);

  const slots = pageEntries.map((entry, index) => {
    const metadata = albums[index] ?? null;
    const inLibrary = saved[index] ?? false;
    const rank = entry.position;

    if (!metadata) {
      return {
        kind: "unavailable" as const,
        rank,
        albumId: entry.albumId,
        listenUrl: null,
        inLibrary,
      };
    }

    return {
      kind: "available" as const,
      rank,
      albumId: entry.albumId,
      title: metadata.title,
      artists: metadata.artists,
      year: metadata.year,
      type: metadata.type,
      coverUrl: metadata.coverUrl,
      listenUrl: metadata.listenUrl,
      inLibrary,
    };
  });

  return { slots, page: safePage, pageCount, total };
}
