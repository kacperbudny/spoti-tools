import { ListOrdered } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import type { Album } from "@/lib/random-album/album";
import { cn } from "@/lib/utils";

type AlbumPickProps = {
  album: Album;
  rankedPlace: number | null;
};

export function AlbumPick({ album, rankedPlace }: AlbumPickProps) {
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
        {rankedPlace ? (
          <Badge variant="outline" className="h-7 gap-1.5 px-2.5 text-sm">
            <ListOrdered data-icon="inline-start" aria-hidden />
            Ranked, place {rankedPlace}
          </Badge>
        ) : null}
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
