import type { Album } from "@/lib/random-album/album";
import type {
  AlbumType,
  AlbumTypeSelection,
} from "@/lib/random-album/album-types";

export const RANKED_PAGE_SIZE = 20;
export const UNRANKED_PAGE_SIZE = 20;
const UNRANK_REPLACE_ATTEMPTS = 5;

export type RankingEntry = {
  albumId: string;
  position: number;
};

export class RankingConflictError extends Error {
  constructor() {
    super("Ranking changed.");
    this.name = "RankingConflictError";
  }
}

export type RankingStore = {
  load(userId: string): Promise<RankingEntry[]>;
  replace(
    userId: string,
    albumIds: string[],
    expectedAlbumIds: string[],
  ): Promise<void>;
};

export type SpotifyRankingSource = {
  getAlbums(ids: string[]): Promise<Array<Album | null>>;
  checkSavedAlbums(ids: string[]): Promise<boolean[]>;
};

export type LibraryAlbumsPage = {
  albums: Album[];
  nextOffset: number | null;
};

export type SpotifyLibrarySource = {
  getSavedAlbumsPage(offset: number): Promise<LibraryAlbumsPage>;
};

export type UnrankedCursor = {
  libraryOffset: number;
  albumIndex: number;
};

export type LibraryPageCache = {
  pages: Map<number, LibraryAlbumsPage>;
};

export type UnrankedPage = {
  albums: Album[];
  nextCursor: UnrankedCursor | null;
  libraryEnded: boolean;
  typesHidUnranked: boolean;
};

export type UnrankedPageRequest = {
  types: AlbumTypeSelection;
  cursor?: UnrankedCursor | null;
  cache?: LibraryPageCache;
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
  for (let attempt = 1; attempt <= UNRANK_REPLACE_ATTEMPTS; attempt++) {
    const current = await loadRanking(store, userId);
    const remaining = current
      .filter((entry) => entry.albumId !== albumId)
      .map((entry) => entry.albumId);

    try {
      await store.replace(
        userId,
        remaining,
        current.map((entry) => entry.albumId),
      );
      return loadRanking(store, userId);
    } catch (error) {
      if (
        !(error instanceof RankingConflictError) ||
        attempt === UNRANK_REPLACE_ATTEMPTS
      ) {
        throw error;
      }
    }
  }

  throw new RankingConflictError();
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

export function createLibraryPageCache(): LibraryPageCache {
  return { pages: new Map() };
}

export async function unrankedPage(
  store: RankingStore,
  source: SpotifyLibrarySource,
  userId: string,
  request: UnrankedPageRequest,
): Promise<UnrankedPage> {
  const ranking = await loadRanking(store, userId);
  const rankedIds = new Set(ranking.map((entry) => entry.albumId));
  const albums: Album[] = [];
  let typesHidUnranked = false;
  let libraryOffset = request.cursor?.libraryOffset ?? 0;
  let albumIndex = request.cursor?.albumIndex ?? 0;

  while (albums.length < UNRANKED_PAGE_SIZE) {
    const page = await loadLibraryPage(source, request.cache, libraryOffset);

    while (
      albumIndex < page.albums.length &&
      albums.length < UNRANKED_PAGE_SIZE
    ) {
      const album = page.albums[albumIndex];
      albumIndex += 1;
      if (!album || rankedIds.has(album.id)) {
        continue;
      }
      if (!request.types[album.type]) {
        typesHidUnranked = true;
        continue;
      }
      albums.push(album);
    }

    if (albums.length >= UNRANKED_PAGE_SIZE) {
      return filledUnrankedPage(
        albums,
        page,
        libraryOffset,
        albumIndex,
        typesHidUnranked,
      );
    }

    if (page.nextOffset === null) {
      return {
        albums,
        nextCursor: null,
        libraryEnded: true,
        typesHidUnranked,
      };
    }

    libraryOffset = page.nextOffset;
    albumIndex = 0;
  }

  return {
    albums,
    nextCursor: null,
    libraryEnded: true,
    typesHidUnranked,
  };
}

async function loadLibraryPage(
  source: SpotifyLibrarySource,
  cache: LibraryPageCache | undefined,
  offset: number,
): Promise<LibraryAlbumsPage> {
  const cached = cache?.pages.get(offset);
  if (cached) {
    return cached;
  }

  const page = await source.getSavedAlbumsPage(offset);
  cache?.pages.set(offset, page);
  return page;
}

function filledUnrankedPage(
  albums: Album[],
  page: LibraryAlbumsPage,
  libraryOffset: number,
  albumIndex: number,
  typesHidUnranked: boolean,
): UnrankedPage {
  if (albumIndex < page.albums.length) {
    return {
      albums,
      nextCursor: { libraryOffset, albumIndex },
      libraryEnded: false,
      typesHidUnranked,
    };
  }

  if (page.nextOffset === null) {
    return {
      albums,
      nextCursor: null,
      libraryEnded: true,
      typesHidUnranked,
    };
  }

  return {
    albums,
    nextCursor: { libraryOffset: page.nextOffset, albumIndex: 0 },
    libraryEnded: false,
    typesHidUnranked,
  };
}
