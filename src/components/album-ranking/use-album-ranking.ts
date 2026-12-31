"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { HeldRelease } from "@/components/album-ranking/held-release";
import {
  RANKED_PAGE_QUERY_PREFIX,
  rankedPageQueryKey,
  useRankedPage,
} from "@/components/album-ranking/use-ranked-page";
import { useRankingDrag } from "@/components/album-ranking/use-ranking-drag";
import { useRankingWrites } from "@/components/album-ranking/use-ranking-writes";
import { useReleaseLookup } from "@/components/album-ranking/use-release-lookup";
import { useUnrankedPages } from "@/components/album-ranking/use-unranked-pages";
import {
  AlbumRankingError,
  fetchHeldRelease,
  fetchRankingIds,
  type RankedPageResponse,
} from "@/lib/album-ranking/client";
import type { RankedSlot } from "@/lib/album-ranking/ranking";
import { SessionDeadError } from "@/lib/auth/errors";
import type { Album } from "@/lib/random-album/album";
import {
  ALBUM_TYPES,
  type AlbumType,
  type AlbumTypeSelection,
  DEFAULT_ALBUM_TYPE_SELECTION,
} from "@/lib/random-album/album-types";
import type { DrawMode } from "@/lib/random-album/pick-random-album";

export type AlbumRankingView = "ranked" | "unranked";

