import {
  rankedPageQuerySchema,
  unrankRequestSchema,
} from "@/lib/album-ranking/ranked-page-response";
import { rankedPage, unrank } from "@/lib/album-ranking/ranking";
import { rankingStore } from "@/lib/album-ranking/repository";
import { spotifyRankingSource } from "@/lib/album-ranking/spotify-source";
import { SessionDeadError } from "@/lib/auth/errors";
import { getSession, getSpotifyAccessToken } from "@/lib/auth/session";
import { apiRoute } from "@/lib/http/api-route";
import { SpotifyClient } from "@/lib/spotify/client";

export const POST = apiRoute(
  async ({ body, query }) => {
    const session = await getSession();
    if (!session) {
      throw new SessionDeadError();
    }

    await unrank(rankingStore, session.user.id, body.albumId);

    const accessToken = await getSpotifyAccessToken();
    return rankedPage(
      rankingStore,
      spotifyRankingSource(new SpotifyClient(accessToken)),
      session.user.id,
      query.page,
    );
  },
  { body: unrankRequestSchema, query: rankedPageQuerySchema },
);
