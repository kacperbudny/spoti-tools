"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
  const [unrankedPages, setUnrankedPages] = useState<UnrankedPage[]>([]);
  const [unrankedPageIndex, setUnrankedPageIndex] = useState(0);
  const [unrankedError, setUnrankedError] = useState<unknown>(null);
  const [isUnrankedLoading, setIsUnrankedLoading] = useState(false);
  const [unrankedLoadGeneration, setUnrankedLoadGeneration] = useState(0);
  const libraryCacheRef = useRef<LibraryPageCache>(createLibraryPageCache());
  const rankingIdsRef = useRef<string[] | null>(null);
  const unrankedWalkIdRef = useRef(0);

  const rankedPageQuery = useQuery({
    queryKey: rankedPageQueryKey(page),
    queryFn: () => fetchRankedPage(page),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
    retry: false,
    enabled: view === "ranked",
  });

  const unrankMutation = useMutation({
    mutationFn: (albumId: string) => unrankRelease(albumId),
    scope: UNRANK_MUTATION_SCOPE,
    onSettled: async (_data, error) => {
      if (error instanceof SessionDeadError) {
        return;
      }

      unrankedWalkIdRef.current += 1;
      rankingIdsRef.current = null;
      setUnrankedPages([]);
      setUnrankedPageIndex(0);
      setUnrankedLoadGeneration((generation) => generation + 1);
      await queryClient.resetQueries({ queryKey: RANKED_PAGE_QUERY_PREFIX });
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
    unrankedError instanceof SessionDeadError;

  useEffect(() => {
    if (sessionDead) {
      router.push("/");
    }
  }, [router, sessionDead]);

  // Generation is a restart token: Unrank can invalidate an in-flight walk
  // while pages are still empty, so length alone would not re-run this effect.
  // biome-ignore lint/correctness/useExhaustiveDependencies: unrankedLoadGeneration restarts the walk
  useEffect(() => {
    if (view !== "unranked") {
      return;
    }

    if (unrankedPages.length > 0) {
      return;
    }

    if (unrankedError) {
      return;
    }

    void loadUnrankedDisplayPage({
      pageIndex: 0,
      previousCursor: null,
      types: unrankedSelection,
      resetPages: true,
      libraryCache: libraryCacheRef.current,
      rankingIdsRef,
      walkIdRef: unrankedWalkIdRef,
      setIsUnrankedLoading,
      setUnrankedError,
      setUnrankedPages,
      setUnrankedPageIndex,
    });
  }, [
    view,
    unrankedPages.length,
    unrankedSelection,
    unrankedError,
    unrankedLoadGeneration,
  ]);

  const currentUnrankedPage = unrankedPages[unrankedPageIndex] ?? null;
  const canLoadMoreUnranked =
    currentUnrankedPage !== null &&
    unrankedPageIndex === unrankedPages.length - 1 &&
    !currentUnrankedPage.libraryEnded &&
    currentUnrankedPage.nextCursor !== null;
  const canGoToNextUnranked =
    unrankedPageIndex < unrankedPages.length - 1 || canLoadMoreUnranked;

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
          : unrankedError,
    ),
    isLoading:
      view === "ranked"
        ? rankedPageQuery.isPending
        : isUnrankedLoading ||
          (unrankedPages.length === 0 && unrankedError === null),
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
      if (nextView === "unranked" && unrankedError) {
        setUnrankedError(null);
        setUnrankedPages([]);
        setUnrankedPageIndex(0);
      }
      setView(nextView);
    },
    handleUnrankedTypeToggle: (type: AlbumType) => {
      const next = toggleAlbumType(unrankedSelection, type);
      if (!hasSelectedAlbumType(next)) {
        return;
      }

      setUnrankedError(null);
      setUnrankedSelection(next);
      setUnrankedPages([]);
      setUnrankedPageIndex(0);
    },
    handleUnrankedPrevious: () => {
      if (unrankedPageIndex > 0) {
        setUnrankedPageIndex(unrankedPageIndex - 1);
      }
    },
    handleUnrankedNext: () => {
      if (unrankedPageIndex < unrankedPages.length - 1) {
        setUnrankedPageIndex(unrankedPageIndex + 1);
        return;
      }

      if (!canLoadMoreUnranked || isUnrankedLoading) {
        return;
      }

      void loadUnrankedDisplayPage({
        pageIndex: unrankedPageIndex + 1,
        previousCursor: currentUnrankedPage?.nextCursor ?? null,
        types: unrankedSelection,
        resetPages: false,
        libraryCache: libraryCacheRef.current,
        rankingIdsRef,
        walkIdRef: unrankedWalkIdRef,
        setIsUnrankedLoading,
        setUnrankedError,
        setUnrankedPages,
        setUnrankedPageIndex,
      });
    },
  };
}

function rankedPageQueryKey(page: number) {
  return [...RANKED_PAGE_QUERY_PREFIX, page] as const;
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
  pageIndex,
  previousCursor,
  types,
  resetPages,
  libraryCache,
  rankingIdsRef,
  walkIdRef,
  setIsUnrankedLoading,
  setUnrankedError,
  setUnrankedPages,
  setUnrankedPageIndex,
}: {
  pageIndex: number;
  previousCursor: UnrankedPage["nextCursor"];
  types: AlbumTypeSelection;
  resetPages: boolean;
  libraryCache: LibraryPageCache;
  rankingIdsRef: { current: string[] | null };
  walkIdRef: { current: number };
  setIsUnrankedLoading: (loading: boolean) => void;
  setUnrankedError: (error: unknown) => void;
  setUnrankedPages: (
    update: UnrankedPage[] | ((current: UnrankedPage[]) => UnrankedPage[]),
  ) => void;
  setUnrankedPageIndex: (pageIndex: number) => void;
}) {
  const walkId = walkIdRef.current + 1;
  walkIdRef.current = walkId;
  setIsUnrankedLoading(true);
  setUnrankedError(null);

  try {
    const rankingIds = await loadVisitRankingIds(
      rankingIdsRef,
      walkIdRef,
      walkId,
    );
    const nextPage = await unrankedPage(
      rankingIdsStore(rankingIds),
      visitLibrarySource(),
      "visit",
      {
        types,
        cursor: pageIndex === 0 ? null : previousCursor,
        cache: libraryCache,
      },
    );

    if (walkIdRef.current !== walkId) {
      return;
    }

    if (
      pageIndex > 0 &&
      nextPage.albums.length === 0 &&
      nextPage.libraryEnded
    ) {
      setUnrankedPages((current) =>
        current.map((page, index) =>
          index === pageIndex - 1
            ? {
                ...page,
                nextCursor: null,
                libraryEnded: true,
              }
            : page,
        ),
      );
      return;
    }

    setUnrankedPages((current) => {
      if (resetPages || pageIndex === 0) {
        return [nextPage];
      }

      return [...current.slice(0, pageIndex), nextPage];
    });
    setUnrankedPageIndex(pageIndex);
  } catch (error) {
    if (walkIdRef.current !== walkId) {
      return;
    }

    setUnrankedError(error);
  } finally {
    if (walkIdRef.current === walkId) {
      setIsUnrankedLoading(false);
    }
  }
}

async function loadVisitRankingIds(
  rankingIdsRef: {
    current: string[] | null;
  },
  walkIdRef: { current: number },
  walkId: number,
) {
  if (rankingIdsRef.current) {
    return rankingIdsRef.current;
  }

  const ranking = await fetchRankingIds();
  if (walkIdRef.current === walkId) {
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
