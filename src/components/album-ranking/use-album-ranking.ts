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
  placeRelease,
  unrankRelease,
} from "@/lib/album-ranking/client";
import {
  createLibraryPageCache,
  type LibraryPageCache,
  type RankedSlot,
  type RankingStore,
  type SpotifyLibrarySource,
  type UnrankedCursor,
  type UnrankedPage,
  unrankedPage,
} from "@/lib/album-ranking/ranking";
import { SessionDeadError } from "@/lib/auth/errors";
import type { Album } from "@/lib/random-album/album";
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
const RANKING_WRITE_SCOPE = { id: "album-ranking-write" } as const;

export type AlbumRankingView = "ranked" | "unranked";

export type HeldRelease = {
  albumId: string;
  title: string | null;
  artists: string[];
  coverUrl?: string;
  listenUrl: string | null;
  rank: number | null;
};

export function useAlbumRanking() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [view, setView] = useState<AlbumRankingView>("ranked");
  const [page, setPage] = useState(1);
  const [holder, setHolder] = useState<HeldRelease | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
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
    scope: RANKING_WRITE_SCOPE,
    onSettled: async (_data, error) => {
      await reloadRankingVisit(error);
    },
  });

  const placeMutation = useMutation({
    mutationFn: ({
      albumId,
      position,
    }: {
      albumId: string;
      position: number;
    }) => placeRelease(albumId, position),
    scope: RANKING_WRITE_SCOPE,
    onSuccess: (_data, variables) => {
      setHolder((current) =>
        current?.albumId === variables.albumId ? null : current,
      );
    },
    onSettled: async (_data, error) => {
      await reloadRankingVisit(error);
    },
  });

  async function reloadRankingVisit(error: unknown) {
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
  }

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
    placeMutation.error instanceof SessionDeadError ||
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

  const rankingWritePending =
    unrankMutation.isPending || placeMutation.isPending;

  return {
    view,
    rankedPage: rankedPageQuery.data ?? null,
    unrankedPage: currentUnrankedPage,
    unrankedSelection,
    holder,
    draggingId,
    errorMessage: rankingErrorMessage(
      sessionDead
        ? null
        : view === "ranked"
          ? (pageError ??
            rankedPageQuery.error ??
            unrankMutation.error ??
            placeMutation.error)
          : (unrankedPagesQuery.error ?? placeMutation.error),
    ),
    isLoading:
      view === "ranked"
        ? rankedPageQuery.isPending
        : unrankedPagesQuery.isPending || unrankedPagesQuery.isFetching,
    rankingWritePending,
    unrankingId: unrankMutation.isPending
      ? (unrankMutation.variables ?? null)
      : null,
    unrankedPageNumber: unrankedPageIndex + 1,
    canGoToPreviousUnranked: unrankedPageIndex > 0,
    canGoToNextUnranked,
    handleUnrank: (albumId: string) => {
      setHolder((current) => (current?.albumId === albumId ? null : current));
      unrankMutation.mutate(albumId);
    },
    handleRank: (album: Album) => {
      setHolder(heldFromAlbum(album));
    },
    handleHoldRanked: (slot: RankedSlot) => {
      setHolder(heldFromSlot(slot));
    },
    handleClearHolder: () => {
      setHolder(null);
    },
    handlePlaceHere: (gapIndex: number) => {
      if (!holder || rankingWritePending) {
        return;
      }
      placeMutation.mutate({
        albumId: holder.albumId,
        position: positionForGap(
          gapIndex,
          rankedPageQuery.data?.slots ?? [],
          holder.rank,
        ),
      });
    },
    handleDropOnGap: (gapIndex: number) => {
      const slots = rankedPageQuery.data?.slots ?? [];
      const movingRank = movingRankOnPage(draggingId, holder, slots);
      const position = positionForGap(gapIndex, slots, movingRank);
      if (draggingId) {
        if (!rankingWritePending) {
          placeMutation.mutate({ albumId: draggingId, position });
        }
        setDraggingId(null);
        return;
      }
      if (!holder || rankingWritePending) {
        return;
      }
      placeMutation.mutate({ albumId: holder.albumId, position });
    },
    handleDropOnRanked: (albumId: string, rank: number) => {
      if (draggingId && draggingId !== albumId && !rankingWritePending) {
        placeMutation.mutate({ albumId: draggingId, position: rank });
      }
      setDraggingId(null);
    },
    handleDropOnHolder: () => {
      const slot = rankedPageQuery.data?.slots.find(
        (entry) => entry.albumId === draggingId,
      );
      if (slot) {
        setHolder(heldFromSlot(slot));
      }
      setDraggingId(null);
    },
    handleDragStart: (albumId: string) => {
      setDraggingId(albumId);
    },
    handleDragEnd: () => {
      setDraggingId(null);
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

function movingRankOnPage(
  draggingId: string | null,
  holder: HeldRelease | null,
  slots: RankedSlot[],
): number | null {
  if (draggingId !== null) {
    return (
      slots.find((slot) => slot.albumId === draggingId)?.rank ??
      holder?.rank ??
      null
    );
  }

  return holder?.rank ?? null;
}

function positionForGap(
  gapIndex: number,
  slots: RankedSlot[],
  movingRank: number | null,
): number {
  const targetRank =
    gapIndex < slots.length
      ? (slots[gapIndex]?.rank ?? 1)
      : (slots[slots.length - 1]?.rank ?? 0) + 1;
  const movingOnThisPage =
    movingRank !== null && slots.some((slot) => slot.rank === movingRank);

  if (movingOnThisPage && movingRank < targetRank) {
    return targetRank - 1;
  }

  return targetRank;
}

function heldFromAlbum(album: Album): HeldRelease {
  return {
    albumId: album.id,
    title: album.title,
    artists: album.artists,
    coverUrl: album.coverUrl,
    listenUrl: album.listenUrl,
    rank: null,
  };
}

function heldFromSlot(slot: RankedSlot): HeldRelease {
  if (slot.kind === "available") {
    return {
      albumId: slot.albumId,
      title: slot.title,
      artists: slot.artists,
      coverUrl: slot.coverUrl,
      listenUrl: slot.listenUrl,
      rank: slot.rank,
    };
  }

  return {
    albumId: slot.albumId,
    title: null,
    artists: [],
    listenUrl: slot.listenUrl,
    rank: slot.rank,
  };
}
