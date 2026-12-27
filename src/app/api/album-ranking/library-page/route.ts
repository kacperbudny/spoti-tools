import * as z from "zod";
import { spotifyLibrarySource } from "@/lib/album-ranking/spotify-source";
import { SessionDeadError } from "@/lib/auth/errors";
import { getSession, getSpotifyAccessToken } from "@/lib/auth/session";
import { apiRoute } from "@/lib/http/api-route";
import { SpotifyClient } from "@/lib/spotify/client";

const libraryPageQuerySchema = z.object({
  offset: z.coerce
    .number({ error: "Choose a library page." })
    .int("Choose a library page.")
    .min(0, "Choose a library page.")
    .optional()
    .default(0),
});

export const GET = apiRoute(
  async ({ query }) => {
    const session = await getSession();
    if (!session) {
      throw new SessionDeadError();
    }

    const accessToken = await getSpotifyAccessToken();
    return spotifyLibrarySource(
      new SpotifyClient(accessToken),
    ).getSavedAlbumsPage(query.offset);
  },
  { query: libraryPageQuerySchema },
);
