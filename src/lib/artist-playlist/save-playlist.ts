import "server-only";

import { loadArtistDiscography } from "@/lib/artist-playlist/load-discography";
import { planArtistPlaylist } from "@/lib/artist-playlist/plan-artist-playlist";
import type { Release } from "@/lib/artist-playlist/release";
import type { ReleaseGroupSelection } from "@/lib/artist-playlist/release-groups";
import {
  claimPlaylistCreation,
  findRememberedPlaylistId,
  releasePlaylistClaim,
  rememberPlaylist,
} from "@/lib/artist-playlist/repository";
import type { SavePlaylistResponse } from "@/lib/artist-playlist/save-playlist-response";
import {
  type SaveProgress,
  toSaveProgress,
} from "@/lib/artist-playlist/save-progress";
import { SessionDeadError } from "@/lib/auth/errors";
import { getSession, getSpotifyAccessToken } from "@/lib/auth/session";
import { SpotifyClient } from "@/lib/spotify/client";

const PLAYLIST_WRITE_CHUNK = 100;
const REMEMBER_ATTEMPTS = 3;
const REMEMBER_RETRY_DELAY_MS = 300;

export class SaveInProgressError extends Error {
  constructor() {
    super("A playlist for this artist is already being created");
    this.name = "SaveInProgressError";
  }
}

export async function saveArtistPlaylist(
  input: {
    artistId: string;
    artistName: string;
    selection: ReleaseGroupSelection;
  },
  onProgress?: (progress: SaveProgress) => void,
): Promise<SavePlaylistResponse> {
  const session = await getSession();

  if (!session) {
    throw new SessionDeadError();
  }

  const accessToken = await getSpotifyAccessToken();
  const client = new SpotifyClient(accessToken);
  const [rememberedPlaylistId, releases] = await Promise.all([
    findRememberedPlaylistId(session.user.id, input.artistId),
    loadArtistDiscography(client, input.artistId, input.selection, (update) => {
      onProgress?.(toSaveProgress(update.stage, update.loaded, update.total));
    }),
  ]);
  let plan = planArtistPlaylist({
    artistId: input.artistId,
    artistName: input.artistName,
    releases,
    selection: input.selection,
    rememberedPlaylistId,
  });

  if (plan.kind === "create") {
    const claim = await claimPlaylistCreation(session.user.id, input.artistId);

    if (claim.kind === "busy") {
      throw new SaveInProgressError();
    }

    if (claim.kind === "remembered") {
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

  if (plan.kind === "rewrite") {
    await client.setPlaylistDescription(plan.playlistId);
    await client.makePlaylistPrivate(plan.playlistId, plan.title);
    return {
      kind: "rewrite",
      url: `https://open.spotify.com/playlist/${plan.playlistId}`,
    };
  }

  const writeSteps = Math.ceil(plan.trackIds.length / PLAYLIST_WRITE_CHUNK) + 2;
  onProgress?.(toSaveProgress("playlist", 0, writeSteps));
  let created: Awaited<ReturnType<SpotifyClient["createPrivatePlaylist"]>>;
  try {
    created = await client.createPrivatePlaylist(plan.title);
  } catch (error) {
    // Nothing exists on Spotify yet, so the claim can be given back.
    await releasePlaylistClaim(session.user.id, input.artistId).catch(
      () => undefined,
    );
    throw error;
  }
  // The playlist now exists. Keep the claim even if persisting fails, so a
  // retry can't create a duplicate while this one is untracked.
  await rememberCreatedPlaylist({
    userId: session.user.id,
    artistId: input.artistId,
    playlistId: created.id,
  });
  await client.setPlaylistDescription(created.id);
  onProgress?.(toSaveProgress("playlist", 1, writeSteps));
  await writePlaylistTracks(client, created.id, plan.trackIds, (written) => {
    onProgress?.(toSaveProgress("playlist", written + 1, writeSteps));
  });
  await client.makePlaylistPrivate(created.id, plan.title);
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

async function rememberCreatedPlaylist(input: {
  userId: string;
  artistId: string;
  playlistId: string;
}): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await rememberPlaylist(input);
      return;
    } catch (error) {
      if (attempt >= REMEMBER_ATTEMPTS) {
        throw error;
      }

      await delay(REMEMBER_RETRY_DELAY_MS * attempt);
    }
  }
}

async function writePlaylistTracks(
  client: SpotifyClient,
  playlistId: string,
  trackIds: string[],
  onWritten?: (written: number) => void,
): Promise<void> {
  const uris = trackIds.map((id) => `spotify:track:${id}`);
  const [first, ...rest] = chunk(uris, PLAYLIST_WRITE_CHUNK);

  if (!first) {
    return;
  }

  await client.replacePlaylistItems(playlistId, first);
  onWritten?.(1);

  let written = 1;
  for (const part of rest) {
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
