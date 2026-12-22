import * as z from "zod";
import { getSpotifyAccessToken } from "@/lib/auth/session";
import { apiRoute } from "@/lib/http/api-route";
import { SpotifyClient } from "@/lib/spotify/client";

const artistSearchQuerySchema = z.object({
  q: z
    .string({ error: "Enter an artist name." })
    .trim()
    .min(1, "Enter an artist name."),
});

export const GET = apiRoute(
  async ({ query }) => {
    const accessToken = await getSpotifyAccessToken();
    const artists = await new SpotifyClient(accessToken).searchArtists(query.q);

    return { artists };
  },
  {
    query: artistSearchQuerySchema,
  },
);
