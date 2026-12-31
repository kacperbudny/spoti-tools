"use client";

import { createContext, type DragEvent, type ReactNode, use } from "react";
import { useRankingDragPointer } from "@/components/album-ranking/ranking-drag";
import { useAlbumRanking } from "@/components/album-ranking/use-album-ranking";

export function AlbumRankingVisitProvider({
  holdAlbumId = null,
  children,
}: {
  holdAlbumId?: string | null;
  children: ReactNode;
}) {
  const ranking = useAlbumRanking(holdAlbumId);
  const dragPointer = useRankingDragPointer(ranking.draggingId);

  const visit: AlbumRankingVisit = {
    ...ranking,
    dragPointer: dragPointer.pointer,
    startDrag: (albumId, event) => {
      dragPointer.begin(event);
      ranking.handleDragStart(albumId);
    },
    endDrag: () => {
      dragPointer.end();
      ranking.handleDragEnd();
    },
  };

  return (
    <AlbumRankingVisitContext value={visit}>
      {children}
    </AlbumRankingVisitContext>
  );
}

export function useAlbumRankingChrome() {
  const visit = useAlbumRankingVisit();
  return {
    view: visit.view,
    isLoading: visit.isLoading,
    errorMessage: visit.errorMessage,
    rankingWritePending: visit.rankingWritePending,
    pickRandomHref: visit.pickRandomHref,
    pickRandomDisabled: visit.pickRandomDisabled,
    changeView: visit.handleViewChange,
  };
}

export function useRankedRanking() {
  const visit = useAlbumRankingVisit();
  return {
    rankedPage: visit.rankedPage,
    holder: visit.holder,
    draggingId: visit.draggingId,
    placeHereGaps: visit.placeHereGaps,
    isLoading: visit.isLoading,
    rankingWritePending: visit.rankingWritePending,
    unrankingId: visit.unrankingId,
    unrank: visit.handleUnrank,
    holdRanked: visit.handleHoldRanked,
    placeHere: visit.handlePlaceHere,
    dragOverSlot: visit.handleDragOverSlot,
    dropReorder: visit.handleDropReorder,
    startDrag: visit.startDrag,
    endDrag: visit.endDrag,
    changePage: visit.handlePageChange,
    showUnranked: () => {
      visit.handleViewChange("unranked");
    },
  };
}

export function useUnrankedRanking() {
  const visit = useAlbumRankingVisit();
  return {
    unrankedPage: visit.unrankedPage,
    unrankedSelection: visit.unrankedSelection,
    isLoading: visit.isLoading,
    pageNumber: visit.unrankedPageNumber,
    canGoToPrevious: visit.canGoToPreviousUnranked,
    canGoToNext: visit.canGoToNextUnranked,
    rank: visit.handleRank,
    toggleType: visit.handleUnrankedTypeToggle,
    goToPrevious: visit.handleUnrankedPrevious,
    goToNext: visit.handleUnrankedNext,
  };
}

export function useHeldRelease() {
  const visit = useAlbumRankingVisit();
  return {
    holder: visit.holder,
    draggingId: visit.draggingId,
    clear: visit.handleClearHolder,
    dropOnHolder: visit.handleDropOnHolder,
    startDrag: visit.startDrag,
    endDrag: visit.endDrag,
  };
}

export function useFindRelease() {
  return useAlbumRankingVisit().lookup;
}

export function useRankingDragGhost() {
  const visit = useAlbumRankingVisit();
  const slot =
    visit.rankedPage?.slots.find(
      (entry) => entry.albumId === visit.draggingId,
    ) ?? null;

  return {
    draggingId: visit.draggingId,
    slot,
    holder: visit.holder,
    pointer: visit.dragPointer,
  };
}

type AlbumRankingVisit = ReturnType<typeof useAlbumRanking> & {
  dragPointer: { x: number; y: number } | null;
  startDrag: (albumId: string, event: DragEvent<HTMLElement>) => void;
  endDrag: () => void;
};

const AlbumRankingVisitContext = createContext<AlbumRankingVisit | null>(null);

function useAlbumRankingVisit() {
  const visit = use(AlbumRankingVisitContext);
  if (!visit) {
    throw new Error("Album ranking visit is missing.");
  }
  return visit;
}
