"use client";

import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Ellipsis,
  GripVertical,
  ListMinus,
  ListOrdered,
  ListPlus,
  LoaderCircle,
  Move,
  X,
} from "lucide-react";
import { type DragEvent, useEffect, useState } from "react";
import {
  type HeldRelease,
  useAlbumRanking,
} from "@/components/album-ranking/use-album-ranking";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import type { RankedSlot } from "@/lib/album-ranking/ranking";
import type { Album } from "@/lib/random-album/album";
import {
  ALBUM_TYPE_LABELS,
  ALBUM_TYPES,
  type AlbumTypeSelection,
} from "@/lib/random-album/album-types";
import { cn } from "@/lib/utils";

export function AlbumRankingStage() {
  const {
    view,
    rankedPage,
    unrankedPage,
    unrankedSelection,
    holder,
    draggingId,
    placeHereGaps,
    errorMessage,
    isLoading,
    rankingWritePending,
    unrankingId,
    unrankedPageNumber,
    canGoToPreviousUnranked,
    canGoToNextUnranked,
    handleUnrank,
    handleRank,
    handleHoldRanked,
    handleClearHolder,
    handlePlaceHere,
    handleDragOverSlot,
    handleDropReorder,
    handleDropOnHolder,
    handleDragStart,
    handleDragEnd,
    handlePageChange,
    handleViewChange,
    handleUnrankedTypeToggle,
    handleUnrankedPrevious,
    handleUnrankedNext,
  } = useAlbumRanking();
  const [typesOpen, setTypesOpen] = useState(false);
  const [dragPointer, setDragPointer] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const draggedSlot =
    rankedPage?.slots.find((slot) => slot.albumId === draggingId) ?? null;

  useEffect(() => {
    if (!draggingId) {
      setDragPointer(null);
      return;
    }

    const onDragOver = (event: globalThis.DragEvent) => {
      if (event.clientX === 0 && event.clientY === 0) {
        return;
      }
      setDragPointer({ x: event.clientX, y: event.clientY });
    };

    window.addEventListener("dragover", onDragOver);
    return () => {
      window.removeEventListener("dragover", onDragOver);
    };
  }, [draggingId]);

  function startDrag(albumId: string, event: DragEvent<HTMLElement>) {
    hideNativeDragImage(event.dataTransfer);
    setDragPointer({ x: event.clientX, y: event.clientY });
    handleDragStart(albumId);
  }

  function endDrag() {
    setDragPointer(null);
    handleDragEnd();
  }

  return (
    <section className="flex w-full max-w-2xl flex-1 flex-col gap-8 pb-[env(safe-area-inset-bottom)]">
      <header className="flex flex-col gap-5">
        <h1 className="flex items-center gap-3 font-heading text-3xl font-medium tracking-tight">
          <span
            aria-hidden
            className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-cta text-cta-foreground"
          >
            <ListOrdered className="size-5" />
          </span>
          Album ranking
        </h1>
        <fieldset className="flex min-h-7 flex-wrap items-center gap-2">
          <legend className="sr-only">ranking view</legend>
          <Button
            type="button"
            variant={view === "ranked" ? "default" : "outline"}
            size="sm"
            aria-pressed={view === "ranked"}
            onClick={() => handleViewChange("ranked")}
          >
            Ranked
          </Button>
          <Button
            type="button"
            variant={view === "unranked" ? "default" : "outline"}
            size="sm"
            aria-pressed={view === "unranked"}
            onClick={() => handleViewChange("unranked")}
          >
            Unranked
          </Button>
          {rankingWritePending ? (
            <output className="ml-auto flex items-center gap-2 text-sm text-muted-foreground">
              <LoaderCircle
                aria-hidden
                className="size-4 animate-spin text-cta"
              />
              Saving ranking…
            </output>
          ) : null}
        </fieldset>
        {view === "unranked" ? (
          <UnrankedTypeFilters
            open={typesOpen}
            selection={unrankedSelection}
            disabled={isLoading}
            onToggleOpen={() => setTypesOpen((open) => !open)}
            onToggleType={handleUnrankedTypeToggle}
          />
        ) : null}
      </header>

      <div
        className={cn(
          holder
            ? "sticky -top-8 z-10 -mx-8 -mt-8 bg-background px-8 pt-8 pb-3 after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-12 after:bg-linear-to-b after:from-background after:to-transparent"
            : null,
        )}
      >
        <ReleaseHolder
          holder={holder}
          draggingId={draggingId}
          onClear={handleClearHolder}
          onDropOnHolder={handleDropOnHolder}
          onDragStart={startDrag}
          onDragEnd={endDrag}
        />
      </div>

      {isLoading ? (
        <div className="flex flex-col gap-3" aria-busy="true">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : null}

      {errorMessage ? (
        <p role="alert" className="text-sm text-destructive">
          {errorMessage}
        </p>
      ) : null}

      {view === "ranked" ? (
        <RankedView
          rankedPage={rankedPage}
          holder={holder}
          draggingId={draggingId}
          placeHereGaps={placeHereGaps}
          isLoading={isLoading}
          rankingWritePending={rankingWritePending}
          unrankingId={unrankingId}
          onUnrank={handleUnrank}
          onHoldRanked={handleHoldRanked}
          onPlaceHere={handlePlaceHere}
          onDragOverSlot={handleDragOverSlot}
          onDropReorder={handleDropReorder}
          onDragStart={startDrag}
          onDragEnd={endDrag}
          onPageChange={handlePageChange}
          onShowUnranked={() => handleViewChange("unranked")}
        />
      ) : (
        <UnrankedView
          unrankedPage={unrankedPage}
          pageNumber={unrankedPageNumber}
          isLoading={isLoading}
          canGoToPrevious={canGoToPreviousUnranked}
          canGoToNext={canGoToNextUnranked}
          onRank={handleRank}
          onPrevious={handleUnrankedPrevious}
          onNext={handleUnrankedNext}
        />
      )}

      {draggingId && dragPointer ? (
        <DragGhost slot={draggedSlot} holder={holder} pointer={dragPointer} />
      ) : null}
    </section>
  );
}

function ReleaseHolder({
  holder,
  draggingId,
  onClear,
  onDropOnHolder,
  onDragStart,
  onDragEnd,
}: {
  holder: HeldRelease | null;
  draggingId: string | null;
  onClear: () => void;
  onDropOnHolder: () => void;
  onDragStart: (albumId: string, event: DragEvent<HTMLElement>) => void;
  onDragEnd: () => void;
}) {
  const canDrop = draggingId !== null && draggingId !== holder?.albumId;

  return (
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
        onDragStart(holder.albumId, event);
      }}
      onDragEnd={onDragEnd}
      onDragOver={(event) => {
        if (canDrop) {
          event.preventDefault();
        }
      }}
      onDrop={(event) => {
        event.preventDefault();
        onDropOnHolder();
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
            onClick={onClear}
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
  );
}

function RankedView({
  rankedPage,
  holder,
  draggingId,
  placeHereGaps,
  isLoading,
  rankingWritePending,
  unrankingId,
  onUnrank,
  onHoldRanked,
  onPlaceHere,
  onDragOverSlot,
  onDropReorder,
  onDragStart,
  onDragEnd,
  onPageChange,
  onShowUnranked,
}: {
  rankedPage: ReturnType<typeof useAlbumRanking>["rankedPage"];
  holder: HeldRelease | null;
  draggingId: string | null;
  placeHereGaps: number[];
  isLoading: boolean;
  rankingWritePending: boolean;
  unrankingId: string | null;
  onUnrank: (albumId: string) => void;
  onHoldRanked: (slot: RankedSlot) => void;
  onPlaceHere: (gapIndex: number) => void;
  onDragOverSlot: (index: number) => void;
  onDropReorder: () => void;
  onDragStart: (albumId: string, event: DragEvent<HTMLElement>) => void;
  onDragEnd: () => void;
  onPageChange: (page: number) => void;
  onShowUnranked: () => void;
}) {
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
              onPlace={() => onPlaceHere(0)}
              onDrop={onDropReorder}
            />
          ) : holder ? null : (
            <Button
              type="button"
              variant="outline"
              className="w-fit"
              onClick={onShowUnranked}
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
            onDropReorder();
          }}
        >
          {placeHereGaps.includes(0) ? (
            <li>
              <PlaceGap
                disabled={rankingWritePending}
                onPlace={() => onPlaceHere(0)}
              />
            </li>
          ) : null}
          {slots.map((slot, index) => (
            <li
              key={slot.albumId}
              className="flex flex-col gap-2"
              onDragOver={(event) => {
                event.preventDefault();
                onDragOverSlot(index);
              }}
              onDrop={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onDropReorder();
              }}
            >
              <RankedRow
                slot={slot}
                dragging={draggingId === slot.albumId}
                unranking={unrankingId !== null || rankingWritePending}
                onUnrank={() => onUnrank(slot.albumId)}
                onHold={() => onHoldRanked(slot)}
                onDragStart={onDragStart}
                onDragEnd={onDragEnd}
              />
              {placeHereGaps.includes(index + 1) ? (
                <PlaceGap
                  disabled={rankingWritePending}
                  onPlace={() => onPlaceHere(index + 1)}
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
                onClick={() => onPageChange(pageNumber)}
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

function UnrankedView({
  unrankedPage,
  pageNumber,
  isLoading,
  canGoToPrevious,
  canGoToNext,
  onRank,
  onPrevious,
  onNext,
}: {
  unrankedPage: ReturnType<typeof useAlbumRanking>["unrankedPage"];
  pageNumber: number;
  isLoading: boolean;
  canGoToPrevious: boolean;
  canGoToNext: boolean;
  onRank: (album: Album) => void;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const walkFinishedEmpty =
    !isLoading &&
    unrankedPage !== null &&
    unrankedPage.albums.length === 0 &&
    unrankedPage.libraryEnded;

  return (
    <>
      {walkFinishedEmpty ? (
        <p className="text-sm text-muted-foreground">
          {emptyUnrankedCopy(unrankedPage.typesHidUnranked)}
        </p>
      ) : null}

      {!isLoading && unrankedPage && unrankedPage.albums.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {unrankedPage.albums.map((album) => (
            <li key={album.id}>
              <UnrankedRow album={album} onRank={() => onRank(album)} />
            </li>
          ))}
        </ul>
      ) : null}

      {!isLoading && unrankedPage && (canGoToPrevious || canGoToNext) ? (
        <nav
          aria-label="Unranked pages"
          className="grid grid-cols-[1fr_auto_1fr] items-center gap-2"
        >
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="justify-self-start"
            disabled={!canGoToPrevious}
            onClick={onPrevious}
          >
            <ChevronLeft aria-hidden />
            Previous
          </Button>
          <p className="text-sm text-muted-foreground">Page {pageNumber}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="justify-self-end"
            disabled={!canGoToNext}
            onClick={onNext}
          >
            Next
            <ChevronRight aria-hidden />
          </Button>
        </nav>
      ) : null}
    </>
  );
}

function UnrankedTypeFilters({
  open,
  selection,
  disabled,
  onToggleOpen,
  onToggleType,
}: {
  open: boolean;
  selection: AlbumTypeSelection;
  disabled: boolean;
  onToggleOpen: () => void;
  onToggleType: (type: (typeof ALBUM_TYPES)[number]) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="w-fit text-muted-foreground"
        aria-expanded={open}
        onClick={onToggleOpen}
      >
        Album types
        {open ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
      </Button>
      {open ? (
        <fieldset
          className="grid w-full grid-cols-3 gap-2 md:flex md:w-auto md:flex-wrap"
          disabled={disabled}
        >
          <legend className="sr-only">album type</legend>
          {ALBUM_TYPES.map((type) => (
            <div
              key={type}
              className={cn(
                "flex min-w-0 flex-col items-center gap-1.5 rounded-2xl px-1 py-2 text-center text-xs leading-tight md:flex-row md:items-center md:gap-2 md:px-3 md:text-left md:text-sm",
                selection[type]
                  ? "bg-foreground/10 text-foreground"
                  : "bg-muted/60 text-muted-foreground",
              )}
            >
              <span id={`unranked-album-type-${type}-label`}>
                {ALBUM_TYPE_LABELS[type]}
              </span>
              <Switch
                size="sm"
                checked={selection[type]}
                onCheckedChange={() => onToggleType(type)}
                aria-labelledby={`unranked-album-type-${type}-label`}
                className="data-checked:border-cta data-checked:bg-cta [&_[data-slot=switch-thumb]]:data-checked:bg-cta-foreground"
              />
            </div>
          ))}
        </fieldset>
      ) : null}
    </div>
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

function UnrankedRow({ album, onRank }: { album: Album; onRank: () => void }) {
  return (
    <Card className="flex-row items-center gap-3 px-3 py-2">
      <Cover
        title={album.title}
        coverUrl={album.coverUrl}
        listenUrl={album.listenUrl}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h2 className="truncate font-medium">
          <SpotifyLink href={album.listenUrl}>{album.title}</SpotifyLink>
        </h2>
        <p className="truncate text-sm text-muted-foreground">
          {album.artists.join(", ")}
        </p>
        <p className="truncate text-xs text-muted-foreground">
          {[album.year, ALBUM_TYPE_LABELS[album.type]]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      <Button type="button" variant="outline" size="sm" onClick={onRank}>
        <ListPlus aria-hidden />
        Rank
      </Button>
    </Card>
  );
}

function Cover({
  title,
  coverUrl,
  listenUrl,
}: {
  title: string | null;
  coverUrl?: string;
  listenUrl: string | null;
}) {
  if (title && coverUrl && listenUrl) {
    return (
      <a href={listenUrl} target="_blank" rel="noreferrer" className="shrink-0">
        {/* biome-ignore lint/performance/noImgElement: Spotify cover URLs are external and dynamic. */}
        <img
          src={coverUrl}
          alt={`${title} cover art`}
          className="size-14 rounded-md object-contain"
        />
      </a>
    );
  }

  return <div className="size-14 shrink-0 rounded-md bg-muted" />;
}

function SpotifyLink({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="hover:underline">
      {children}
    </a>
  );
}

function DragGhost({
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

function emptyUnrankedCopy(typesHidUnranked: boolean): string {
  if (typesHidUnranked) {
    return "No unranked albums match the selected types.";
  }

  return "No unranked albums in the library.";
}
