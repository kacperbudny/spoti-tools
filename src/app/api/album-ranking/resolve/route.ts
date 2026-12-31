import * as z from "zod";
import {
  InvalidAlbumPasteError,
  resolveRelease,
} from "@/lib/album-ranking/ranking";
import { rankingStore } from "@/lib/album-ranking/repository";
import { spotifyReleaseSource } from "@/lib/album-ranking/spotify-source";
import { SessionDeadError } from "@/lib/auth/errors";
import { getSession, getSpotifyAccessToken } from "@/lib/auth/session";
import { apiRoute } from "@/lib/http/api-route";
import { SpotifyClient } from "@/lib/spotify/client";

const resolveQuerySchema = z.object({
  input: z
    .string({ error: "Paste a Spotify album link, URI, or ID." })
    .trim()
    .min(1, "Paste a Spotify album link, URI, or ID."),
});

export const GET = apiRoute(
  async ({ query }) => {
    const session = await getSession();
    if (!session) {
      throw new SessionDeadError();
    }

    const accessToken = await getSpotifyAccessToken();
    return resolveRelease(
      rankingStore,
      spotifyReleaseSource(new SpotifyClient(accessToken)),
      session.user.id,
      query.input,
    );
  },
  {
    query: resolveQuerySchema,
    mapError: (error) => {
      if (error instanceof InvalidAlbumPasteError) {
        return Response.json(
          { message: error.message },
          {
            status: 400,
            headers: { "Cache-Control": "private, no-store" },
          },
        );
      }

      return undefined;
    },
  },
);
