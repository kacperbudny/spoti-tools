import "server-only";

import { loadArtistDiscography } from "@/lib/artist-playlist/load-discography";
import {
  planArtistPlaylist,
  playlistTitle,
} from "@/lib/artist-playlist/plan-artist-playlist";
import type { Release } from "@/lib/artist-playlist/release";
import type { ReleaseGroupSelection } from "@/lib/artist-playlist/release-groups";
import {
  acquirePlaylistWriteLock,
  claimPlaylistCreation,
  findPlaylistState,
  forgetPlaylist,
  releasePlaylistClaim,
  releasePlaylistWriteLock,
  rememberPlaylist,
  renewPlaylistWriteLock,
} from "@/lib/artist-playlist/repository";
import type { SavePlaylistResponse } from "@/lib/artist-playlist/save-playlist-response";
import {
  type SaveProgress,
  toSaveProgress,
} from "@/lib/artist-playlist/save-progress";
import { SessionDeadError } from "@/lib/auth/errors";
import { getSession, getSpotifyAccessToken } from "@/lib/auth/session";
import {
  SpotifyClient,
  SpotifyRequestRejectedError,
} from "@/lib/spotify/client";
import type { SpotifyPlaylistRef } from "@/lib/spotify/types";

const PLAYLIST_WRITE_CHUNK = 100;
const REMEMBER_ATTEMPTS = 3;
const REMEMBER_RETRY_DELAY_MS = 300;

export class SaveInProgressError extends Error {
  constructor() {
    super("A playlist for this artist is already being saved");
    this.name = "SaveInProgressError";
  }
}

export class PlaylistRecoveryError extends Error {
  constructor() {
    super("We couldn't verify the previous save. No new playlist was created.");
    this.name = "PlaylistRecoveryError";
  }
}

export async function saveArtistPlaylist(
  input: {
    artistId: string;
    artistName: string;
    selection: ReleaseGroupSelection;
    replaceConfirmed: boolean;
  },
  onProgress?: (progress: SaveProgress) => void,
): Promise<SavePlaylistResponse> {
  const session = await getSession();

  if (!session) {
    throw new SessionDeadError();
  }

  const accessToken = await getSpotifyAccessToken();
  const client = new SpotifyClient(accessToken);
  const userId = session.user.id;
  const title = playlistTitle(input.artistName);
  const existingPlaylist = await findExistingPlaylist(
    client,
    userId,
    input.artistId,
  );

  // Warn before anything is read or written. The caller asks the User and
  // saves again with the rewrite confirmed.
  if (existingPlaylist && !input.replaceConfirmed) {
    return { kind: "confirm-rewrite", title: existingPlaylist.name };
  }

  const releases = await loadArtistDiscography(
    client,
    input.artistId,
    input.selection,
    (update) => {
      onProgress?.(toSaveProgress(update.stage, update.loaded, update.total));
    },
  );
  let plan = planArtistPlaylist({
    artistId: input.artistId,
    artistName: input.artistName,
    releases,
    selection: input.selection,
    rememberedPlaylistId: existingPlaylist?.id ?? null,
  });

  const creationToken = crypto.randomUUID();
  if (plan.kind === "create") {
    const claim = await claimPlaylistCreation(
      userId,
      input.artistId,
      creationToken,
    );

    if (claim.kind === "busy") {
      throw new SaveInProgressError();
    }

    if (claim.kind === "remembered") {
      // A concurrent save created the playlist since we looked. Never rewrite
      // a playlist the User has not been warned about.
      if (!input.replaceConfirmed) {
        return { kind: "confirm-rewrite", title };
      }

      plan = planArtistPlaylist({
        artistId: input.artistId,
        artistName: input.artistName,
        releases,
        selection: input.selection,
        rememberedPlaylistId: claim.playlistId,
      });
    }
  }

  if (plan.kind === "nothing") {
    return { kind: "nothing" };
  }

  const writeSteps = Math.ceil(plan.trackIds.length / PLAYLIST_WRITE_CHUNK) + 2;
  onProgress?.(toSaveProgress("playlist", 0, writeSteps));

  if (plan.kind === "rewrite") {
    // Only the Tracks change. A rename, a cover, or a public setting the User
    // made on Spotify stays as they left it.
    const key = {
      userId,
      artistId: input.artistId,
      playlistId: plan.playlistId,
    };

    // Replace-then-append is several requests. Two saves interleaving them
    // would leave mixed or duplicated chunks, so one save writes at a time.
    const token = await acquirePlaylistWriteLock(key);

    if (!token) {
      throw new SaveInProgressError();
    }

    try {
      await writePlaylistTracks(
        client,
        plan.playlistId,
        plan.trackIds,
        () => renewWriteLock(key, token),
        (written) => {
          onProgress?.(toSaveProgress("playlist", written, writeSteps));
        },
      );
    } finally {
      await releasePlaylistWriteLock(key, token).catch(() => undefined);
    }
    const coverUrl = await playlistCover(
      client,
      plan.playlistId,
      releases,
      plan.trackIds[0],
    );
    onProgress?.(toSaveProgress("playlist", writeSteps, writeSteps));

    return {
      kind: "rewritten",
      url: `https://open.spotify.com/playlist/${plan.playlistId}`,
      // The User's own name for it, not the title this Tool would give it.
      title: liveTitle(existingPlaylist, plan.playlistId, plan.title),
      trackCount: plan.trackIds.length,
      coverUrl,
      truncated: plan.truncated,
    };
  }

  let created: Awaited<ReturnType<SpotifyClient["createPrivatePlaylist"]>>;
  try {
    created = await client.createPrivatePlaylist(plan.title, creationToken);
  } catch (error) {
    // An ambiguous POST (e.g. a lost response) needs the same reconciliation
    // as a successful POST followed by a database outage.
    if (
      error instanceof SpotifyRequestRejectedError ||
      error instanceof SessionDeadError
    ) {
      await releasePlaylistClaim(userId, input.artistId, creationToken).catch(
        () => undefined,
      );
    }
    throw error;
  }
  // The playlist now exists. Keep the claim even if persisting fails, so a
  // retry can't create a duplicate while this one is untracked.
  const key = {
    userId,
    artistId: input.artistId,
    playlistId: created.id,
  };
  const token = crypto.randomUUID();
  // Remembering the playlist also takes its write lock, so no confirmed
  // rewrite can start writing Tracks while this save is still filling it.
  await rememberCreatedPlaylist({
    ...key,
    creationToken,
    writeLockToken: token,
  });
  try {
    await client.setPlaylistDescription(created.id);
    onProgress?.(toSaveProgress("playlist", 1, writeSteps));
    await writePlaylistTracks(
      client,
      created.id,
      plan.trackIds,
      () => renewWriteLock(key, token),
      (written) => {
        onProgress?.(toSaveProgress("playlist", written + 1, writeSteps));
      },
    );
    await client.makePlaylistPrivate(created.id, plan.title);
  } finally {
    await releasePlaylistWriteLock(key, token).catch(() => undefined);
  }
  const coverUrl = await playlistCover(
    client,
    created.id,
    releases,
    plan.trackIds[0],
  );
  onProgress?.(toSaveProgress("playlist", writeSteps, writeSteps));

  return {
    kind: "created",
    url: created.external_urls.spotify,
    title: plan.title,
    trackCount: plan.trackIds.length,
    coverUrl,
    truncated: plan.truncated,
  };
}

