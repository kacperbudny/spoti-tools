"use client";

import { ListOrdered, LoaderCircle } from "lucide-react";
import Link from "next/link";
import {
  AlbumRankingVisitProvider,
  useAlbumRankingChrome,
  useRankingDragGhost,
} from "@/components/album-ranking/album-ranking-visit-provider";
import { RankedView } from "@/components/album-ranking/ranked-view";
import { DragGhost } from "@/components/album-ranking/ranking-drag";
import { ReleaseHolder } from "@/components/album-ranking/release-holder";
import {
  UnrankedTypeFilters,
  UnrankedView,
} from "@/components/album-ranking/unranked-view";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function AlbumRankingStage({
  holdAlbumId = null,
}: {
  holdAlbumId?: string | null;
}) {
  return (
    <AlbumRankingVisitProvider holdAlbumId={holdAlbumId}>
      <AlbumRankingVisit />
    </AlbumRankingVisitProvider>
  );
}

function AlbumRankingVisit() {
  const {
    view,
    isLoading,
    errorMessage,
    rankingWritePending,
    pickRandomHref,
    pickRandomDisabled,
    changeView,
  } = useAlbumRankingChrome();
  const ghost = useRankingDragGhost();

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
            onClick={() => changeView("ranked")}
          >
            Ranked
          </Button>
          <Button
            type="button"
            variant={view === "unranked" ? "default" : "outline"}
            size="sm"
            aria-pressed={view === "unranked"}
            onClick={() => changeView("unranked")}
          >
            Unranked
          </Button>
          {pickRandomDisabled ? (
            <Button type="button" variant="outline" size="sm" disabled>
              Pick random
            </Button>
          ) : (
            <Link
              href={pickRandomHref}
              className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
            >
              Pick random
            </Link>
          )}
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
        {view === "unranked" ? <UnrankedTypeFilters /> : null}
      </header>

      <ReleaseHolder />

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

      {view === "ranked" ? <RankedView /> : <UnrankedView />}

      {ghost.draggingId && ghost.pointer ? (
        <DragGhost
          slot={ghost.slot}
          holder={ghost.holder}
          pointer={ghost.pointer}
        />
      ) : null}
    </section>
  );
}
