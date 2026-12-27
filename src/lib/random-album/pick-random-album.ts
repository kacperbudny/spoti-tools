import type { Album } from "@/lib/random-album/album";
import type { AlbumTypeSelection } from "@/lib/random-album/album-types";

export const DRAW_MODES = ["all", "ranked", "unranked"] as const;

export type DrawMode = (typeof DRAW_MODES)[number];

export function pickRandomAlbum(
  library: Album[],
  types: AlbumTypeSelection,
  rankingIds: readonly string[] = [],
  mode: DrawMode = "all",
): Album | null {
  const rankedIds = new Set(rankingIds);
  const matching = library.filter(
    (album) => types[album.type] && matchesDrawMode(album.id, rankedIds, mode),
  );

  if (matching.length === 0) {
    return null;
  }

  const index = Math.floor(Math.random() * matching.length);
  return matching[index] ?? null;
}

function matchesDrawMode(
  albumId: string,
  rankedIds: Set<string>,
  mode: DrawMode,
): boolean {
  if (mode === "ranked") {
    return rankedIds.has(albumId);
  }

  if (mode === "unranked") {
    return !rankedIds.has(albumId);
  }

  return true;
}
