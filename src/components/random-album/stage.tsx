"use client";

import { Disc3 } from "lucide-react";
import Link from "next/link";
import { AlbumPick } from "@/components/random-album/album-pick";
import { useRandomAlbum } from "@/components/random-album/use-random-album";
import { Button, buttonVariants } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { albumRankingHoldHref } from "@/lib/album-ranking/handoff";
import { ALBUM_TYPE_LABELS, ALBUM_TYPES } from "@/lib/random-album/album-types";
import {
  DEFAULT_RANDOM_ALBUM_HANDOFF,
  type RandomAlbumHandoff,
} from "@/lib/random-album/handoff";
import {
  DRAW_MODES,
  type DrawMode,
} from "@/lib/random-album/pick-random-album";
import { cn } from "@/lib/utils";

export function RandomAlbumStage({
  handoff = DEFAULT_RANDOM_ALBUM_HANDOFF,
}: {
  handoff?: RandomAlbumHandoff;
}) {
  const {
    selection,
    mode,
    currentPick,
    rankedPlace,
    progress,
    errorMessage,
    isLoading,
    handleToggle,
    handleModeChange,
    handleDraw,
  } = useRandomAlbum(handoff);

  return (
    <section className="flex w-full max-w-lg flex-1 flex-col gap-8 pb-[env(safe-area-inset-bottom)]">
      <header className="flex flex-col gap-5">
        <h1 className="flex items-center gap-3 font-heading text-3xl font-medium tracking-tight">
          <span
            aria-hidden
            className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-cta text-cta-foreground"
          >
            <Disc3 className="size-5" />
          </span>
          Random album
        </h1>
        <fieldset className="flex flex-wrap gap-2" disabled={isLoading}>
          <legend className="sr-only">ranking mode</legend>
          {DRAW_MODES.map((drawMode) => (
            <Button
              key={drawMode}
              type="button"
              variant={mode === drawMode ? "default" : "outline"}
              size="sm"
              aria-pressed={mode === drawMode}
              onClick={() => handleModeChange(drawMode)}
            >
              {DRAW_MODE_LABELS[drawMode]}
            </Button>
          ))}
        </fieldset>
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
                selection[type]
                  ? "bg-foreground/10 text-foreground"
                  : "bg-muted/60 text-muted-foreground",
              )}
            >
              <span id={`album-type-${type}-label`}>
                {ALBUM_TYPE_LABELS[type]}
              </span>
              <Switch
                size="sm"
                checked={selection[type]}
                onCheckedChange={() => handleToggle(type)}
                aria-labelledby={`album-type-${type}-label`}
                className="data-checked:border-cta data-checked:bg-cta [&_[data-slot=switch-thumb]]:data-checked:bg-cta-foreground"
              />
            </div>
          ))}
        </fieldset>
      </header>

      {isLoading ? (
        <div className="flex w-full flex-col gap-2">
          <p
            aria-live="polite"
            className="animate-pulse text-sm text-muted-foreground"
          >
            {progress
              ? `Loading library: ${progress.loaded} out of ${progress.total}…`
              : "Loading library…"}
          </p>
          {progress ? (
            <Progress value={libraryLoadPercent(progress)} className="w-full" />
          ) : (
            <Skeleton className="h-2 w-full" />
          )}
        </div>
      ) : null}

      {errorMessage ? (
        <p role="alert" className="text-sm text-destructive">
          {errorMessage}
        </p>
      ) : null}

      {currentPick ? (
        <div className="flex flex-col gap-6">
          <AlbumPick album={currentPick} rankedPlace={rankedPlace} />
          <div className="flex flex-col gap-2">
            <a
              href={currentPick.listenUrl}
              target="_blank"
              rel="noreferrer"
              className={cn(buttonVariants({ size: "lg" }), "h-12 w-full")}
            >
              Listen on Spotify
            </a>
            <Link
              href={albumRankingHoldHref(currentPick.id)}
              className={cn(
                buttonVariants({ variant: "outline", size: "lg" }),
                "h-12 w-full",
              )}
            >
              {rankedPlace ? "Move in ranking" : "Place"}
            </Link>
            <Button
              type="button"
              variant="ghost"
              onClick={handleDraw}
              disabled={isLoading}
              className="w-full text-muted-foreground"
            >
              Re-shuffle
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-auto">
          <Button
            type="button"
            size="lg"
            className="h-12 w-full"
            onClick={handleDraw}
            disabled={isLoading}
          >
            Start
          </Button>
        </div>
      )}
    </section>
  );
}

const DRAW_MODE_LABELS: Record<DrawMode, string> = {
  all: "All",
  ranked: "Ranked",
  unranked: "Unranked",
};

function libraryLoadPercent(progress: { loaded: number; total: number }) {
  if (progress.total === 0) {
    return 0;
  }

  return (progress.loaded / progress.total) * 100;
}
