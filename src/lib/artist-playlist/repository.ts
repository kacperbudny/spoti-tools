import "server-only";

import { and, eq, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { artistPlaylist } from "@/db/schema";

// A lease is renewed before every chunk, so it only goes stale when its save
// died. Long enough to outlast one slow Spotify request.
const WRITE_LEASE_MINUTES = 5;

export type PlaylistClaim =
  | { kind: "claimed" }
  | { kind: "remembered"; playlistId: string }
  | { kind: "busy" };

export async function findRememberedPlaylistId(
  userId: string,
  artistId: string,
): Promise<string | null> {
  const rows = await db
    .select({ playlistId: artistPlaylist.playlistId })
    .from(artistPlaylist)
    .where(
      and(
        eq(artistPlaylist.userId, userId),
        eq(artistPlaylist.artistId, artistId),
      ),
    )
    .limit(1);

  return rows[0]?.playlistId ?? null;
}

/**
 * Atomically claims the right to create the Spotify playlist for this
 * user/artist. The primary key guarantees only one concurrent save wins; a
 * claim that was never completed (crashed save) can be taken over once stale.
 */
export async function claimPlaylistCreation(
  userId: string,
  artistId: string,
): Promise<PlaylistClaim> {
  const claimed = await db
    .insert(artistPlaylist)
    .values({ userId, artistId, playlistId: null })
    .onConflictDoUpdate({
      target: [artistPlaylist.userId, artistPlaylist.artistId],
      set: { createdAt: sql`now()` },
      setWhere: and(
        isNull(artistPlaylist.playlistId),
        sql`${artistPlaylist.createdAt} < now() - interval '2 minutes'`,
      ),
    })
    .returning({ artistId: artistPlaylist.artistId });

  if (claimed.length > 0) {
    return { kind: "claimed" };
  }

  const playlistId = await findRememberedPlaylistId(userId, artistId);

  return playlistId ? { kind: "remembered", playlistId } : { kind: "busy" };
}

export async function rememberPlaylist(input: {
  userId: string;
  artistId: string;
  playlistId: string;
  writeLockToken: string;
}): Promise<void> {
  await db
    .update(artistPlaylist)
    // The save that just created the playlist is still filling it, so it
    // holds the write lock from the first moment the playlist is remembered.
    .set({
      playlistId: input.playlistId,
      writeLockedAt: sql`now()`,
      writeLockToken: input.writeLockToken,
    })
    .where(
      and(
        eq(artistPlaylist.userId, input.userId),
        eq(artistPlaylist.artistId, input.artistId),
        isNull(artistPlaylist.playlistId),
      ),
    );
}

export async function releasePlaylistClaim(
  userId: string,
  artistId: string,
): Promise<void> {
  await db
    .delete(artistPlaylist)
    .where(
      and(
        eq(artistPlaylist.userId, userId),
        eq(artistPlaylist.artistId, artistId),
        isNull(artistPlaylist.playlistId),
      ),
    );
}

/**
 * Forgets a remembered playlist that Spotify no longer has. Guarded by the
 * playlist id so it never drops a row a concurrent save has since replaced.
 */
export async function forgetPlaylist(input: {
  userId: string;
  artistId: string;
  playlistId: string;
}): Promise<void> {
  await db
    .delete(artistPlaylist)
    .where(
      and(
        eq(artistPlaylist.userId, input.userId),
        eq(artistPlaylist.artistId, input.artistId),
        eq(artistPlaylist.playlistId, input.playlistId),
      ),
    );
}

type PlaylistKey = { userId: string; artistId: string; playlistId: string };

/**
 * Takes the lease that serializes writes to one playlist's Tracks and returns
 * the token that proves ownership, or null while another save holds it. A
 * lease that was never released (crashed save) can be taken over once stale.
 */
export async function acquirePlaylistWriteLock(
  key: PlaylistKey,
): Promise<string | null> {
  const token = crypto.randomUUID();
  const acquired = await db
    .update(artistPlaylist)
    .set({ writeLockedAt: sql`now()`, writeLockToken: token })
    .where(
      and(
        playlistRow(key),
        or(
          isNull(artistPlaylist.writeLockedAt),
          sql`${artistPlaylist.writeLockedAt} < now() - interval '${sql.raw(String(WRITE_LEASE_MINUTES))} minutes'`,
        ),
      ),
    )
    .returning({ artistId: artistPlaylist.artistId });

  return acquired.length > 0 ? token : null;
}

/**
 * Extends the lease while its owner is still writing. Returns false once the
 * lease is no longer this token's: the owner must stop writing.
 */
export async function renewPlaylistWriteLock(
  key: PlaylistKey,
  token: string,
): Promise<boolean> {
  const renewed = await db
    .update(artistPlaylist)
    .set({ writeLockedAt: sql`now()` })
    .where(and(playlistRow(key), eq(artistPlaylist.writeLockToken, token)))
    .returning({ artistId: artistPlaylist.artistId });

  return renewed.length > 0;
}

/** Releases the lease only if this token still owns it. */
export async function releasePlaylistWriteLock(
  key: PlaylistKey,
  token: string,
): Promise<void> {
  await db
    .update(artistPlaylist)
    .set({ writeLockedAt: null, writeLockToken: null })
    .where(and(playlistRow(key), eq(artistPlaylist.writeLockToken, token)));
}

function playlistRow(key: PlaylistKey) {
  return and(
    eq(artistPlaylist.userId, key.userId),
    eq(artistPlaylist.artistId, key.artistId),
    eq(artistPlaylist.playlistId, key.playlistId),
  );
}