export function useAlbumRanking(holdAlbumId: string | null = null) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [view, setView] = useState<AlbumRankingView>("ranked");
  const [holder, setHolder] = useState<HeldRelease | null>(null);
  const [holderSyncError, setHolderSyncError] = useState<unknown>(null);
  const holderRef = useRef<HeldRelease | null>(null);
  const holderSyncGenerationRef = useRef(0);
  const filledHoldAlbumIdRef = useRef<string | null>(null);

  const ranked = useRankedPage(view === "ranked");
  const unranked = useUnrankedPages(view === "unranked");
  const lookup = useReleaseLookup({
    onHold: (release) => {
      updateHolder(release);
    },
  });
  const holdQuery = useQuery({
    queryKey: ["album-ranking", "held-release", holdAlbumId],
    queryFn: () => {
      if (!holdAlbumId) {
        throw new AlbumRankingError("Choose a release to hold.");
      }
      return fetchHeldRelease(holdAlbumId);
    },
    enabled: holdAlbumId !== null,
    retry: false,
    staleTime: Number.POSITIVE_INFINITY,
  });

  function updateHolder(
    next:
      | HeldRelease
      | null
      | ((current: HeldRelease | null) => HeldRelease | null),
  ) {
    const resolved =
      typeof next === "function" ? next(holderRef.current) : next;
    holderRef.current = resolved;
    setHolder(resolved);
  }

  async function syncOffPageHolderRank(writeGeneration: number) {
    if (holderSyncGenerationRef.current !== writeGeneration) {
      return;
    }

    const held = holderRef.current;
    if (!held || held.rank === null) {
      return;
    }

    const currentPageData = queryClient.getQueryData<RankedPageResponse>(
      rankedPageQueryKey(ranked.page),
    );
    const onCurrentPage = currentPageData?.slots.find(
      (slot) => slot.albumId === held.albumId,
    );
    if (onCurrentPage) {
      updateHolder((current) =>
        current?.albumId === held.albumId && current.rank !== onCurrentPage.rank
          ? { ...current, rank: onCurrentPage.rank }
          : current,
      );
      return;
    }

    try {
      const { albumIds } = await fetchRankingIds();
      if (holderSyncGenerationRef.current !== writeGeneration) {
        return;
      }
      const index = albumIds.indexOf(held.albumId);
      const nextRank = index >= 0 ? index + 1 : null;
      updateHolder((current) =>
        current?.albumId === held.albumId && current.rank !== nextRank
          ? { ...current, rank: nextRank }
          : current,
      );
    } catch (error) {
      if (error instanceof SessionDeadError) {
        setHolderSyncError(error);
      }
    }
  }

  async function reloadRankingVisit(error: unknown, writeGeneration: number) {
    if (error instanceof SessionDeadError) {
      return;
    }

    unranked.forgetVisitRanking();
    queryClient.removeQueries({
      predicate: (query) =>
        query.queryKey[0] === RANKED_PAGE_QUERY_PREFIX[0] &&
        query.queryKey[1] === RANKED_PAGE_QUERY_PREFIX[1] &&
        query.queryKey[2] !== ranked.page,
    });
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: rankedPageQueryKey(ranked.page),
      }),
      unranked.resetPages(),
    ]);
    await syncOffPageHolderRank(writeGeneration);
  }

  const currentSlots = ranked.data?.slots ?? [];
  const resolvedHolder = resolveHolderRank(holder, currentSlots);

  const writes = useRankingWrites({
    page: ranked.page,
    holder: resolvedHolder,
    onWriteStart: () => {
      lookup.clearHits();
      holderSyncGenerationRef.current += 1;
      return holderSyncGenerationRef.current;
    },
    onUnrankOptimistic: (albumId, removedRank, previousSlots) => {
      const current = holderRef.current;
      if (!current || current.albumId === albumId) {
        return null;
      }
      const baseRank = currentHolderRank(current, previousSlots);
      if (baseRank === null || removedRank >= baseRank) {
        return null;
      }
      updateHolder({ ...current, rank: baseRank - 1 });
      return current.albumId;
    },
    onUnrankRollback: (albumId) => {
      updateHolder((current) =>
        current?.albumId === albumId && current.rank !== null
          ? { ...current, rank: current.rank + 1 }
          : current,
      );
    },
    onPlaced: (albumId) => {
      updateHolder((current) =>
        current?.albumId === albumId ? null : current,
      );
    },
    reloadVisit: reloadRankingVisit,
  });

  const drag = useRankingDrag({
    slots: currentSlots,
    holder: resolvedHolder,
    rankingWritePending: writes.pending,
    place: writes.place,
    holdSlot: (slot) => {
      updateHolder(heldFromSlot(slot));
    },
  });

  useEffect(() => {
    return () => {
      queryClient.removeQueries({ queryKey: ["album-ranking"] });
    };
  }, [queryClient]);

  useEffect(() => {
    if (!holdAlbumId || !holdQuery.data) {
      return;
    }

    if (filledHoldAlbumIdRef.current === holdAlbumId) {
      return;
    }

    filledHoldAlbumIdRef.current = holdAlbumId;
    holderRef.current = holdQuery.data;
    setHolder(holdQuery.data);
    router.replace("/app/album-ranking");
  }, [holdAlbumId, holdQuery.data, router]);

  const sessionDead =
    ranked.error instanceof SessionDeadError ||
    writes.unrankError instanceof SessionDeadError ||
    writes.placeError instanceof SessionDeadError ||
    unranked.error instanceof SessionDeadError ||
    holderSyncError instanceof SessionDeadError ||
    holdQuery.error instanceof SessionDeadError ||
    lookup.error instanceof SessionDeadError;

  useEffect(() => {
    if (sessionDead) {
      router.push("/");
    }
  }, [router, sessionDead]);

  const rankedPage = ranked.data
    ? {
        ...ranked.data,
        slots: drag.previewSlots ?? ranked.data.slots,
      }
    : null;

  return {
    view,
    rankedPage,
    unrankedPage: unranked.page,
    unrankedSelection: unranked.selection,
    holder: resolvedHolder,
    draggingId: drag.draggingId,
    placeHereGaps: visiblePlaceHereGaps(
      resolvedHolder,
      currentSlots,
      drag.draggingId,
    ),
    pickRandomHref:
      view === "ranked"
        ? randomAlbumHandoffHref("ranked")
        : randomAlbumHandoffHref("unranked", unranked.selection),
    pickRandomDisabled:
      view === "ranked"
        ? ranked.data?.total === 0
        : unranked.walkShowsNoMatchingUnranked,
    errorMessage: rankingErrorMessage(
      sessionDead
        ? null
        : (holdQuery.error ??
            (view === "ranked"
              ? (ranked.error ?? writes.unrankError ?? writes.placeError)
              : (unranked.error ?? writes.placeError))),
    ),
    isLoading: view === "ranked" ? ranked.isPending : unranked.isLoading,
    rankingWritePending: writes.pending,
    unrankingId: writes.unrankingId,
    unrankedPageNumber: unranked.pageNumber,
    canGoToPreviousUnranked: unranked.canGoToPrevious,
    canGoToNextUnranked: unranked.canGoToNext,
    handleUnrank: (albumId: string) => {
      updateHolder((current) =>
        current?.albumId === albumId ? null : current,
      );
      writes.unrank(albumId);
    },
    handleRank: (album: Album) => {
      updateHolder(heldFromAlbum(album));
    },
    handleHoldRanked: (slot: RankedSlot) => {
      updateHolder(heldFromSlot(slot));
    },
    handleClearHolder: () => {
      updateHolder(null);
    },
    handlePlaceHere: (gapIndex: number) => {
      if (!resolvedHolder || writes.pending) {
        return;
      }
      writes.place(
        resolvedHolder.albumId,
        positionForGap(gapIndex, currentSlots, resolvedHolder.rank),
      );
    },
    handleDragOverSlot: drag.overSlot,
    handleDropReorder: drag.dropReorder,
    handleDropOnHolder: drag.dropOnHolder,
    handleDragStart: drag.start,
    handleDragEnd: drag.end,
    handlePageChange: (nextPage: number) => {
      if (resolvedHolder !== holder) {
        updateHolder(resolvedHolder);
      }
      ranked.changePage(nextPage);
    },
    handleViewChange: (nextView: AlbumRankingView) => {
      if (nextView === "unranked") {
        unranked.retryIfError();
      }
      setView(nextView);
    },
    handleUnrankedTypeToggle: (type: AlbumType) => {
      unranked.toggleType(type);
    },
    handleUnrankedPrevious: unranked.goToPrevious,
    handleUnrankedNext: unranked.goToNext,
    lookup,
  };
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

function resolveHolderRank(
  holder: HeldRelease | null,
  slots: RankedSlot[],
): HeldRelease | null {
  if (!holder) {
    return null;
  }

  const rank = currentHolderRank(holder, slots);
  return rank !== holder.rank ? { ...holder, rank } : holder;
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

function randomAlbumHandoffHref(
  mode: Exclude<DrawMode, "all">,
  selection: AlbumTypeSelection = DEFAULT_ALBUM_TYPE_SELECTION,
): string {
  const params = new URLSearchParams();
  params.set("mode", mode);
  params.set("draw", "1");

  if (mode === "unranked") {
    for (const type of ALBUM_TYPES) {
      params.set(type, selection[type] ? "1" : "0");
    }
  }

  return `/app/random-album?${params.toString()}`;
}
