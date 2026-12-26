import type { SpotifyRankingSource } from "@/lib/album-ranking/ranking";
import type { SpotifyClient } from "@/lib/spotify/client";
import { mapAlbum } from "@/lib/spotify/map-album";

export function spotifyRankingSource(
  client: SpotifyClient,
): SpotifyRankingSource {
  return {
    async getAlbums(ids) {
      return Promise.all(
        ids.map(async (id) => {
          const album = await client.getAlbum(id);
          return album ? mapAlbum(album) : null;
        }),
      );
    },
    checkSavedAlbums(ids) {
      return client.checkSavedAlbums(ids);
    },
  };
}
