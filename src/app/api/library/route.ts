import { getSpotifyAccessToken } from "@/lib/auth/session";
import { apiStreamRoute } from "@/lib/http/api-route";
import { libraryStreamEventSchema } from "@/lib/random-album/library-stream";
import {
  SpotifyClient,
  SpotifyClientError,
  spotifyClientMessage,
} from "@/lib/spotify/client";
import { loadSpotifyLibrary } from "@/lib/spotify/load-spotify-library";

export const GET = apiStreamRoute(
  async ({ send }) => {
    const accessToken = await getSpotifyAccessToken();
    const library = await loadSpotifyLibrary(
      new SpotifyClient(accessToken),
      (loaded, total) => {
        send({ type: "progress", loaded, total });
      },
    );

    send({
      type: "complete",
      library,
    });
  },
  {
    event: libraryStreamEventSchema,
    mapError(error) {
      if (error instanceof SpotifyClientError) {
        return {
          type: "error",
          reason: "source-unavailable",
          message: spotifyClientMessage(error),
        };
      }
    },
  },
);
