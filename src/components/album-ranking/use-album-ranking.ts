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
  type RankedPageResponse,
  unrankRelease,
} from "@/lib/album-ranking/client";
import {
  createLibraryPageCache,
  type LibraryPageCache,
  RANKED_PAGE_SIZE,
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
  year: number | null;
  type: Album["type"] | null;
  inLibrary: boolean;
};

export function useAlbumRanking() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [view, setView] = useState<AlbumRankingView>("ranked");
  const [page, setPage] = useState(1);
  const [holder, setHolder] = useState<HeldRelease | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const draggingIdRef = useRef<string | null>(null);
  const [dragPreviewSlots, setDragPreviewSlots] = useState<RankedSlot[] | null>(
    null,
  );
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
    onMutate: async (albumId) => {
      const queryKey = rankedPageQueryKey(page);
      await queryClient.cancelQueries({ queryKey: RANKED_PAGE_QUERY_PREFIX });
      const previous = queryClient.getQueryData<RankedPageResponse>(queryKey);
      if (previous) {
        queryClient.setQueryData(
          queryKey,
          rankedPageAfterUnrank(previous, albumId),
        );
      }
      return { previous, queryKey };
    },
    onError: (_error, _albumId, context) => {
      if (context?.previous) {
        queryClient.setQueryData(context.queryKey, context.previous);
      }
    },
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
    onMutate: async ({ albumId, position }) => {
      const queryKey = rankedPageQueryKey(page);
      await queryClient.cancelQueries({ queryKey: RANKED_PAGE_QUERY_PREFIX });
      const previous = queryClient.getQueryData<RankedPageResponse>(queryKey);
      if (previous) {
        const existing = previous.slots.find(
          (slot) => slot.albumId === albumId,
        );
        const incoming =
          existing ??
          (holder?.albumId === albumId ? slotFromHeld(holder) : null);
        const previousRank =
          existing?.rank ?? (holder?.albumId === albumId ? holder.rank : null);
        queryClient.setQueryData(
          queryKey,
          rankedPageAfterPlace(
            previous,
            albumId,
            position,
            incoming,
            previousRank,
          ),
        );
      }
      return { previous, queryKey };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(context.queryKey, context.previous);
      }
    },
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
    queryClient.removeQueries({
      predicate: (query) =>
        query.queryKey[0] === "album-ranking" &&
        query.queryKey[1] === "ranked-page" &&
        query.queryKey[2] !== page,
    });
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: rankedPageQueryKey(page) }),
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
  const currentUnrankedPage: UnrankedPage | null =
    unrankedPages.at(unrankedPageIndex) ?? null;
  const loadedNextUnrankedPage = unrankedPages[unrankedPageIndex + 1];
  const canGoToNextUnranked =
    (loadedNextUnrankedPage !== undefined &&
      loadedNextUnrankedPage.albums.length > 0) ||
    (unrankedPageIndex === unrankedPages.length - 1 &&
      unrankedPagesQuery.hasNextPage);

  const rankingWritePending =
    unrankMutation.isPending || placeMutation.isPending;
  const currentSlots = rankedPageQuery.data?.slots ?? [];
  const resolvedHolderRank = currentHolderRank(holder, currentSlots);
  const resolvedHolder =
    holder && resolvedHolderRank !== holder.rank
      ? { ...holder, rank: resolvedHolderRank }
      : holder;
  const rankedPage = rankedPageQuery.data
    ? {
        ...rankedPageQuery.data,
        slots: dragPreviewSlots ?? rankedPageQuery.data.slots,
      }
    : null;

  return {
    view,
    rankedPage,
    unrankedPage: currentUnrankedPage,
    unrankedSelection,
    holder: resolvedHolder,
    draggingId,
    placeHereGaps: visiblePlaceHereGaps(
      resolvedHolder,
      currentSlots,
      draggingId,
    ),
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
      if (!resolvedHolder || rankingWritePending) {
        return;
      }
      placeMutation.mutate({
        albumId: resolvedHolder.albumId,
        position: positionForGap(gapIndex, currentSlots, resolvedHolder.rank),
      });
    },
    handleDragOverSlot: (index: number) => {
      const albumId = draggingIdRef.current;
      if (!albumId) {
        return;
      }

      setDragPreviewSlots((current) => {
        const base = current ?? rankedPageQuery.data?.slots ?? [];
        return moveSlotToIndex(
          base,
          albumId,
          index,
          resolvedHolder,
          rankedPageQuery.data?.slots[0]?.rank ?? 1,
        );
      });
    },
    handleDropReorder: () => {
      const albumId = draggingIdRef.current;
      const preview = dragPreviewSlots;
      const pageSlots = rankedPageQuery.data?.slots ?? [];
      draggingIdRef.current = null;
      setDraggingId(null);
      if (!albumId || !preview || rankingWritePending) {
        setDragPreviewSlots(null);
        return;
      }

      const wasOnPage = pageSlots.some((slot) => slot.albumId === albumId);
      const currentRank =
        pageSlots.find((slot) => slot.albumId === albumId)?.rank ??
        (resolvedHolder?.albumId === albumId ? resolvedHolder.rank : null);
      const index = preview.findIndex((slot) => slot.albumId === albumId);
      const pageStart = pageSlots[0]?.rank ?? 1;
      const shiftedPageStart =
        !wasOnPage && currentRank !== null && currentRank < pageStart
          ? pageStart - 1
          : pageStart;
      const position =
        index >= 0
          ? shiftedPageStart + index
          : pageSlots.length === 0
            ? 1
            : null;
      if (position === null) {
        setDragPreviewSlots(null);
        return;
      }
      if (currentRank === position) {
        setDragPreviewSlots(null);
        return;
      }

      setDragPreviewSlots(null);
      placeMutation.mutate({ albumId, position });
    },
    handleDropOnHolder: () => {
      const slot = rankedPageQuery.data?.slots.find(
        (entry) => entry.albumId === draggingIdRef.current,
      );
      if (slot) {
        setHolder(heldFromSlot(slot));
      }
      draggingIdRef.current = null;
      setDraggingId(null);
      setDragPreviewSlots(null);
    },
    handleDragStart: (albumId: string) => {
      draggingIdRef.current = albumId;
      setDraggingId(albumId);
      setDragPreviewSlots(rankedPageQuery.data?.slots ?? []);
    },
    handleDragEnd: () => {
      draggingIdRef.current = null;
      setDraggingId(null);
      setDragPreviewSlots(null);
    },
    handlePageChange: (nextPage: number) => {
      if (resolvedHolder !== holder) {
        setHolder(resolvedHolder);
      }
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
      if (unrankedPageIndex > 0 && !unrankedPagesQuery.isFetching) {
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

function currentHolderRank(
  holder: HeldRelease | null,
  slots: RankedSlot[],
): number | null {
  if (!holder) {
    return null;
  }

  return (
    slots.find((slot) => slot.albumId === holder.albumId)?.rank ?? holder.rank
  );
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

  if (movingRank !== null && movingRank < targetRank) {
    return targetRank - 1;
  }

  return targetRank;
}

function visiblePlaceHereGaps(
  holder: HeldRelease | null,
  slots: RankedSlot[],
  draggingId: string | null,
): number[] {
  if (!holder || draggingId !== null) {
    return [];
  }

  const holderRank = currentHolderRank(holder, slots);
  const gaps: number[] = [];
  for (let gapIndex = 0; gapIndex <= slots.length; gapIndex += 1) {
    const position = positionForGap(gapIndex, slots, holderRank);
    if (holderRank !== null && position === holderRank) {
      continue;
    }
    gaps.push(gapIndex);
  }
  return gaps;
}

function moveSlotToIndex(
  slots: RankedSlot[],
  albumId: string,
  index: number,
  holder: HeldRelease | null,
  pageStart: number,
): RankedSlot[] {
  const moving =
    slots.find((slot) => slot.albumId === albumId) ??
    (holder?.albumId === albumId ? slotFromHeld(holder) : null);
  if (!moving) {
    return slots;
  }

  const without = slots.filter((slot) => slot.albumId !== albumId);
  const insertAt = Math.max(0, Math.min(index, without.length));
  const next = [
    ...without.slice(0, insertAt),
    moving,
    ...without.slice(insertAt),
  ].map((slot, slotIndex) => ({
    ...slot,
    rank: pageStart + slotIndex,
  }));

  if (
    next.length === slots.length &&
    next.every((slot, slotIndex) => slot.albumId === slots[slotIndex]?.albumId)
  ) {
    return slots;
  }

  return next;
}

function rankedPageAfterUnrank(
  page: RankedPageResponse,
  albumId: string,
): RankedPageResponse {
  const removed = page.slots.some((slot) => slot.albumId === albumId);
  const pageStart = page.slots[0]?.rank ?? 1;
  const slots = page.slots
    .filter((slot) => slot.albumId !== albumId)
    .map((slot, index) => ({
      ...slot,
      rank: pageStart + index,
    }));
  const total = Math.max(0, page.total - (removed ? 1 : 0));
  return {
    ...page,
    slots,
    total,
    pageCount: total === 0 ? 0 : Math.ceil(total / RANKED_PAGE_SIZE),
  };
}

function rankedPageAfterPlace(
  page: RankedPageResponse,
  albumId: string,
  position: number,
  incoming: RankedSlot | null,
  previousRank: number | null,
): RankedPageResponse {
  if (!incoming) {
    return page;
  }

  const wasOnPage = page.slots.some((slot) => slot.albumId === albumId);
  const without = page.slots.filter((slot) => slot.albumId !== albumId);
  const pageStart =
    page.slots[0]?.rank ?? (page.page - 1) * RANKED_PAGE_SIZE + 1;
  const insertAt = position - pageStart;
  const shiftedFromEarlierPage =
    !wasOnPage && previousRank !== null && previousRank < pageStart;
  let slots = without;
  if (insertAt >= 0 && insertAt <= without.length) {
    const base = shiftedFromEarlierPage ? without.slice(1) : without;
    const targetIndex = Math.min(insertAt, base.length);
    slots = [
      ...base.slice(0, targetIndex),
      incoming,
      ...base.slice(targetIndex),
    ].slice(0, RANKED_PAGE_SIZE);
  }

  const total =
    previousRank === null && !wasOnPage ? page.total + 1 : page.total;
  return {
    ...page,
    slots: slots.map((slot, index) => ({
      ...slot,
      rank: pageStart + index,
    })),
    total,
    pageCount: total === 0 ? 0 : Math.ceil(total / RANKED_PAGE_SIZE),
  };
}

function heldFromAlbum(album: Album): HeldRelease {
  return {
    albumId: album.id,
    title: album.title,
    artists: album.artists,
    coverUrl: album.coverUrl,
    listenUrl: album.listenUrl,
    rank: null,
    year: album.year,
    type: album.type,
    inLibrary: true,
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
      year: slot.year,
      type: slot.type,
      inLibrary: slot.inLibrary,
    };
  }

  return {
    albumId: slot.albumId,
    title: null,
    artists: [],
    listenUrl: slot.listenUrl,
    rank: slot.rank,
    year: null,
    type: null,
    inLibrary: slot.inLibrary,
  };
}

function slotFromHeld(holder: HeldRelease): RankedSlot {
  if (holder.title && holder.listenUrl && holder.type) {
    return {
      kind: "available",
      rank: holder.rank ?? 0,
      albumId: holder.albumId,
      title: holder.title,
      artists: holder.artists,
      year: holder.year,
      type: holder.type,
      coverUrl: holder.coverUrl,
      listenUrl: holder.listenUrl,
      inLibrary: holder.inLibrary,
    };
  }

  return {
    kind: "unavailable",
    rank: holder.rank ?? 0,
    albumId: holder.albumId,
    listenUrl: holder.listenUrl,
    inLibrary: holder.inLibrary,
  };
}
