"use client";

import { GripVertical } from "lucide-react";
import { type DragEvent, useEffect, useState } from "react";
import type { HeldRelease } from "@/components/album-ranking/held-release";
import { Cover } from "@/components/album-ranking/release-cover";
import { Card } from "@/components/ui/card";
import type { RankedSlot } from "@/lib/album-ranking/ranking";

export function useRankingDragPointer(draggingId: string | null) {
  const [pointer, setPointer] = useState<{
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    if (!draggingId) {
      setPointer(null);
      return;
    }

    const onDragOver = (event: globalThis.DragEvent) => {
      if (event.clientX === 0 && event.clientY === 0) {
        return;
      }
      setPointer({ x: event.clientX, y: event.clientY });
    };

    window.addEventListener("dragover", onDragOver);
    return () => {
      window.removeEventListener("dragover", onDragOver);
    };
  }, [draggingId]);

  return {
    pointer,
    begin: (event: DragEvent<HTMLElement>) => {
      hideNativeDragImage(event.dataTransfer);
      setPointer({ x: event.clientX, y: event.clientY });
    },
    end: () => {
      setPointer(null);
    },
  };
}

export function DragGhost({
  slot,
  holder,
  pointer,
}: {
  slot: RankedSlot | null;
  holder: HeldRelease | null;
  pointer: { x: number; y: number };
}) {
  const title = slot
    ? slot.kind === "available"
      ? slot.title
      : "Spotify is not serving this release."
    : (holder?.title ?? "Spotify is not serving this release.");
  const artists = slot
    ? slot.kind === "available"
      ? slot.artists
      : []
    : (holder?.artists ?? []);
  const coverUrl = slot
    ? slot.kind === "available"
      ? slot.coverUrl
      : undefined
    : holder?.coverUrl;
  const listenUrl = slot ? slot.listenUrl : (holder?.listenUrl ?? null);
  const rank = slot ? slot.rank : (holder?.rank ?? null);

  return (
    <div
      aria-hidden
      className="pointer-events-none fixed z-50 w-[min(42rem,calc(100vw-2rem))]"
      style={{
        left: pointer.x,
        top: pointer.y,
        transform: "translate(-1.25rem, -50%)",
      }}
    >
      <Card className="flex-row items-center gap-3 px-3 py-2 shadow-lg ring-2 ring-cta/50">
        <GripVertical className="size-4 shrink-0 text-muted-foreground" />
        {rank !== null ? (
          <p className="w-10 shrink-0 text-center font-heading text-2xl font-medium tabular-nums tracking-tight">
            {rank}
          </p>
        ) : null}
        <Cover title={title} coverUrl={coverUrl} listenUrl={listenUrl} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="truncate font-medium">{title}</p>
          {artists.length > 0 ? (
            <p className="truncate text-sm text-muted-foreground">
              {artists.join(", ")}
            </p>
          ) : null}
        </div>
      </Card>
    </div>
  );
}

function hideNativeDragImage(dataTransfer: DataTransfer) {
  const image = document.createElement("div");
  image.style.width = "1px";
  image.style.height = "1px";
  image.style.opacity = "0";
  document.body.appendChild(image);
  dataTransfer.setDragImage(image, 0, 0);
  requestAnimationFrame(() => {
    image.remove();
  });
}
