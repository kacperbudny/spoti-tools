"use client";

import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { fetchLibraryPage, fetchRankingIds } from "@/lib/album-ranking/client";
import {
  createLibraryPageCache,
  type LibraryPageCache,
  type RankingStore,
  type SpotifyLibrarySource,
  type UnrankedCursor,
  type UnrankedPage,
  unrankedPage,
} from "@/lib/album-ranking/ranking";
import {
  type AlbumType,
  type AlbumTypeSelection,
  DEFAULT_ALBUM_TYPE_SELECTION,
  hasSelectedAlbumType,
  toggleAlbumType,
} from "@/lib/random-album/album-types";

export function useUnrankedPages(enabled: boolean) {
  const queryClient = useQueryClient();
  const [selection, setSelection] = useState<AlbumTypeSelection>(
    DEFAULT_ALBUM_TYPE_SELECTION,
  );
  const [pageIndex, setPageIndex] = useState(0);
  const libraryCacheRef = useRef<LibraryPageCache>(createLibraryPageCache());
  const rankingIdsRef = useRef<string[] | null>(null);
  const rankingIdsGenerationRef = useRef(0);

  const query = useInfiniteQuery({
    queryKey: unrankedPagesQueryKey(selection),
    queryFn: ({ pageParam }) =>
      loadUnrankedDisplayPage({
        cursor: pageParam,
        types: selection,
        libraryCache: libraryCacheRef.current,
        rankingIdsRef,
        rankingIdsGenerationRef,
      }),
    initialPageParam: null as UnrankedCursor | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
    retry: false,
    enabled,
  });

  const pages = query.data?.pages ?? [];
  const currentPage: UnrankedPage | null = pages.at(pageIndex) ?? null;
  const loadedNextPage = pages[pageIndex + 1];
  const canGoToNext =
    (loadedNextPage !== undefined && loadedNextPage.albums.length > 0) ||
    (pageIndex === pages.length - 1 && query.hasNextPage);
  const lastPage = pages.at(-1);
  const walkShowsNoMatchingUnranked =
    lastPage?.libraryEnded === true &&
    pages.every((page) => page.albums.length === 0);

  return {
    page: currentPage,
    pageNumber: pageIndex + 1,
    selection,
    isLoading: query.isPending || query.isFetching,
    error: query.error,
    canGoToPrevious: pageIndex > 0,
    canGoToNext,
    walkShowsNoMatchingUnranked,
    toggleType: (type: AlbumType) => {
      const next = toggleAlbumType(selection, type);
      if (!hasSelectedAlbumType(next)) {
        return;
      }

      setSelection(next);
      setPageIndex(0);
    },
    goToPrevious: () => {
      if (pageIndex > 0 && !query.isFetching) {
        setPageIndex(pageIndex - 1);
      }
    },
    goToNext: () => {
      if (loadedNextPage && loadedNextPage.albums.length > 0) {
        setPageIndex(pageIndex + 1);
        return;
      }

      if (
        pageIndex < pages.length - 1 ||
        !query.hasNextPage ||
        query.isFetching
      ) {
        return;
      }

      void query.fetchNextPage().then((result) => {
        const nextPage = result.data?.pages[pageIndex + 1];
        if (nextPage && nextPage.albums.length > 0) {
          setPageIndex(pageIndex + 1);
        }
      });
    },
    retryIfError: () => {
      if (query.isError) {
        setPageIndex(0);
        void query.refetch();
      }
    },
    forgetVisitRanking: () => {
      rankingIdsGenerationRef.current += 1;
      rankingIdsRef.current = null;
      setPageIndex(0);
    },
    resetPages: () =>
      queryClient.resetQueries({ queryKey: UNRANKED_PAGES_QUERY_PREFIX }),
  };
}

async function loadUnrankedDisplayPage({
  cursor,
  types,
  libraryCache,
  rankingIdsRef,
  rankingIdsGenerationRef,
}: {
  cursor: UnrankedCursor | null;
  types: AlbumTypeSelection;
  libraryCache: LibraryPageCache;
  rankingIdsRef: { current: string[] | null };
  rankingIdsGenerationRef: { current: number };
}): Promise<UnrankedPage> {
  const rankingIds = await loadVisitRankingIds(
    rankingIdsRef,
    rankingIdsGenerationRef,
  );
  return unrankedPage(
    rankingIdsStore(rankingIds),
    visitLibrarySource(),
    "visit",
    {
      types,
      cursor,
      cache: libraryCache,
    },
  );
}

async function loadVisitRankingIds(
  rankingIdsRef: {
    current: string[] | null;
  },
  rankingIdsGenerationRef: { current: number },
) {
  if (rankingIdsRef.current) {
    return rankingIdsRef.current;
  }

  const generation = rankingIdsGenerationRef.current;
  const ranking = await fetchRankingIds();
  if (rankingIdsGenerationRef.current === generation) {
    rankingIdsRef.current = ranking.albumIds;
  }
  return ranking.albumIds;
}

function rankingIdsStore(albumIds: string[]): RankingStore {
  return {
    async load() {
      return albumIds.map((albumId, index) => ({
        albumId,
        position: index + 1,
      }));
    },
    async replace() {
      throw new Error("Ranking writes stay on the server.");
    },
  };
}

function visitLibrarySource(): SpotifyLibrarySource {
  return {
    getSavedAlbumsPage(offset) {
      return fetchLibraryPage(offset);
    },
  };
}

const UNRANKED_PAGES_QUERY_PREFIX = [
  "album-ranking",
  "unranked-pages",
] as const;

function unrankedPagesQueryKey(selection: AlbumTypeSelection) {
  return [...UNRANKED_PAGES_QUERY_PREFIX, selection] as const;
}
