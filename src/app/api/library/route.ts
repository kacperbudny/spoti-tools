import { SessionDeadError } from "@/lib/auth/errors";
import { getSpotifyAccessToken } from "@/lib/auth/session";
import { encodeStreamEvent } from "@/lib/http/stream";
import {
  SpotifyClient,
  SpotifyClientError,
  spotifyClientMessage,
} from "@/lib/spotify/client";
import { loadSpotifyLibrary } from "@/lib/spotify/load-spotify-library";

export async function GET() {
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        const accessToken = await getSpotifyAccessToken();
        const library = await loadSpotifyLibrary(
          new SpotifyClient(accessToken),
          (loaded, total) => {
            controller.enqueue(
              encodeStreamEvent({ type: "progress", loaded, total }),
            );
          },
        );

        controller.enqueue(
          encodeStreamEvent({
            type: "complete",
            library,
          }),
        );
      } catch (error) {
        if (error instanceof SessionDeadError) {
          controller.enqueue(encodeStreamEvent({ type: "session-dead" }));
        } else if (error instanceof SpotifyClientError) {
          controller.enqueue(
            encodeStreamEvent({
              type: "error",
              reason: "source-unavailable",
              message: spotifyClientMessage(error),
            }),
          );
        } else {
          throw error;
        }
      }

      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson",
      "Cache-Control": "private, no-store",
    },
  });
}
