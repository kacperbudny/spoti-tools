"use client";

import { ListMinus, ListOrdered } from "lucide-react";
import { useState } from "react";
import { useAlbumRanking } from "@/components/album-ranking/use-album-ranking";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
    errorMessage,
    isLoading,
    unrankingId,
    canGoToPreviousUnranked,
    canGoToNextUnranked,
    canLoadMoreUnranked,
    handleUnrank,
    handlePageChange,
    handleViewChange,
    handleUnrankedTypeToggle,
    handleUnrankedPrevious,
    handleUnrankedNext,
    handleUnrankedLoadMore,
  } = useAlbumRanking();
  const [typesOpen, setTypesOpen] = useState(false);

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
        <fieldset className="flex flex-wrap gap-2">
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

      {isLoading ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            {view === "ranked" ? "Loading ranking…" : "Loading library…"}
          </p>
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
          isLoading={isLoading}
          unrankingId={unrankingId}
          onUnrank={handleUnrank}
          onPageChange={handlePageChange}
          onShowUnranked={() => handleViewChange("unranked")}
        />
      ) : (
        <UnrankedView
          unrankedPage={unrankedPage}
          isLoading={isLoading}
          canGoToPrevious={canGoToPreviousUnranked}
          canGoToNext={canGoToNextUnranked}
          canLoadMore={canLoadMoreUnranked}
          onPrevious={handleUnrankedPrevious}
          onNext={handleUnrankedNext}
          onLoadMore={handleUnrankedLoadMore}
        />
      )}
    </section>
  );
}

function RankedView({
  rankedPage,
  isLoading,
  unrankingId,
  onUnrank,
  onPageChange,
  onShowUnranked,
}: {
  rankedPage: ReturnType<typeof useAlbumRanking>["rankedPage"];
  isLoading: boolean;
  unrankingId: string | null;
  onUnrank: (albumId: string) => void;
  onPageChange: (page: number) => void;
  onShowUnranked: () => void;
}) {
  return (
    <>
      {!isLoading && rankedPage && rankedPage.total === 0 ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            Nothing in the ranking yet.
          </p>
          <Button
            type="button"
            variant="outline"
            className="w-fit"
            onClick={onShowUnranked}
          >
            See unranked albums
          </Button>
        </div>
      ) : null}

      {!isLoading && rankedPage && rankedPage.slots.length > 0 ? (
        <ol className="flex flex-col gap-2">
          {rankedPage.slots.map((slot) => (
            <li key={`${slot.rank}-${slot.albumId}`}>
              <RankedRow
                slot={slot}
                unranking={unrankingId !== null}
                onUnrank={() => onUnrank(slot.albumId)}
              />
            </li>
          ))}
        </ol>
      ) : null}

      {!isLoading && rankedPage && rankedPage.pageCount > 1 ? (
        <nav aria-label="Ranking pages" className="flex flex-wrap gap-2">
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

function UnrankedView({
  unrankedPage,
  isLoading,
  canGoToPrevious,
  canGoToNext,
  canLoadMore,
  onPrevious,
  onNext,
  onLoadMore,
}: {
  unrankedPage: ReturnType<typeof useAlbumRanking>["unrankedPage"];
  isLoading: boolean;
  canGoToPrevious: boolean;
  canGoToNext: boolean;
  canLoadMore: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onLoadMore: () => void;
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
              <UnrankedRow album={album} />
            </li>
          ))}
        </ul>
      ) : null}

      {!isLoading &&
      unrankedPage &&
      (canGoToPrevious || canGoToNext || canLoadMore) ? (
        <nav aria-label="Unranked pages" className="flex flex-wrap gap-2">
          {canGoToPrevious ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onPrevious}
            >
              Previous
            </Button>
          ) : null}
          {canGoToNext ? (
            <Button type="button" variant="outline" size="sm" onClick={onNext}>
              Next
            </Button>
          ) : null}
          {canLoadMore ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onLoadMore}
            >
              Load more
            </Button>
          ) : null}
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
  unranking,
  onUnrank,
}: {
  slot: RankedSlot;
  unranking: boolean;
  onUnrank: () => void;
}) {
  return (
    <Card className="flex-row items-center gap-3 px-3 py-2">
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
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="Unrank"
        onClick={onUnrank}
        disabled={unranking}
        className="text-muted-foreground hover:text-destructive"
      >
        <ListMinus aria-hidden />
      </Button>
    </Card>
  );
}

function UnrankedRow({ album }: { album: Album }) {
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
          className="size-14 object-contain"
        />
      </a>
    );
  }

  return <div className="size-14 shrink-0 bg-muted" />;
}

function SpotifyLink({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="hover:underline">
      {children}
    </a>
  );
}

function emptyUnrankedCopy(typesHidUnranked: boolean): string {
  if (typesHidUnranked) {
    return "No unranked albums match the selected types.";
  }

  return "No unranked albums in the library.";
}
