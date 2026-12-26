import { rankedPageQuerySchema } from "@/lib/album-ranking/ranked-page-response";
import { rankedPage } from "@/lib/album-ranking/ranking";
import { rankingStore } from "@/lib/album-ranking/repository";
import { spotifyRankingSource } from "@/lib/album-ranking/spotify-source";
import { SessionDeadError } from "@/lib/auth/errors";
import { getSession, getSpotifyAccessToken } from "@/lib/auth/session";
import { apiRoute } from "@/lib/http/api-route";
import { SpotifyClient } from "@/lib/spotify/client";

export const GET = apiRoute(
  async ({ query }) => {
    const session = await getSession();
    if (!session) {
      throw new SessionDeadError();
    }

    const accessToken = await getSpotifyAccessToken();
    return rankedPage(
      rankingStore,
      spotifyRankingSource(new SpotifyClient(accessToken)),
      session.user.id,
      query.page,
    );
  },
  { query: rankedPageQuerySchema },
);
