import * as z from "zod";
import { searchReleases } from "@/lib/album-ranking/ranking";
import { rankingStore } from "@/lib/album-ranking/repository";
import { spotifyReleaseSource } from "@/lib/album-ranking/spotify-source";
import { SessionDeadError } from "@/lib/auth/errors";
import { getSession, getSpotifyAccessToken } from "@/lib/auth/session";
import { apiRoute } from "@/lib/http/api-route";
import { SpotifyClient } from "@/lib/spotify/client";

const searchQuerySchema = z.object({
  q: z
    .string({ error: "Enter an album to search for." })
    .trim()
    .min(1, "Enter an album to search for."),
});

export const GET = apiRoute(
  async ({ query }) => {
    const session = await getSession();
    if (!session) {
      throw new SessionDeadError();
    }

    const accessToken = await getSpotifyAccessToken();
    const hits = await searchReleases(
      rankingStore,
      spotifyReleaseSource(new SpotifyClient(accessToken)),
      session.user.id,
      query.q,
    );

    return { hits };
  },
  { query: searchQuerySchema },
);
