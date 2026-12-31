import type {
  SpotifyLibrarySource,
  SpotifyRankingSource,
  SpotifyReleaseSource,
} from "@/lib/album-ranking/ranking";
import type { SpotifyClient } from "@/lib/spotify/client";
import { mapAlbum, mapSavedAlbum } from "@/lib/spotify/map-album";

const SAVED_ALBUMS_PAGE_SIZE = 50;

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

export function spotifyLibrarySource(
  client: SpotifyClient,
): SpotifyLibrarySource {
  return {
    async getSavedAlbumsPage(offset) {
      const page = await client.getSavedAlbumsPage(
        offset,
        SAVED_ALBUMS_PAGE_SIZE,
      );
      return {
        albums: page.items.map(mapSavedAlbum),
        nextOffset: page.next === null ? null : offset + page.items.length,
      };
    },
  };
}

export function spotifyReleaseSource(
  client: SpotifyClient,
): SpotifyReleaseSource {
  return {
    searchAlbums(query) {
      return client.searchAlbums(query);
    },
    async getAlbum(id) {
      const album = await client.getAlbum(id);
      return album ? mapAlbum(album) : null;
    },
    checkSavedAlbums(ids) {
      return client.checkSavedAlbums(ids);
    },
  };
}
