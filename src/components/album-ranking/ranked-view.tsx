"use client";

import { Ellipsis, GripVertical, ListMinus, Move } from "lucide-react";
import type { DragEvent } from "react";
import { useRankedRanking } from "@/components/album-ranking/album-ranking-visit-provider";
import { Cover, SpotifyLink } from "@/components/album-ranking/release-cover";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { RankedSlot } from "@/lib/album-ranking/ranking";
import { cn } from "@/lib/utils";

export function RankedView() {
  const {
    rankedPage,
    holder,
    draggingId,
    placeHereGaps,
    isLoading,
    rankingWritePending,
    unrankingId,
    unrank,
    holdRanked,
    placeHere,
    dragOverSlot,
    dropReorder,
    startDrag,
    endDrag,
    changePage,
    showUnranked,
  } = useRankedRanking();
  const slots = rankedPage?.slots ?? [];

  return (
    <>
      {!isLoading && rankedPage && rankedPage.total === 0 ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            Nothing in the ranking yet.
          </p>
          {holder && (placeHereGaps.includes(0) || draggingId !== null) ? (
            <PlaceGap
              disabled={rankingWritePending}
              onPlace={() => placeHere(0)}
              onDrop={dropReorder}
            />
          ) : holder ? null : (
            <Button
              type="button"
              variant="outline"
              className="w-fit"
              onClick={showUnranked}
            >
              See unranked albums
            </Button>
          )}
        </div>
      ) : null}

      {!isLoading && rankedPage && slots.length > 0 ? (
        <ol
          className="flex flex-col gap-2"
          onDragOver={(event) => {
            if (draggingId) {
              event.preventDefault();
            }
          }}
          onDrop={(event) => {
            event.preventDefault();
            dropReorder();
          }}
        >
          {placeHereGaps.includes(0) ? (
            <li>
              <PlaceGap
                disabled={rankingWritePending}
                onPlace={() => placeHere(0)}
              />
            </li>
          ) : null}
          {slots.map((slot, index) => (
            <li
              key={slot.albumId}
              className="flex flex-col gap-2"
              onDragOver={(event) => {
                event.preventDefault();
                dragOverSlot(index);
              }}
              onDrop={(event) => {
                event.preventDefault();
                event.stopPropagation();
                dropReorder();
              }}
            >
              <RankedRow
                slot={slot}
                dragging={draggingId === slot.albumId}
                unranking={unrankingId !== null || rankingWritePending}
                onUnrank={() => unrank(slot.albumId)}
                onHold={() => holdRanked(slot)}
                onDragStart={startDrag}
                onDragEnd={endDrag}
              />
              {placeHereGaps.includes(index + 1) ? (
                <PlaceGap
                  disabled={rankingWritePending}
                  onPlace={() => placeHere(index + 1)}
                />
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}

      {!isLoading && rankedPage && rankedPage.pageCount > 1 ? (
        <nav
          aria-label="Ranking pages"
          className="flex flex-wrap justify-center gap-2"
        >
          {Array.from({ length: rankedPage.pageCount }, (_, index) => {
            const pageNumber = index + 1;
            const isCurrent = pageNumber === rankedPage.page;
            return (
              <Button
                key={pageNumber}
                type="button"
                variant={isCurrent ? "default" : "outline"}
                size="sm"
                aria-current={isCurrent ? "page" : undefined}
                onClick={() => changePage(pageNumber)}
              >
                {pageNumber}
              </Button>
            );
          })}
        </nav>
      ) : null}
    </>
  );
}

function PlaceGap({
  disabled,
  onPlace,
  onDrop,
}: {
  disabled: boolean;
  onPlace: () => void;
  onDrop?: () => void;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      disabled={disabled}
      className="h-8 w-full rounded-2xl border border-dashed border-border/80 text-muted-foreground"
      onClick={onPlace}
      onDragOver={
        onDrop
          ? (event) => {
              event.preventDefault();
            }
          : undefined
      }
      onDrop={
        onDrop
          ? (event) => {
              event.preventDefault();
              onDrop();
            }
          : undefined
      }
    >
      Place here
    </Button>
  );
}

function RankedRow({
  slot,
  dragging,
  unranking,
  onUnrank,
  onHold,
  onDragStart,
  onDragEnd,
}: {
  slot: RankedSlot;
  dragging: boolean;
  unranking: boolean;
  onUnrank: () => void;
  onHold: () => void;
  onDragStart: (albumId: string, event: DragEvent<HTMLElement>) => void;
  onDragEnd: () => void;
}) {
  return (
    <Card
      className={cn(
        "flex-row items-center gap-3 px-3 py-2",
        dragging ? "opacity-60" : null,
      )}
    >
      <button
        type="button"
        draggable
        aria-label="Drag to reorder"
        className={cn(
          "cursor-grab active:cursor-grabbing",
          dragging ? "cursor-grabbing" : null,
        )}
        onDragStart={(event: DragEvent<HTMLButtonElement>) => {
          event.dataTransfer.setData("text/plain", slot.albumId);
          event.dataTransfer.effectAllowed = "move";
          onDragStart(slot.albumId, event);
        }}
        onDragEnd={onDragEnd}
      >
        <GripVertical
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground"
        />
      </button>
      <p className="w-10 shrink-0 text-center font-heading text-2xl font-medium tabular-nums tracking-tight">
        {slot.rank}
      </p>
      <Cover
        title={slot.kind === "available" ? slot.title : null}
        coverUrl={slot.kind === "available" ? slot.coverUrl : undefined}
        listenUrl={slot.listenUrl}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {slot.kind === "available" ? (
          <>
            <h2 className="truncate font-medium">
              <SpotifyLink href={slot.listenUrl}>{slot.title}</SpotifyLink>
            </h2>
            <p className="truncate text-sm text-muted-foreground">
              {slot.artists.join(", ")}
            </p>
          </>
        ) : (
          <h2 className="font-medium">
            {slot.listenUrl ? (
              <SpotifyLink href={slot.listenUrl}>
                Spotify is not serving this release.
              </SpotifyLink>
            ) : (
              "Spotify is not serving this release."
            )}
          </h2>
        )}
        {slot.inLibrary ? null : (
          <p className="text-xs text-muted-foreground">Not in library</p>
        )}
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Album actions"
              disabled={unranking}
            />
          }
        >
          <Ellipsis aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto min-w-36">
          <DropdownMenuItem onClick={onHold}>
            <Move aria-hidden />
            Move
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onUnrank}>
            <ListMinus aria-hidden />
            Unrank
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </Card>
  );
}