/**
 * The remembered playlist, if Spotify still has it. A playlist Spotify no
 * longer has is forgotten, so the save creates a new one without a warning.
 * If Spotify will not say, this throws: no warning about a playlist we cannot
 * see, and no second playlist.
 */
async function findExistingPlaylist(
  client: SpotifyClient,
  userId: string,
  artistId: string,
): Promise<SpotifyPlaylistRef | null> {
  const state = await findPlaylistState(userId, artistId);

  if (!state) {
    return null;
  }

  if (state.kind === "busy") throw new SaveInProgressError();
  if (state.kind === "recover") {
    // Older claims have no marker. Neither age nor a matching title proves
    // which playlist is ours, or that the previous POST never succeeded.
    if (!state.creationToken) throw new PlaylistRecoveryError();
    const playlist = await client.findPendingPlaylist(state.creationToken);
    if (!playlist) throw new PlaylistRecoveryError();

    await rememberCreatedPlaylist({
      userId,
      artistId,
      playlistId: playlist.id,
      creationToken: state.creationToken,
      writeLockToken: null,
    });
    await client.setPlaylistDescription(playlist.id);
    return playlist;
  }

  const { playlistId } = state;
  const playlist = await client.findPlaylist(playlistId);

  if (playlist) {
    return playlist;
  }

  await forgetPlaylist({ userId, artistId, playlistId });
  return null;
}

// A concurrent save can hand us a playlist we did not look up; fall back to
// the constructed title for it.
function liveTitle(
  existing: SpotifyPlaylistRef | null,
  playlistId: string,
  fallback: string,
): string {
  return existing?.id === playlistId ? existing.name : fallback;
}

async function rememberCreatedPlaylist(
  input: Parameters<typeof rememberPlaylist>[0],
): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      if (await rememberPlaylist(input)) return;
    } catch (error) {
      if (attempt >= REMEMBER_ATTEMPTS) {
        console.error("[artist-playlist] Could not remember playlist", {
          creationToken: input.creationToken,
          playlistId: input.playlistId,
        });
        throw error;
      }

      await delay(REMEMBER_RETRY_DELAY_MS * attempt);
      continue;
    }
    throw new SaveInProgressError();
  }
}

// Stops the write the moment another save has taken the lease over, so two
// saves never both write the same playlist.
async function renewWriteLock(
  key: { userId: string; artistId: string; playlistId: string },
  token: string,
): Promise<void> {
  if (!(await renewPlaylistWriteLock(key, token))) {
    throw new SaveInProgressError();
  }
}

async function writePlaylistTracks(
  client: SpotifyClient,
  playlistId: string,
  trackIds: string[],
  beforeEachWrite: () => Promise<void>,
  onWritten?: (written: number) => void,
): Promise<void> {
  const uris = trackIds.map((id) => `spotify:track:${id}`);
  const [first, ...rest] = chunk(uris, PLAYLIST_WRITE_CHUNK);

  if (!first) {
    return;
  }

  await beforeEachWrite();
  await client.replacePlaylistItems(playlistId, first);
  onWritten?.(1);

  let written = 1;
  for (const part of rest) {
    await beforeEachWrite();
    await client.appendPlaylistItems(playlistId, part);
    written += 1;
    onWritten?.(written);
  }
}

async function playlistCover(
  client: SpotifyClient,
  playlistId: string,
  releases: Release[],
  firstTrackId: string | undefined,
): Promise<string | null> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const coverUrl = await client.getPlaylistCoverUrl(playlistId);
      if (coverUrl) {
        return coverUrl;
      }
    } catch {
      break;
    }

    if (attempt < 2) {
      await delay(300);
    }
  }

  return releaseCover(releases, firstTrackId);
}

function releaseCover(
  releases: Release[],
  trackId: string | undefined,
): string | null {
  if (!trackId) {
    return null;
  }

  const release = releases.find((item) =>
    item.tracks.some((track) => track.id === trackId),
  );
  return release?.imageUrl ?? null;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];

  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }

  return chunks;
}
