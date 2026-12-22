import "server-only";

import { and, eq, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { artistPlaylist } from "@/db/schema";

// A lease is renewed before every chunk, so it only goes stale when its save
// died. Long enough to outlast one slow Spotify request.
const WRITE_LEASE_MINUTES = 5;

export type PlaylistState =
  | { kind: "remembered"; playlistId: string }
  | { kind: "recover"; creationToken: string | null }
  | { kind: "busy" };

export async function findPlaylistState(
  userId: string,
  artistId: string,
): Promise<PlaylistState | null> {
  const [row] = await db
    .select({
      playlistId: artistPlaylist.playlistId,
      creationToken: artistPlaylist.writeLockToken,
      stale: sql<boolean>`${artistPlaylist.createdAt} < now() - interval '2 minutes'`,
    })
    .from(artistPlaylist)
    .where(
      and(
        eq(artistPlaylist.userId, userId),
        eq(artistPlaylist.artistId, artistId),
      ),
    )
    .limit(1);

  if (!row) return null;
  if (row.playlistId) return { kind: "remembered", playlistId: row.playlistId };
  if (!row.stale) return { kind: "busy" };
  return { kind: "recover", creationToken: row.creationToken };
}

/**
 * Age permits reconciliation, never another create. Spotify may have accepted
 * the POST even if no subsequent database write succeeded.
 */
export async function claimPlaylistCreation(
  userId: string,
  artistId: string,
  creationToken: string,
): Promise<
  | { kind: "claimed" }
  | { kind: "remembered"; playlistId: string }
  | { kind: "busy" }
> {
  const claimed = await db
    .insert(artistPlaylist)
    .values({
      userId,
      artistId,
      playlistId: null,
      writeLockToken: creationToken,
    })
    .onConflictDoNothing()
    .returning({ artistId: artistPlaylist.artistId });

  if (claimed.length > 0) {
    return { kind: "claimed" };
  }

  const state = await findPlaylistState(userId, artistId);
  return state?.kind === "remembered" ? state : { kind: "busy" };
}

export async function rememberPlaylist(input: {
  userId: string;
  artistId: string;
  playlistId: string;
  creationToken: string;
  writeLockToken: string | null;
}): Promise<boolean> {
  const updated = await db
    .update(artistPlaylist)
    // Creation takes the write lease immediately. Recovery only restores the
    // mapping; a rewrite still needs confirmation and its own lease.
    .set({
      playlistId: input.playlistId,
      writeLockedAt: input.writeLockToken ? sql`now()` : null,
      writeLockToken: input.writeLockToken,
    })
    .where(
      or(
        pendingCreation(input.userId, input.artistId, input.creationToken),
        // A retry after a lost database response may already own the lease.
        input.writeLockToken
          ? and(
              playlistRow(input),
              eq(artistPlaylist.writeLockToken, input.writeLockToken),
            )
          : undefined,
      ),
    )
    .returning({ artistId: artistPlaylist.artistId });
  return updated.length > 0;
}

export async function releasePlaylistClaim(
  userId: string,
  artistId: string,
  creationToken: string,
): Promise<void> {
  await db
    .delete(artistPlaylist)
    .where(pendingCreation(userId, artistId, creationToken));
}

function pendingCreation(
  userId: string,
  artistId: string,
  creationToken: string,
) {
  return and(
    eq(artistPlaylist.userId, userId),
    eq(artistPlaylist.artistId, artistId),
    isNull(artistPlaylist.playlistId),
    eq(artistPlaylist.writeLockToken, creationToken),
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
