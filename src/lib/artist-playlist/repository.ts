import "server-only";

import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { artistPlaylist } from "@/db/schema";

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
}): Promise<void> {
  await db
    .update(artistPlaylist)
    .set({ playlistId: input.playlistId })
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
