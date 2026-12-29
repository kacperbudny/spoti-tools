"use client";

import { X } from "lucide-react";
import type { DragEvent } from "react";
import { useHeldRelease } from "@/components/album-ranking/album-ranking-visit-provider";
import { Cover, SpotifyLink } from "@/components/album-ranking/release-cover";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function ReleaseHolder() {
  const { holder, draggingId, clear, dropOnHolder, startDrag, endDrag } =
    useHeldRelease();
  const canDrop = draggingId !== null && draggingId !== holder?.albumId;

  return (
    <div
      className={cn(
        holder
          ? "sticky -top-8 z-10 -mx-8 -mt-8 bg-background px-8 pt-8 pb-3 after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-12 after:bg-linear-to-b after:from-background after:to-transparent"
          : null,
      )}
    >
      <Card
        draggable={holder !== null}
        className={cn(
          "flex-row items-center gap-3 px-3 py-2",
          holder ? "cursor-grab active:cursor-grabbing" : null,
          canDrop ? "ring-2 ring-cta/60" : null,
        )}
        onDragStart={(event: DragEvent<HTMLDivElement>) => {
          if (!holder) {
            return;
          }
          event.dataTransfer.setData("text/plain", holder.albumId);
          event.dataTransfer.effectAllowed = "move";
          startDrag(holder.albumId, event);
        }}
        onDragEnd={endDrag}
        onDragOver={(event) => {
          if (canDrop) {
            event.preventDefault();
          }
        }}
        onDrop={(event) => {
          event.preventDefault();
          dropOnHolder();
        }}
      >
        {holder ? (
          <>
            <Cover
              title={holder.title}
              coverUrl={holder.coverUrl}
              listenUrl={holder.listenUrl}
            />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <p className="text-xs text-muted-foreground">Holding</p>
              <h2 className="truncate font-medium">
                {holder.title && holder.listenUrl ? (
                  <SpotifyLink href={holder.listenUrl}>
                    {holder.title}
                  </SpotifyLink>
                ) : (
                  (holder.title ?? "Spotify is not serving this release.")
                )}
              </h2>
              {holder.artists.length > 0 ? (
                <p className="truncate text-sm text-muted-foreground">
                  {holder.artists.join(", ")}
                </p>
              ) : null}
              {holder.rank !== null ? (
                <p className="text-xs text-muted-foreground">
                  Ranked, place {holder.rank}
                </p>
              ) : null}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Clear holder"
              onClick={clear}
            >
              <X aria-hidden />
            </Button>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            Put the album you want to rank here, then drop it into the ranking.
          </p>
        )}
      </Card>
    </div>
  );
}
