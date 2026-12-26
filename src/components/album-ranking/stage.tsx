"use client";

import { ListMinus, ListOrdered } from "lucide-react";
import { useAlbumRanking } from "@/components/album-ranking/use-album-ranking";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { RankedSlot } from "@/lib/album-ranking/ranking";

export function AlbumRankingStage() {
  const {
    rankedPage,
    errorMessage,
    isLoading,
    unrankingId,
    handleUnrank,
    handlePageChange,
  } = useAlbumRanking();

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
      </header>

      {isLoading ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">Loading ranking…</p>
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

      {!isLoading && rankedPage && rankedPage.total === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nothing in the ranking yet.
        </p>
      ) : null}

      {!isLoading && rankedPage && rankedPage.slots.length > 0 ? (
        <ol className="flex flex-col gap-2">
          {rankedPage.slots.map((slot) => (
            <li key={`${slot.rank}-${slot.albumId}`}>
              <RankedRow
                slot={slot}
                unranking={unrankingId !== null}
                onUnrank={() => handleUnrank(slot.albumId)}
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
                onClick={() => handlePageChange(pageNumber)}
              >
                {pageNumber}
              </Button>
            );
          })}
        </nav>
      ) : null}
    </section>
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
      <Cover slot={slot} />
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

function Cover({ slot }: { slot: RankedSlot }) {
  if (slot.kind === "available" && slot.coverUrl) {
    return (
      <a
        href={slot.listenUrl}
        target="_blank"
        rel="noreferrer"
        className="shrink-0"
      >
        {/* biome-ignore lint/performance/noImgElement: Spotify cover URLs are external and dynamic. */}
        <img
          src={slot.coverUrl}
          alt={`${slot.title} cover art`}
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
