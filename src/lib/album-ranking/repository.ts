import "server-only";

import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { ranking } from "@/db/schema";
import {
  RankingConflictError,
  type RankingEntry,
  type RankingStore,
} from "@/lib/album-ranking/ranking";

export const rankingStore: RankingStore = {
  load: loadRankingRows,
  replace: replaceRankingRows,
};

async function loadRankingRows(userId: string): Promise<RankingEntry[]> {
  return db
    .select({
      albumId: ranking.albumId,
      position: ranking.position,
    })
    .from(ranking)
    .where(eq(ranking.userId, userId))
    .orderBy(asc(ranking.position));
}

async function replaceRankingRows(
  userId: string,
  albumIds: string[],
  expectedAlbumIds: string[],
): Promise<void> {
  try {
    const written = await writeRankingRows(userId, albumIds, expectedAlbumIds);
    if (!sameAlbumIds(written, albumIds)) {
      throw new RankingConflictError();
    }
  } catch (error) {
    if (error instanceof RankingConflictError) {
      throw error;
    }
    if (isUniqueViolation(error)) {
      throw new RankingConflictError();
    }
    throw error;
  }
}

async function writeRankingRows(
  userId: string,
  albumIds: string[],
  expectedAlbumIds: string[],
): Promise<RankingEntry[]> {
  const deleteMatchingRows = db
    .delete(ranking)
    .where(
      and(eq(ranking.userId, userId), rankingMatches(userId, expectedAlbumIds)),
    );
  const loadWrittenRows = db
    .select({
      albumId: ranking.albumId,
      position: ranking.position,
    })
    .from(ranking)
    .where(eq(ranking.userId, userId))
    .orderBy(asc(ranking.position));

  if (albumIds.length === 0) {
    const [, written] = await db.batch([deleteMatchingRows, loadWrittenRows]);
    return written;
  }

  const [, , written] = await db.batch([
    deleteMatchingRows,
    insertRemainingRows(userId, albumIds),
    loadWrittenRows,
  ]);
  return written;
}

function insertRemainingRows(userId: string, albumIds: string[]) {
  return db.execute(sql`
    INSERT INTO ${ranking} (user_id, album_id, position)
    SELECT ${userId}, remaining.album_id, remaining.position
    FROM (
      VALUES ${sql.join(
        albumIds.map(
          (albumId, index) => sql`(${albumId}, ${index + 1}::integer)`,
        ),
        sql`, `,
      )}
    ) AS remaining(album_id, position)
    WHERE NOT EXISTS (
      SELECT 1 FROM ${ranking} WHERE ${ranking.userId} = ${userId}
    )
  `);
}

function rankingMatches(userId: string, expectedAlbumIds: string[]) {
  if (expectedAlbumIds.length === 0) {
    return sql`NOT EXISTS (
      SELECT 1 FROM ${ranking} AS current_ranking
      WHERE current_ranking.user_id = ${userId}
    )`;
  }

  return sql`(
    SELECT count(*) FROM ${ranking} AS current_ranking
    WHERE current_ranking.user_id = ${userId}
  ) = ${expectedAlbumIds.length}
  AND NOT EXISTS (
    SELECT 1
    FROM (
      VALUES ${sql.join(
        expectedAlbumIds.map(
          (albumId, index) => sql`(${index + 1}::integer, ${albumId})`,
        ),
        sql`, `,
      )}
    ) AS expected(position, album_id)
    WHERE NOT EXISTS (
      SELECT 1
      FROM ${ranking} AS current_ranking
      WHERE current_ranking.user_id = ${userId}
        AND current_ranking.position = expected.position
        AND current_ranking.album_id = expected.album_id
    )
  )`;
}

function sameAlbumIds(entries: RankingEntry[], albumIds: string[]): boolean {
  return (
    entries.length === albumIds.length &&
    entries.every((entry, index) => entry.albumId === albumIds[index])
  );
}

function isUniqueViolation(error: unknown): boolean {
  let current: unknown = error;

  while (current && typeof current === "object") {
    if ("code" in current && current.code === "23505") {
      return true;
    }
    current = "cause" in current ? current.cause : undefined;
  }

  return false;
}
