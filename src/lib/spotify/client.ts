import { HTTPError } from "ky";
import type * as z from "zod";
import type { Artist } from "@/lib/artist-playlist/artist";
import { SessionDeadError } from "@/lib/auth/errors";
import { http } from "@/lib/http/ky";
import type { Album } from "@/lib/random-album/album";
import { mapSpotifyAlbumSearch } from "@/lib/spotify/map-album";
import { mapSpotifyArtistSearch } from "@/lib/spotify/map-artist";
import {
  type SpotifyAlbum,
  type SpotifyAlbumGroup,
  type SpotifyAlbumTracksPage,
  type SpotifyArtistAlbumsPage,
  type SpotifyCreatedPlaylist,
  type SpotifyPlaylistRef,
  type SpotifySavedAlbumsPage,
  spotifyAlbumSchema,
  spotifyAlbumSearchSchema,
  spotifyAlbumTracksPageSchema,
  spotifyArtistAlbumsPageSchema,
  spotifyArtistSearchSchema,
  spotifyCreatedPlaylistSchema,
  spotifyLibraryContainsSchema,
  spotifyPlaylistImagesSchema,
  spotifyPlaylistRefSchema,
  spotifyPlaylistSnapshotSchema,
  spotifyPlaylistsPageSchema,
  spotifySavedAlbumsPageSchema,
  spotifyUserIdSchema,
} from "@/lib/spotify/types";

const SPOTIFY_API_BASE = "https://api.spotify.com/v1";
const ALBUM_SEARCH_LIMIT = 10;
const ARTIST_SEARCH_LIMIT = 10;
const BLANK_PLAYLIST_DESCRIPTION = " ";
const SLOW_SPOTIFY_MS = 5_000;
const MAX_RATE_LIMIT_WAIT_SECONDS = 5;
const POST_RETRY_LIMIT = 2;
const RETRIED_STATUSES = new Set([408, 413, 429, 500, 502, 503, 504]);

export class SpotifyClientError extends Error {
  constructor(message = "Spotify client error") {
    super(message);
    this.name = "SpotifyClientError";
  }
}

// Unlike a timeout, 5xx or malformed success response, a rejection means the
// caller can safely give up its claim on a non-idempotent write.
export class SpotifyRequestRejectedError extends SpotifyClientError {
  readonly status?: number;

  constructor(status?: number, message?: string) {
    super(message);
    this.status = status;
  }
}

export class SpotifyNotFoundError extends SpotifyRequestRejectedError {
  constructor() {
    super(404, "Spotify resource not found");
    this.name = "SpotifyNotFoundError";
  }
}

