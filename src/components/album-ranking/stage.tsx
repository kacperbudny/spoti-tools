"use client";

import { ListOrdered } from "lucide-react";
import { useAlbumRanking } from "@/components/album-ranking/use-album-ranking";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { RankedSlot } from "@/lib/album-ranking/ranking";
import type { AlbumType } from "@/lib/random-album/album-types";
import { cn } from "@/lib/utils";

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
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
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
        <ol className="flex flex-col gap-3">
          {rankedPage.slots.map((slot) => (
            <li key={`${slot.rank}-${slot.albumId}`}>
              <RankedRow
                slot={slot}
                unranking={unrankingId === slot.albumId}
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

      <SpotifyAttribution />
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
    <Card className="flex-row items-start gap-4 px-3 py-3">
      <p className="w-8 shrink-0 pt-1 text-sm font-medium text-muted-foreground">
        {slot.rank}
      </p>
      {slot.kind === "available" && slot.coverUrl ? (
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
            className="size-16 object-contain"
          />
        </a>
      ) : (
        <div className="size-16 shrink-0 bg-muted" />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {slot.kind === "available" ? (
          <>
            <h2 className="truncate font-medium">{slot.title}</h2>
            <p className="truncate text-sm text-muted-foreground">
              {slot.artists.join(", ")}
            </p>
            <p className="text-xs text-muted-foreground">
              {[slot.year, ALBUM_TYPE_LABELS[slot.type]]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <ListenLink href={slot.listenUrl} />
          </>
        ) : (
          <>
            <h2 className="font-medium">
              Spotify is not serving this release.
            </h2>
            {slot.listenUrl ? <ListenLink href={slot.listenUrl} /> : null}
          </>
        )}
        {slot.inLibrary ? null : (
          <p className="text-xs text-muted-foreground">Not in library</p>
        )}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={onUnrank}
        disabled={unranking}
        className="self-start text-muted-foreground"
      >
        Unrank
      </Button>
    </Card>
  );
}

function ListenLink({ href }: { href: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={cn(
        buttonVariants({ variant: "link", size: "sm" }),
        "h-auto px-0",
      )}
    >
      Listen on Spotify
    </a>
  );
}

function SpotifyAttribution() {
  return (
    <p className="mt-auto flex items-center gap-3 pt-4">
      {/* biome-ignore lint/performance/noImgElement: Official Spotify mark is a static public asset. */}
      <img
        src="/spotify-logo-white.svg"
        alt="Spotify"
        width={131}
        height={40}
        className="h-10 w-[131px] object-contain"
      />
    </p>
  );
}

const ALBUM_TYPE_LABELS: Record<AlbumType, string> = {
  album: "Album",
  single: "Single",
  compilation: "Compilation",
};
