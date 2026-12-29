"use client";

import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ListPlus,
} from "lucide-react";
import { useState } from "react";
import { useUnrankedRanking } from "@/components/album-ranking/album-ranking-visit-provider";
import { Cover, SpotifyLink } from "@/components/album-ranking/release-cover";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import type { Album } from "@/lib/random-album/album";
import { ALBUM_TYPE_LABELS, ALBUM_TYPES } from "@/lib/random-album/album-types";
import { cn } from "@/lib/utils";

export function UnrankedView() {
  const {
    unrankedPage,
    isLoading,
    pageNumber,
    canGoToPrevious,
    canGoToNext,
    rank,
    goToPrevious,
    goToNext,
  } = useUnrankedRanking();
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
              <UnrankedRow album={album} onRank={() => rank(album)} />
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
            onClick={goToPrevious}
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
            onClick={goToNext}
          >
            Next
            <ChevronRight aria-hidden />
          </Button>
        </nav>
      ) : null}
    </>
  );
}

export function UnrankedTypeFilters() {
  const { unrankedSelection, isLoading, toggleType } = useUnrankedRanking();
  const [open, setOpen] = useState(false);

  return (
    <div className="flex flex-col gap-3">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="w-fit text-muted-foreground"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        Album types
        {open ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
      </Button>
      {open ? (
        <fieldset
          className="grid w-full grid-cols-3 gap-2 md:flex md:w-auto md:flex-wrap"
          disabled={isLoading}
        >
          <legend className="sr-only">album type</legend>
          {ALBUM_TYPES.map((type) => (
            <div
              key={type}
              className={cn(
                "flex min-w-0 flex-col items-center gap-1.5 rounded-2xl px-1 py-2 text-center text-xs leading-tight md:flex-row md:items-center md:gap-2 md:px-3 md:text-left md:text-sm",
                unrankedSelection[type]
                  ? "bg-foreground/10 text-foreground"
                  : "bg-muted/60 text-muted-foreground",
              )}
            >
              <span id={`unranked-album-type-${type}-label`}>
                {ALBUM_TYPE_LABELS[type]}
              </span>
              <Switch
                size="sm"
                checked={unrankedSelection[type]}
                onCheckedChange={() => toggleType(type)}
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

function emptyUnrankedCopy(typesHidUnranked: boolean): string {
  if (typesHidUnranked) {
    return "No unranked albums match the selected types.";
  }

  return "No unranked albums in the library.";
}
