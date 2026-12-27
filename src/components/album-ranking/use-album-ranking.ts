"use client";

import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  AlbumRankingError,
  fetchLibraryPage,
  fetchRankedPage,
  fetchRankingIds,
  unrankRelease,
} from "@/lib/album-ranking/client";
import {
  createLibraryPageCache,
  type LibraryPageCache,
  type RankingStore,
  type SpotifyLibrarySource,
  type UnrankedCursor,
  type UnrankedPage,
  unrankedPage,
} from "@/lib/album-ranking/ranking";
import { SessionDeadError } from "@/lib/auth/errors";
import {
  type AlbumType,
  type AlbumTypeSelection,
  DEFAULT_ALBUM_TYPE_SELECTION,
  hasSelectedAlbumType,
  toggleAlbumType,
} from "@/lib/random-album/album-types";

const RANKED_PAGE_QUERY_PREFIX = ["album-ranking", "ranked-page"] as const;
const UNRANKED_PAGES_QUERY_PREFIX = [
  "album-ranking",
  "unranked-pages",
] as const;
const UNRANK_MUTATION_SCOPE = { id: "album-ranking-unrank" } as const;

export type AlbumRankingView = "ranked" | "unranked";

export function useAlbumRanking() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [view, setView] = useState<AlbumRankingView>("ranked");
  const [page, setPage] = useState(1);
  const [pageError, setPageError] = useState<unknown>(null);
  const lastSuccessfulPageRef = useRef(1);

  const [unrankedSelection, setUnrankedSelection] =
    useState<AlbumTypeSelection>(DEFAULT_ALBUM_TYPE_SELECTION);
  const [unrankedPageIndex, setUnrankedPageIndex] = useState(0);
  const libraryCacheRef = useRef<LibraryPageCache>(createLibraryPageCache());
  const rankingIdsRef = useRef<string[] | null>(null);
  const rankingIdsGenerationRef = useRef(0);

  const rankedPageQuery = useQuery({
    queryKey: rankedPageQueryKey(page),
    queryFn: () => fetchRankedPage(page),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
    retry: false,
    enabled: view === "ranked",
  });

  const unrankedPagesQuery = useInfiniteQuery({
    queryKey: unrankedPagesQueryKey(unrankedSelection),
    queryFn: ({ pageParam }) =>
      loadUnrankedDisplayPage({
        cursor: pageParam,
        types: unrankedSelection,
        libraryCache: libraryCacheRef.current,
        rankingIdsRef,
        rankingIdsGenerationRef,
      }),
    initialPageParam: null as UnrankedCursor | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
    retry: false,
    enabled: view === "unranked",
  });

  const unrankMutation = useMutation({
    mutationFn: (albumId: string) => unrankRelease(albumId),
    scope: UNRANK_MUTATION_SCOPE,
    onSettled: async (_data, error) => {
      if (error instanceof SessionDeadError) {
        return;
      }

      rankingIdsGenerationRef.current += 1;
      rankingIdsRef.current = null;
      setUnrankedPageIndex(0);
      await Promise.all([
        queryClient.resetQueries({ queryKey: RANKED_PAGE_QUERY_PREFIX }),
        queryClient.resetQueries({ queryKey: UNRANKED_PAGES_QUERY_PREFIX }),
      ]);
    },
  });

  useEffect(() => {
    return () => {
      queryClient.removeQueries({ queryKey: ["album-ranking"] });
    };
  }, [queryClient]);

  useEffect(() => {
    const loadedPage = rankedPageQuery.data?.page;
    if (loadedPage !== undefined) {
      lastSuccessfulPageRef.current = loadedPage;
      if (loadedPage !== page) {
        setPage(loadedPage);
      }
    }
  }, [page, rankedPageQuery.data?.page]);

  useEffect(() => {
    if (!rankedPageQuery.isError) {
      return;
    }

    setPageError(rankedPageQuery.error);
    if (page !== lastSuccessfulPageRef.current) {
      setPage(lastSuccessfulPageRef.current);
    }
  }, [page, rankedPageQuery.error, rankedPageQuery.isError]);

  const sessionDead =
    pageError instanceof SessionDeadError ||
    rankedPageQuery.error instanceof SessionDeadError ||
    unrankMutation.error instanceof SessionDeadError ||
    unrankedPagesQuery.error instanceof SessionDeadError;

  useEffect(() => {
    if (sessionDead) {
      router.push("/");
    }
  }, [router, sessionDead]);

  const unrankedPages = unrankedPagesQuery.data?.pages ?? [];
  const currentUnrankedPage = unrankedPages[unrankedPageIndex] ?? null;
  const loadedNextUnrankedPage = unrankedPages[unrankedPageIndex + 1];
  const canGoToNextUnranked =
    (loadedNextUnrankedPage !== undefined &&
      loadedNextUnrankedPage.albums.length > 0) ||
    (unrankedPageIndex === unrankedPages.length - 1 &&
      unrankedPagesQuery.hasNextPage);

  return {
    view,
    rankedPage: rankedPageQuery.data ?? null,
    unrankedPage: currentUnrankedPage,
    unrankedSelection,
    errorMessage: rankingErrorMessage(
      sessionDead
        ? null
        : view === "ranked"
          ? (pageError ?? rankedPageQuery.error ?? unrankMutation.error)
          : unrankedPagesQuery.error,
    ),
    isLoading:
      view === "ranked"
        ? rankedPageQuery.isPending
        : unrankedPagesQuery.isPending || unrankedPagesQuery.isFetching,
    unrankingId: unrankMutation.isPending
      ? (unrankMutation.variables ?? null)
      : null,
    unrankedPageNumber: unrankedPageIndex + 1,
    canGoToPreviousUnranked: unrankedPageIndex > 0,
    canGoToNextUnranked,
    handleUnrank: (albumId: string) => {
      unrankMutation.mutate(albumId);
    },
    handlePageChange: (nextPage: number) => {
      setPageError(null);
      setPage(nextPage);
    },
    handleViewChange: (nextView: AlbumRankingView) => {
      if (nextView === "unranked" && unrankedPagesQuery.isError) {
        setUnrankedPageIndex(0);
        void unrankedPagesQuery.refetch();
      }
      setView(nextView);
    },
    handleUnrankedTypeToggle: (type: AlbumType) => {
      const next = toggleAlbumType(unrankedSelection, type);
      if (!hasSelectedAlbumType(next)) {
        return;
      }

      setUnrankedSelection(next);
      setUnrankedPageIndex(0);
    },
    handleUnrankedPrevious: () => {
      if (unrankedPageIndex > 0) {
        setUnrankedPageIndex(unrankedPageIndex - 1);
      }
    },
    handleUnrankedNext: () => {
      if (loadedNextUnrankedPage && loadedNextUnrankedPage.albums.length > 0) {
        setUnrankedPageIndex(unrankedPageIndex + 1);
        return;
      }

      if (
        unrankedPageIndex < unrankedPages.length - 1 ||
        !unrankedPagesQuery.hasNextPage ||
        unrankedPagesQuery.isFetching
      ) {
        return;
      }

      void unrankedPagesQuery.fetchNextPage().then((result) => {
        const nextPage = result.data?.pages[unrankedPageIndex + 1];
        if (nextPage && nextPage.albums.length > 0) {
          setUnrankedPageIndex(unrankedPageIndex + 1);
        }
      });
    },
  };
}

function rankedPageQueryKey(page: number) {
  return [...RANKED_PAGE_QUERY_PREFIX, page] as const;
}

function unrankedPagesQueryKey(selection: AlbumTypeSelection) {
  return [...UNRANKED_PAGES_QUERY_PREFIX, selection] as const;
}

function rankingErrorMessage(error: unknown): string | null {
  if (!error) {
    return null;
  }

  if (error instanceof AlbumRankingError) {
    return error.message;
  }

  return "Something went wrong. Try again.";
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
