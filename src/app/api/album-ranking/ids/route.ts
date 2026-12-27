import { loadRanking } from "@/lib/album-ranking/ranking";
import { rankingStore } from "@/lib/album-ranking/repository";
import { SessionDeadError } from "@/lib/auth/errors";
import { getSession } from "@/lib/auth/session";
import { apiRoute } from "@/lib/http/api-route";

export const GET = apiRoute(async () => {
  const session = await getSession();
  if (!session) {
    throw new SessionDeadError();
  }

  const ranking = await loadRanking(rankingStore, session.user.id);
  return { albumIds: ranking.map((entry) => entry.albumId) };
});
