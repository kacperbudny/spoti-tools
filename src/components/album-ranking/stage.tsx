"use client";

import { ListOrdered, LoaderCircle, Shuffle } from "lucide-react";
import Link from "next/link";
import {
  AlbumRankingVisitProvider,
  useAlbumRankingChrome,
  useRankingDragGhost,
} from "@/components/album-ranking/album-ranking-visit-provider";
import { RankedView } from "@/components/album-ranking/ranked-view";
import { DragGhost } from "@/components/album-ranking/ranking-drag";
import { ReleaseHolder } from "@/components/album-ranking/release-holder";
import { ReleaseLookup } from "@/components/album-ranking/release-lookup";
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
      <header className="grid grid-cols-1 gap-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
        <h1 className="flex items-center gap-3 font-heading text-3xl font-medium tracking-tight md:col-start-1 md:row-start-1">
          <span
            aria-hidden
            className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-cta text-cta-foreground"
          >
            <ListOrdered className="size-5" />
          </span>
          <span className="whitespace-nowrap">Album ranking</span>
        </h1>
        <fieldset className="flex min-h-7 items-center gap-2 md:col-span-2 md:row-start-2">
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
          <output
            aria-live="polite"
            className="ml-auto flex h-7 min-w-[4.75rem] items-center justify-end gap-1.5 text-sm text-muted-foreground"
          >
            {rankingWritePending ? (
              <>
                <LoaderCircle
                  aria-hidden
                  className="size-4 animate-spin text-cta"
                />
                Saving
                <span className="sr-only"> ranking</span>
              </>
            ) : null}
          </output>
        </fieldset>
        {view === "unranked" ? (
          <div className="md:col-span-2 md:row-start-3">
            <UnrankedTypeFilters />
          </div>
        ) : null}
        <PickRandomControl
          href={pickRandomHref}
          disabled={pickRandomDisabled}
        />
      </header>

      <ReleaseLookup />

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

function PickRandomControl({
  href,
  disabled,
}: {
  href: string;
  disabled: boolean;
}) {
  if (disabled) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled
        className={pickRandomClassName}
      >
        <Shuffle aria-hidden />
        Pick random
      </Button>
    );
  }

  return (
    <Link
      href={href}
      className={cn(
        buttonVariants({ variant: "outline", size: "sm" }),
        pickRandomClassName,
      )}
    >
      <Shuffle aria-hidden />
      Pick random
    </Link>
  );
}

const pickRandomClassName =
  "h-9 w-full md:col-start-2 md:row-start-1 md:h-7 md:w-auto md:justify-self-end md:border-transparent md:bg-transparent md:hover:bg-muted md:dark:hover:bg-muted/50";
