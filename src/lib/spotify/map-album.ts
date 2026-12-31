import type { Album } from "@/lib/random-album/album";
import type { AlbumType } from "@/lib/random-album/album-types";
import type {
  SpotifyAlbum,
  SpotifyAlbumSearch,
  SpotifySavedAlbumItem,
} from "@/lib/spotify/types";

export function mapSavedAlbum(item: SpotifySavedAlbumItem): Album {
  return mapAlbum(item.album);
}

export function mapSpotifyAlbumSearch(page: SpotifyAlbumSearch): Album[] {
  return page.albums.items
    .filter((album): album is SpotifyAlbum => album !== null)
    .map(mapAlbum);
}

export function mapAlbum(album: SpotifyAlbum): Album {
  return {
    id: album.id,
    title: album.name,
    artists: album.artists.map((artist) => artist.name),
    year: parseReleaseYear(album.release_date),
    type: album.album_type satisfies AlbumType,
    coverUrl: album.images[0]?.url,
    listenUrl: album.external_urls.spotify,
  };
}

function parseReleaseYear(releaseDate: string): number | null {
  const year = Number.parseInt(releaseDate.slice(0, 4), 10);
  return Number.isNaN(year) ? null : year;
}
