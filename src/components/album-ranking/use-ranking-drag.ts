"use client";

import { useRef, useState } from "react";
import {
  type HeldRelease,
  slotFromHeld,
} from "@/components/album-ranking/held-release";
import type { RankedSlot } from "@/lib/album-ranking/ranking";

export function useRankingDrag({
  slots,
  holder,
  rankingWritePending,
  place,
  holdSlot,
}: {
  slots: RankedSlot[];
  holder: HeldRelease | null;
  rankingWritePending: boolean;
  place: (albumId: string, position: number) => void;
  holdSlot: (slot: RankedSlot) => void;
}) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const draggingIdRef = useRef<string | null>(null);
  const [previewSlots, setPreviewSlots] = useState<RankedSlot[] | null>(null);

  function clearDrag() {
    draggingIdRef.current = null;
    setDraggingId(null);
    setPreviewSlots(null);
  }

  return {
    draggingId,
    previewSlots,
    start: (albumId: string) => {
      draggingIdRef.current = albumId;
      setDraggingId(albumId);
      setPreviewSlots(slots);
    },
    end: clearDrag,
    overSlot: (index: number) => {
      const albumId = draggingIdRef.current;
      if (!albumId) {
        return;
      }

      setPreviewSlots((current) => {
        const base = current ?? slots;
        return moveSlotToIndex(
          base,
          albumId,
          index,
          holder,
          slots[0]?.rank ?? 1,
        );
      });
    },
    dropReorder: () => {
      const albumId = draggingIdRef.current;
      const preview = previewSlots;
      draggingIdRef.current = null;
      setDraggingId(null);
      if (!albumId || !preview || rankingWritePending) {
        setPreviewSlots(null);
        return;
      }

      const position = positionAfterDrop({
        albumId,
        preview,
        pageSlots: slots,
        holder,
      });
      setPreviewSlots(null);
      if (position === null) {
        return;
      }

      place(albumId, position);
    },
    dropOnHolder: () => {
      const slot = slots.find(
        (entry) => entry.albumId === draggingIdRef.current,
      );
      if (slot) {
        holdSlot(slot);
      }
      clearDrag();
    },
  };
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

function positionAfterDrop({
  albumId,
  preview,
  pageSlots,
  holder,
}: {
  albumId: string;
  preview: RankedSlot[];
  pageSlots: RankedSlot[];
  holder: HeldRelease | null;
}): number | null {
  const wasOnPage = pageSlots.some((slot) => slot.albumId === albumId);
  const currentRank =
    pageSlots.find((slot) => slot.albumId === albumId)?.rank ??
    (holder?.albumId === albumId ? holder.rank : null);
  const index = preview.findIndex((slot) => slot.albumId === albumId);
  const pageStart = pageSlots[0]?.rank ?? 1;
  const shiftedPageStart =
    !wasOnPage && currentRank !== null && currentRank < pageStart
      ? pageStart - 1
      : pageStart;
  const position =
    index >= 0 ? shiftedPageStart + index : pageSlots.length === 0 ? 1 : null;

  if (position === null || currentRank === position) {
    return null;
  }

  return position;
}
