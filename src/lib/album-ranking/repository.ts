import "server-only";

import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { ranking } from "@/db/schema";
import type { RankingEntry, RankingStore } from "@/lib/album-ranking/ranking";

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
): Promise<void> {
  const deleteRows = db.delete(ranking).where(eq(ranking.userId, userId));

  if (albumIds.length === 0) {
    await deleteRows;
    return;
  }

  await db.batch([
    deleteRows,
    db.insert(ranking).values(
      albumIds.map((albumId, index) => ({
        userId,
        albumId,
        position: index + 1,
      })),
    ),
  ]);
}
