import { ChevronRight, ListOrdered } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import type { Album } from "@/lib/random-album/album";
import { cn } from "@/lib/utils";

type AlbumPickProps = {
  album: Album;
  rankedPlace: number | null;
  holdHref: string;
};

export function AlbumPick({ album, rankedPlace, holdHref }: AlbumPickProps) {
  return (
    <div className="flex flex-col gap-4">
      {album.coverUrl ? (
        <AlbumCover
          key={album.coverUrl}
          src={album.coverUrl}
          alt={`${album.title} cover art`}
        />
      ) : null}
      <div className="flex flex-col gap-2">
        <RankingHandoffBadge rankedPlace={rankedPlace} holdHref={holdHref} />
        <div className="flex flex-col gap-1">
          <h2 className="font-heading text-2xl font-medium tracking-tight">
            {album.title}
          </h2>
          <p className="text-muted-foreground">{album.artists.join(", ")}</p>
        </div>
      </div>
    </div>
  );
}

function RankingHandoffBadge({
  rankedPlace,
  holdHref,
}: {
  rankedPlace: number | null;
  holdHref: string;
}) {
  const ranked = rankedPlace !== null;

  return (
    <Badge
      variant="outline"
      className="h-7 cursor-pointer gap-1.5 px-2.5 text-sm hover:bg-muted"
      render={
        <Link
          href={holdHref}
          aria-label={ranked ? "Move in ranking" : "Place"}
        />
      }
    >
      {ranked ? (
        <>
          <ListOrdered data-icon="inline-start" aria-hidden />
          Ranked, place {rankedPlace}
        </>
      ) : (
        "Unranked"
      )}
      <ChevronRight data-icon="inline-end" aria-hidden />
    </Badge>
  );
}

function AlbumCover({ src, alt }: { src: string; alt: string }) {
  const [coverSettled, setCoverSettled] = useState(false);

  return (
    <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-muted">
      {coverSettled ? null : (
        <Skeleton className="absolute inset-0 rounded-2xl" />
      )}
      {/* biome-ignore lint/performance/noImgElement: Spotify cover URLs are external and dynamic. */}
      <img
        src={src}
        alt={alt}
        onLoad={() => setCoverSettled(true)}
        onError={() => setCoverSettled(true)}
        className={cn(
          "size-full object-cover transition-opacity duration-500",
          coverSettled ? "opacity-100" : "opacity-0",
        )}
      />
    </div>
  );
}
