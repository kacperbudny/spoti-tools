"use client";

import { Link2, LoaderCircle, Search, X } from "lucide-react";
import { type DragEvent, type FormEvent, useEffect, useRef } from "react";
import { useHeldRelease } from "@/components/album-ranking/album-ranking-visit-provider";
import { Cover, SpotifyLink } from "@/components/album-ranking/release-cover";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { HeldReleaseResponse } from "@/lib/album-ranking/client";
import { ALBUM_TYPE_LABELS } from "@/lib/random-album/album-types";
import { cn } from "@/lib/utils";

export function ReleaseHolder() {
  const {
    holder,
    draggingId,
    lookup,
    clear,
    dropOnHolder,
    startDrag,
    endDrag,
  } = useHeldRelease();
  const canDrop = draggingId !== null && draggingId !== holder?.albumId;
  const floatingOpen =
    holder === null &&
    !canDrop &&
    (lookup.popoverOpen || lookup.errorMessage !== null);
  const containerRef = useDismissFloating(floatingOpen, lookup.dismiss);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    lookup.submit();
  }

  const isPaste = lookup.action === "paste";

  return (
    <div
      ref={containerRef}
      className={cn(
        holder
          ? "sticky -top-8 z-10 -mx-8 -mt-8 bg-background px-8 pt-8 pb-3 after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-12 after:bg-linear-to-b after:from-background after:to-transparent"
          : "relative",
      )}
    >
      <Card
        draggable={holder !== null}
        className={cn(
          "flex-row items-center gap-3 px-3 py-2",
          holder ? "cursor-grab active:cursor-grabbing" : null,
          !holder && !canDrop
            ? "focus-within:ring-2 focus-within:ring-ring/40"
            : null,
          !holder && !canDrop && lookup.errorMessage
            ? "ring-1 ring-destructive/60 focus-within:ring-destructive/60"
            : null,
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
        ) : canDrop ? (
          <p className="flex h-9 items-center text-sm text-muted-foreground">
            Drop here to hold this release.
          </p>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="flex min-w-0 flex-1 items-center gap-2"
          >
            {isPaste ? (
              <Link2
                aria-hidden
                className="size-4 shrink-0 text-muted-foreground"
              />
            ) : (
              <Search
                aria-hidden
                className="size-4 shrink-0 text-muted-foreground"
              />
            )}
            <label htmlFor="album-lookup-input" className="sr-only">
              Search Spotify albums or paste an album link, URI, or ID
            </label>
            <Input
              id="album-lookup-input"
              value={lookup.input}
              onValueChange={lookup.setInput}
              onFocus={lookup.openPopover}
              placeholder="Search Spotify albums or paste a link, URI, or ID…"
              autoComplete="off"
              disabled={lookup.isPending}
              aria-invalid={lookup.errorMessage !== null || undefined}
              className="h-9 flex-1 border-transparent bg-transparent px-1 shadow-none focus-visible:border-transparent focus-visible:ring-0 aria-invalid:border-transparent aria-invalid:ring-0 dark:bg-transparent dark:aria-invalid:border-transparent dark:aria-invalid:ring-0"
            />
            {lookup.input !== "" && !lookup.isPending ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Clear input"
                onClick={() => lookup.setInput("")}
              >
                <X aria-hidden />
              </Button>
            ) : null}
            <Button
              type="submit"
              variant="outline"
              size="sm"
              className="h-8 shrink-0"
              disabled={lookup.isPending || lookup.input.trim() === ""}
            >
              {lookup.isPending ? (
                <>
                  <LoaderCircle aria-hidden className="animate-spin" />
                  {isPaste ? "Loading" : "Searching"}
                </>
              ) : isPaste ? (
                "Hold"
              ) : (
                "Search"
              )}
            </Button>
          </form>
        )}
      </Card>

      {holder === null && !canDrop && lookup.errorMessage ? (
        <div className="absolute inset-x-0 top-full z-20 mt-2 rounded-[min(var(--radius-4xl),24px)] bg-popover px-4 py-3 text-popover-foreground shadow-lg ring-1 ring-destructive/40">
          <p role="alert" className="text-sm text-destructive">
            {lookup.errorMessage}
          </p>
        </div>
      ) : null}

      {holder === null && !canDrop && lookup.popoverOpen ? (
        <div className="absolute inset-x-0 top-full z-20 mt-2 overflow-hidden rounded-[min(var(--radius-4xl),24px)] bg-popover text-popover-foreground shadow-lg ring-1 ring-foreground/10">
          <div className="max-h-[min(24rem,calc(100dvh-16rem))] overflow-y-auto overscroll-contain p-2">
            {lookup.hits.length === 0 ? (
              <output className="block px-3 py-3 text-sm text-muted-foreground">
                No albums match that search.
              </output>
            ) : (
              <ul aria-label="Matching albums" className="flex flex-col gap-1">
                {lookup.hits.map((hit) => (
                  <li key={hit.albumId}>
                    <SearchHitRow
                      hit={hit}
                      onHold={() => lookup.holdHit(hit)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function useDismissFloating(open: boolean, onDismiss: () => void) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    if (!open) {
      return;
    }

    function handlePointerDown(event: PointerEvent) {
      const target = event.target;
      if (
        target instanceof Node &&
        containerRef.current &&
        !containerRef.current.contains(target)
      ) {
        onDismissRef.current();
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onDismissRef.current();
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return containerRef;
}

function SearchHitRow({
  hit,
  onHold,
}: {
  hit: HeldReleaseResponse;
  onHold: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onHold}
      className="flex w-full cursor-pointer items-center gap-3 rounded-2xl px-2.5 py-2 text-left transition-colors outline-none hover:bg-foreground/10 focus-visible:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring/40"
    >
      {hit.coverUrl ? (
        // biome-ignore lint/performance/noImgElement: Spotify cover URLs are external and dynamic.
        <img
          src={hit.coverUrl}
          alt={`${hit.title} cover art`}
          className="size-12 shrink-0 rounded-md object-contain"
        />
      ) : (
        <span aria-hidden className="size-12 shrink-0 rounded-md bg-muted" />
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate font-medium">{hit.title}</span>
        {hit.artists.length > 0 ? (
          <span className="truncate text-sm text-muted-foreground">
            {hit.artists.join(", ")}
          </span>
        ) : null}
        <span className="truncate text-xs text-muted-foreground">
          {[hit.year, ALBUM_TYPE_LABELS[hit.type]].filter(Boolean).join(" · ")}
        </span>
        {hit.rank !== null ? (
          <span className="text-xs text-muted-foreground">
            Ranked, place {hit.rank}
          </span>
        ) : null}
      </span>
    </button>
  );
}
