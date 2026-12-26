import "server-only";

import { asc, eq, sql } from "drizzle-orm";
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
    if (!written.matched || !sameAlbumIds(written.rows, albumIds)) {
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
): Promise<{ matched: boolean; rows: RankingEntry[] }> {
  const deleteMatchingRows = rememberMatchAndDelete(userId, expectedAlbumIds);
  const loadWrittenRows = db
    .select({
      albumId: ranking.albumId,
      position: ranking.position,
    })
    .from(ranking)
    .where(eq(ranking.userId, userId))
    .orderBy(asc(ranking.position));

  if (albumIds.length === 0) {
    const [gate, rows] = await db.batch([deleteMatchingRows, loadWrittenRows]);
    return { matched: rankingReplaceMatched(gate), rows };
  }

  const [gate, , rows] = await db.batch([
    deleteMatchingRows,
    insertRemainingRows(userId, albumIds),
    loadWrittenRows,
  ]);
  return { matched: rankingReplaceMatched(gate), rows };
}

function rememberMatchAndDelete(userId: string, expectedAlbumIds: string[]) {
  return db.execute(sql`
    WITH matched AS (
      SELECT (${rankingMatches(userId, expectedAlbumIds)}) AS ok
    ),
    deleted AS (
      DELETE FROM ${ranking}
      WHERE ${ranking.userId} = ${userId}
        AND (SELECT ok FROM matched)
      RETURNING 1
    )
    SELECT set_config(
      'spoti.ranking_replace_matched',
      (SELECT CASE WHEN ok THEN 'true' ELSE 'false' END FROM matched),
      true
    ) AS matched
    FROM matched
    CROSS JOIN (SELECT count(*) FROM deleted) AS deleted_rows
  `);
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
    WHERE current_setting('spoti.ranking_replace_matched', true) = 'true'
      AND NOT EXISTS (
        SELECT 1 FROM ${ranking} WHERE ${ranking.userId} = ${userId}
      )
  `);
}

function rankingReplaceMatched(gate: unknown): boolean {
  if (!gate || typeof gate !== "object" || !("rows" in gate)) {
    return false;
  }
  if (!Array.isArray(gate.rows)) {
    return false;
  }
  const row = gate.rows[0];
  return (
    !!row &&
    typeof row === "object" &&
    "matched" in row &&
    row.matched === "true"
  );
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
