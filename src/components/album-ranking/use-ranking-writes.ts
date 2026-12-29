"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  type HeldRelease,
  slotFromHeld,
} from "@/components/album-ranking/held-release";
import {
  RANKED_PAGE_QUERY_PREFIX,
  rankedPageQueryKey,
} from "@/components/album-ranking/use-ranked-page";
import {
  placeRelease,
  type RankedPageResponse,
  unrankRelease,
} from "@/lib/album-ranking/client";
import { RANKED_PAGE_SIZE, type RankedSlot } from "@/lib/album-ranking/ranking";

export function useRankingWrites({
  page,
  holder,
  onWriteStart,
  onUnrankOptimistic,
  onUnrankRollback,
  onPlaced,
  reloadVisit,
}: {
  page: number;
  holder: HeldRelease | null;
  onWriteStart: () => number;
  onUnrankOptimistic: (
    albumId: string,
    removedRank: number,
    previousSlots: RankedSlot[],
  ) => string | null;
  onUnrankRollback: (albumId: string) => void;
  onPlaced: (albumId: string) => void;
  reloadVisit: (error: unknown, writeGeneration: number) => Promise<void>;
}) {
  const queryClient = useQueryClient();

  const unrankMutation = useMutation({
    mutationFn: (albumId: string) => unrankRelease(albumId),
    scope: RANKING_WRITE_SCOPE,
    onMutate: async (albumId) => {
      const writeGeneration = onWriteStart();
      const queryKey = rankedPageQueryKey(page);
      await queryClient.cancelQueries({ queryKey: RANKED_PAGE_QUERY_PREFIX });
      const previous = queryClient.getQueryData<RankedPageResponse>(queryKey);
      let shiftedHolderAlbumId: string | null = null;
      if (previous) {
        const removedRank =
          previous.slots.find((slot) => slot.albumId === albumId)?.rank ?? null;
        queryClient.setQueryData(
          queryKey,
          rankedPageAfterUnrank(previous, albumId),
        );
        if (removedRank !== null) {
          shiftedHolderAlbumId = onUnrankOptimistic(
            albumId,
            removedRank,
            previous.slots,
          );
        }
      }
      return { previous, queryKey, shiftedHolderAlbumId, writeGeneration };
    },
    onError: (_error, _albumId, context) => {
      if (context?.previous) {
        queryClient.setQueryData(context.queryKey, context.previous);
      }
      if (context?.shiftedHolderAlbumId) {
        onUnrankRollback(context.shiftedHolderAlbumId);
      }
    },
    onSettled: async (_data, error, _albumId, context) => {
      await reloadVisit(error, context?.writeGeneration ?? 0);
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
      const writeGeneration = onWriteStart();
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
      return { previous, queryKey, writeGeneration };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(context.queryKey, context.previous);
      }
    },
    onSuccess: (_data, variables) => {
      onPlaced(variables.albumId);
    },
    onSettled: async (_data, error, _variables, context) => {
      await reloadVisit(error, context?.writeGeneration ?? 0);
    },
  });

  return {
    pending: unrankMutation.isPending || placeMutation.isPending,
    unrankingId: unrankMutation.isPending
      ? (unrankMutation.variables ?? null)
      : null,
    unrankError: unrankMutation.error,
    placeError: placeMutation.error,
    unrank: (albumId: string) => {
      unrankMutation.mutate(albumId);
    },
    place: (albumId: string, position: number) => {
      placeMutation.mutate({ albumId, position });
    },
  };
}

const RANKING_WRITE_SCOPE = { id: "album-ranking-write" } as const;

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
