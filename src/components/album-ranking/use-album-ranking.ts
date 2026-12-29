"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { HeldRelease } from "@/components/album-ranking/held-release";
import {
  RANKED_PAGE_QUERY_PREFIX,
  rankedPageQueryKey,
  useRankedPage,
} from "@/components/album-ranking/use-ranked-page";
import { useRankingDrag } from "@/components/album-ranking/use-ranking-drag";
import { useRankingWrites } from "@/components/album-ranking/use-ranking-writes";
import { useUnrankedPages } from "@/components/album-ranking/use-unranked-pages";
import { AlbumRankingError } from "@/lib/album-ranking/client";
import type { RankedSlot } from "@/lib/album-ranking/ranking";
import { SessionDeadError } from "@/lib/auth/errors";
import type { Album } from "@/lib/random-album/album";
import type { AlbumType } from "@/lib/random-album/album-types";

export type AlbumRankingView = "ranked" | "unranked";

export function useAlbumRanking() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [view, setView] = useState<AlbumRankingView>("ranked");
  const [holder, setHolder] = useState<HeldRelease | null>(null);

  const ranked = useRankedPage(view === "ranked");
  const unranked = useUnrankedPages(view === "unranked");

  async function reloadRankingVisit(error: unknown) {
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
  }

  const writes = useRankingWrites({
    page: ranked.page,
    holder,
    onPlaced: (albumId) => {
      setHolder((current) => (current?.albumId === albumId ? null : current));
    },
    reloadVisit: reloadRankingVisit,
  });

  const currentSlots = ranked.data?.slots ?? [];
  const resolvedHolder = resolveHolderRank(holder, currentSlots);
  const drag = useRankingDrag({
    slots: currentSlots,
    holder: resolvedHolder,
    rankingWritePending: writes.pending,
    place: writes.place,
    holdSlot: (slot) => {
      setHolder(heldFromSlot(slot));
    },
  });

  useEffect(() => {
    return () => {
      queryClient.removeQueries({ queryKey: ["album-ranking"] });
    };
  }, [queryClient]);

  const sessionDead =
    ranked.error instanceof SessionDeadError ||
    writes.unrankError instanceof SessionDeadError ||
    writes.placeError instanceof SessionDeadError ||
    unranked.error instanceof SessionDeadError;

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
    errorMessage: rankingErrorMessage(
      sessionDead
        ? null
        : view === "ranked"
          ? (ranked.error ?? writes.unrankError ?? writes.placeError)
          : (unranked.error ?? writes.placeError),
    ),
    isLoading: view === "ranked" ? ranked.isPending : unranked.isLoading,
    rankingWritePending: writes.pending,
    unrankingId: writes.unrankingId,
    unrankedPageNumber: unranked.pageNumber,
    canGoToPreviousUnranked: unranked.canGoToPrevious,
    canGoToNextUnranked: unranked.canGoToNext,
    handleUnrank: (albumId: string) => {
      setHolder((current) => (current?.albumId === albumId ? null : current));
      writes.unrank(albumId);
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
        setHolder(resolvedHolder);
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