export class SpotifyRateLimitError extends SpotifyRequestRejectedError {
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number) {
    super(429, rateLimitMessage(retryAfterSeconds));
    this.name = "SpotifyRateLimitError";
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export function spotifyClientMessage(error: SpotifyClientError): string {
  return error instanceof SpotifyRateLimitError
    ? error.message
    : "Spotify failed. Try again.";
}

export class SpotifyClient {
  constructor(private readonly accessToken: string) {}

  async getAlbum(albumId: string): Promise<SpotifyAlbum | null> {
    const url = new URL(`${SPOTIFY_API_BASE}/albums/${albumId}`);

    try {
      const body = await this.callSpotify(url);
      return this.parseSpotify(spotifyAlbumSchema, body);
    } catch (error) {
      if (
        error instanceof SpotifyNotFoundError ||
        (error instanceof SpotifyRequestRejectedError && error.status === 400)
      ) {
        return null;
      }

      throw error;
    }
  }

  async searchAlbums(query: string): Promise<Album[]> {
    const url = new URL(`${SPOTIFY_API_BASE}/search`);
    url.searchParams.set("q", query);
    url.searchParams.set("type", "album");
    url.searchParams.set("limit", String(ALBUM_SEARCH_LIMIT));

    const body = await this.callSpotify(url);
    return mapSpotifyAlbumSearch(
      this.parseSpotify(spotifyAlbumSearchSchema, body),
    );
  }

  async checkSavedAlbums(albumIds: string[]): Promise<boolean[]> {
    if (albumIds.length === 0) {
      return [];
    }

    const url = new URL(`${SPOTIFY_API_BASE}/me/library/contains`);
    url.searchParams.set(
      "uris",
      albumIds.map((albumId) => `spotify:album:${albumId}`).join(","),
    );

    const body = await this.callSpotify(url);
    return this.parseSpotify(spotifyLibraryContainsSchema, body);
  }

  async getSavedAlbumsPage(
    offset: number,
    limit = 50,
  ): Promise<SpotifySavedAlbumsPage> {
    const url = new URL(`${SPOTIFY_API_BASE}/me/albums`);
    url.searchParams.set("limit", String(limit));
    url.searchParams.set("offset", String(offset));

    const body = await this.callSpotify(url);
    return this.parseSpotify(spotifySavedAlbumsPageSchema, body);
  }

  async searchArtists(query: string): Promise<Artist[]> {
    const url = new URL(`${SPOTIFY_API_BASE}/search`);
    url.searchParams.set("q", query);
    url.searchParams.set("type", "artist");
    url.searchParams.set("limit", String(ARTIST_SEARCH_LIMIT));

    const body = await this.callSpotify(url);
    return mapSpotifyArtistSearch(
      this.parseSpotify(spotifyArtistSearchSchema, body),
    );
  }

  async getArtistAlbumsPage(
    artistId: string,
    includeGroups: readonly SpotifyAlbumGroup[],
    offset: number,
    limit = 10,
  ): Promise<SpotifyArtistAlbumsPage> {
    const url = new URL(`${SPOTIFY_API_BASE}/artists/${artistId}/albums`);
    url.searchParams.set("include_groups", includeGroups.join(","));
    url.searchParams.set("limit", String(limit));
    url.searchParams.set("offset", String(offset));

    const body = await this.callSpotify(url);
    return this.parseSpotify(spotifyArtistAlbumsPageSchema, body);
  }

  async getAlbumTracksPage(
    albumId: string,
    offset: number,
    limit = 50,
  ): Promise<SpotifyAlbumTracksPage> {
    const url = new URL(`${SPOTIFY_API_BASE}/albums/${albumId}/tracks`);
    url.searchParams.set("limit", String(limit));
    url.searchParams.set("offset", String(offset));

    const body = await this.callSpotify(url);
    return this.parseSpotify(spotifyAlbumTracksPageSchema, body);
  }

  async createPrivatePlaylist(
    name: string,
    creationToken: string,
  ): Promise<SpotifyCreatedPlaylist> {
    const url = new URL(`${SPOTIFY_API_BASE}/me/playlists`);
    const body = await this.callSpotify(url, {
      method: "POST",
      json: {
        name,
        // TODO: Spotify currently ignores public: false here; the playlist stays public. Most probably a Spotify bug.
        public: false,
        collaborative: false,
        description: creationMarker(creationToken),
      },
    });
    return this.parseSpotify(spotifyCreatedPlaylistSchema, body);
  }

  async findPendingPlaylist(
    creationToken: string,
  ): Promise<SpotifyPlaylistRef | null> {
    const me = await this.callSpotify(new URL(`${SPOTIFY_API_BASE}/me`));
    const owner = this.parseSpotify(spotifyUserIdSchema, me);
    const marker = creationMarker(creationToken);
    const url = new URL(`${SPOTIFY_API_BASE}/me/playlists`);
    url.searchParams.set("limit", "50");
    let match: SpotifyPlaylistRef | null = null;
    let offset = 0;

    while (true) {
      url.searchParams.set("offset", String(offset));
      const body = await this.callSpotify(url);
      const page = this.parseSpotify(spotifyPlaylistsPageSchema, body);
      for (const playlist of page.items) {
        if (playlist.owner.id !== owner.id || playlist.description !== marker) {
          continue;
        }
        if (match) return null;
        match = { id: playlist.id, name: playlist.name };
      }
      if (page.next === null) return match;
      if (page.items.length === 0) throw new SpotifyClientError();
      offset += page.items.length;
    }
  }

  async setPlaylistDescription(playlistId: string): Promise<void> {
    const url = new URL(`${SPOTIFY_API_BASE}/playlists/${playlistId}`);
    await this.callSpotify(url, {
      method: "PUT",
      json: { description: BLANK_PLAYLIST_DESCRIPTION },
      readBody: false,
    });
  }

  async makePlaylistPrivate(playlistId: string, name: string): Promise<void> {
    const url = new URL(`${SPOTIFY_API_BASE}/playlists/${playlistId}`);
    await this.callSpotify(url, {
      method: "PUT",
      // TODO: Spotify currently ignores public: false here; the playlist stays public. Most probably a Spotify bug.
      json: { name, public: false },
      readBody: false,
    });
  }

  /**
   * The playlist as Spotify serves it now, or null once it is gone. Only a 404
   * means gone.
   * A forbidden read is an error, never "missing", so the caller neither warns
   * about a playlist it cannot see nor creates a second one.
   */
  async findPlaylist(playlistId: string): Promise<SpotifyPlaylistRef | null> {
    const url = new URL(`${SPOTIFY_API_BASE}/playlists/${playlistId}`);
    url.searchParams.set("fields", "id,name");

    try {
      const body = await this.callSpotify(url, undefined, {
        forbiddenIsDeadSession: false,
      });
      return this.parseSpotify(spotifyPlaylistRefSchema, body);
    } catch (error) {
      if (error instanceof SpotifyNotFoundError) {
        return null;
      }

      throw error;
    }
  }

  async getPlaylistCoverUrl(playlistId: string): Promise<string | null> {
    const url = new URL(`${SPOTIFY_API_BASE}/playlists/${playlistId}/images`);
    const body = await this.callSpotify(url);
    const images = this.parseSpotify(spotifyPlaylistImagesSchema, body);
    return images[0]?.url ?? null;
  }

  async replacePlaylistItems(
    playlistId: string,
    uris: string[],
  ): Promise<void> {
    const url = new URL(`${SPOTIFY_API_BASE}/playlists/${playlistId}/items`);
    const body = await this.callSpotify(url, {
      method: "PUT",
      json: { uris },
    });
    this.parseSpotify(spotifyPlaylistSnapshotSchema, body);
  }

  async appendPlaylistItems(playlistId: string, uris: string[]): Promise<void> {
    const url = new URL(`${SPOTIFY_API_BASE}/playlists/${playlistId}/items`);
    const body = await this.callSpotify(url, {
      method: "POST",
      json: { uris },
    });
    this.parseSpotify(spotifyPlaylistSnapshotSchema, body);
  }

  private async callSpotify(
    url: URL,
    init?: { method: "POST" | "PUT"; json: object; readBody?: boolean },
    options: { forbiddenIsDeadSession: boolean } = {
      forbiddenIsDeadSession: true,
    },
  ): Promise<unknown> {
    const headers = {
      Authorization: `Bearer ${this.accessToken}`,
    };
    const method = init?.method ?? "GET";
    const startedAt = Date.now();
    let failed = false;

    try {
      if (!init) {
        return await http
          .get(url, { headers, timeout: 20_000, hooks: spotifyHooks() })
          .json();
      }

      const send = init.method === "POST" ? http.post : http.put;
      const request = send(url, {
        headers,
        json: init.json,
        timeout: 20_000,
        hooks: spotifyHooks(),
        ...(init.method === "POST" ? { retry: rejectedPostRetry() } : {}),
      });

      if (init.readBody === false) {
        await request.text();
        return null;
      }

      return await request.json();
    } catch (error) {
      if (error instanceof SpotifyRateLimitError) {
        throw error;
      }

      failed = true;
      console.error(
        "[spotify]",
        spotifyFailureFields(
          error,
          method,
          url.toString(),
          Date.now() - startedAt,
        ),
      );

      if (error instanceof HTTPError) {
        const status = error.response.status;

        if (
          status === 401 ||
          (status === 403 && options.forbiddenIsDeadSession)
        ) {
          throw new SessionDeadError();
        }

        if (status === 404) {
          throw new SpotifyNotFoundError();
        }

        if (status >= 400 && status < 500 && status !== 408) {
          throw new SpotifyRequestRejectedError(status);
        }
      }

      throw new SpotifyClientError();
    } finally {
      const elapsedMs = Date.now() - startedAt;

      if (!failed && elapsedMs >= SLOW_SPOTIFY_MS) {
        // TODO: logger
        console.info("[spotify]", {
          event: "slow",
          method,
          path: spotifyPath(url.toString()),
          elapsedMs,
        });
      }
    }
  }

  private parseSpotify<T extends z.ZodType>(
    schema: T,
    body: unknown,
  ): z.infer<T> {
    try {
      return schema.parse(body);
    } catch (error) {
      throw this.handleError(error);
    }
  }

  private handleError(error: unknown): SpotifyClientError {
    if (!(error instanceof HTTPError)) {
      console.error(error instanceof Error ? error.message : String(error));
    }

    return new SpotifyClientError();
  }
}

function creationMarker(token: string): string {
  return `SpotiTools pending: ${token}`;
}

// Ky does not retry POST by default because a repeated write may apply twice.
// A 429 means Spotify rejected the request without processing it, so retrying
// is safe. Timeouts, network errors and 5xx may have been applied, so they
// are never retried.
function rejectedPostRetry() {
  return {
    limit: POST_RETRY_LIMIT,
    methods: ["post" as const],
    maxRetryAfter: MAX_RATE_LIMIT_WAIT_SECONDS * 1000,
    // Defer to Ky for 429 so it honors Retry-After instead of forcing backoff.
    shouldRetry: ({ error }: { error: Error }) =>
      error instanceof HTTPError && error.response.status === 429
        ? undefined
        : false,
  };
}

function spotifyHooks() {
  return {
    afterResponse: [
      ({
        request,
        response,
        retryCount,
      }: {
        request: Request;
        response: Response;
        retryCount: number;
      }) => {
        if (!RETRIED_STATUSES.has(response.status)) {
          return;
        }

        const retryAfter = response.headers.get("retry-after");
        console.info("[spotify]", {
          event: "waiting",
          method: request.method,
          path: spotifyPath(request.url),
          status: response.status,
          retryAfter,
          retryCount,
        });

        if (response.status === 429) {
          const waitSeconds = longRateLimitWait(retryAfter);

          if (waitSeconds !== null) {
            throw new SpotifyRateLimitError(waitSeconds);
          }
        }
      },
    ],
    beforeRetry: [
      ({
        request,
        error,
        retryCount,
      }: {
        request: Request;
        error: Error;
        retryCount: number;
      }) => {
        console.info("[spotify]", {
          event: "retry",
          method: request.method,
          path: spotifyPath(request.url),
          status: error instanceof HTTPError ? error.response.status : null,
          retryCount,
          message: error.message,
        });
      },
    ],
  };
}

function spotifyPath(requestUrl: string): string {
  try {
    const url = new URL(requestUrl);
    url.searchParams.delete("access_token");
    url.searchParams.delete("token");
    return `${url.pathname}${url.search}`;
  } catch {
    return requestUrl;
  }
}

function spotifyFailureFields(
  error: unknown,
  method: string,
  requestUrl: string,
  elapsedMs: number,
): Record<string, string | number | null> {
  const path = spotifyPath(requestUrl);

  if (error instanceof HTTPError) {
    return {
      event: "failed",
      method,
      path,
      status: error.response.status,
      retryAfter: error.response.headers.get("retry-after"),
      elapsedMs,
    };
  }

  return {
    event: "failed",
    method,
    path,
    status: null,
    elapsedMs,
    message: error instanceof Error ? error.message : String(error),
  };
}

function parseRetryAfter(header: string | null): number | null {
  if (header === null) {
    return null;
  }

  const seconds = Number(header);

  if (!Number.isFinite(seconds) || seconds < 0) {
    return null;
  }

  return seconds;
}

function longRateLimitWait(header: string | null): number | null {
  const seconds = parseRetryAfter(header);

  if (seconds === null || seconds <= MAX_RATE_LIMIT_WAIT_SECONDS) {
    return null;
  }

  return seconds;
}

function rateLimitMessage(seconds: number): string {
  const hours = Math.round(seconds / 3600);

  if (hours >= 1) {
    return `Spotify is rate limiting requests. Try again in about ${hours} ${hours === 1 ? "hour" : "hours"}.`;
  }

  const minutes = Math.max(1, Math.round(seconds / 60));
  return `Spotify is rate limiting requests. Try again in about ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`;
}
