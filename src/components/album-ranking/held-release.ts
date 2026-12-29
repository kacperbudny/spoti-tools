import type { RankedSlot } from "@/lib/album-ranking/ranking";
import type { Album } from "@/lib/random-album/album";

export type HeldRelease = {
  albumId: string;
  title: string | null;
  artists: string[];
  coverUrl?: string;
  listenUrl: string | null;
  rank: number | null;
  year: number | null;
  type: Album["type"] | null;
  inLibrary: boolean;
};

export function slotFromHeld(holder: HeldRelease): RankedSlot {
  if (holder.title && holder.listenUrl && holder.type) {
    return {
      kind: "available",
      rank: holder.rank ?? 0,
      albumId: holder.albumId,
      title: holder.title,
      artists: holder.artists,
      year: holder.year,
      type: holder.type,
      coverUrl: holder.coverUrl,
      listenUrl: holder.listenUrl,
      inLibrary: holder.inLibrary,
    };
  }

  return {
    kind: "unavailable",
    rank: holder.rank ?? 0,
    albumId: holder.albumId,
    listenUrl: holder.listenUrl,
    inLibrary: holder.inLibrary,
  };
}
