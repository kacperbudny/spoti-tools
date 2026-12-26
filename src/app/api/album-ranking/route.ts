import * as z from "zod";
import { rankedPage } from "@/lib/album-ranking/ranking";
import { rankingStore } from "@/lib/album-ranking/repository";
import { spotifyRankingSource } from "@/lib/album-ranking/spotify-source";
import { SessionDeadError } from "@/lib/auth/errors";
import { getSession, getSpotifyAccessToken } from "@/lib/auth/session";
import { apiRoute } from "@/lib/http/api-route";
import { SpotifyClient } from "@/lib/spotify/client";

const rankedPageQuerySchema = z.object({
  page: z.coerce
    .number({ error: "Choose a ranking page." })
    .int("Choose a ranking page.")
    .min(1, "Choose a ranking page.")
    .optional()
    .default(1),
});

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
