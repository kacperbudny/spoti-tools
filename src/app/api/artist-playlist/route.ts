import * as z from "zod";
import {
  PlaylistRecoveryError,
  SaveInProgressError,
  saveArtistPlaylist,
} from "@/lib/artist-playlist/save-playlist";
import type { SavePlaylistStreamEvent } from "@/lib/artist-playlist/save-playlist-stream";
import { SessionDeadError } from "@/lib/auth/errors";
import { encodeStreamEvent } from "@/lib/http/stream";
import { SpotifyClientError, spotifyClientMessage } from "@/lib/spotify/client";

const savePlaylistRequestSchema = z.object({
  artistId: z.string().trim().min(1),
  artistName: z.string().trim().min(1),
  selection: z.object({
    album: z.boolean(),
    single: z.boolean(),
    compilation: z.boolean(),
    appearances: z.boolean(),
  }),
  replaceConfirmed: z.boolean(),
});

// TODO: maybe this can be unified with other stream routes?
export async function POST(request: Request) {
  const json: unknown = await request.json().catch(() => null);
  const parsed = savePlaylistRequestSchema.safeParse(json);

  if (!parsed.success) {
    return Response.json(
      { message: "Choose an artist and what to include." },
      { status: 400 },
    );
  }

  let open = true;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      // The client may disconnect mid-save. Once it does, stop writing to the
      // stream but let the save finish, so the playlist isn't left half-filled.
      const send = (event: SavePlaylistStreamEvent) => {
        if (!open) {
          return;
        }

        try {
          controller.enqueue(encodeStreamEvent(event));
        } catch {
          open = false;
        }
      };

      try {
        const result = await saveArtistPlaylist(parsed.data, (progress) => {
          send({ type: "progress", ...progress });
        });
        send({ type: "result", result });
      } catch (error) {
        if (error instanceof SessionDeadError) {
          send({ type: "session-dead" });
        } else if (error instanceof PlaylistRecoveryError) {
          send({ type: "error", message: error.message });
        } else if (error instanceof SaveInProgressError) {
          send({
            type: "error",
            message:
              "This artist's playlist is already being saved. Try again in a moment.",
          });
        } else if (error instanceof SpotifyClientError) {
          send({ type: "error", message: spotifyClientMessage(error) });
        } else {
          throw error;
        }
      }

      if (open) {
        try {
          controller.close();
        } catch {
          open = false;
        }
      }
    },
    cancel() {
      open = false;
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson",
      "Cache-Control": "private, no-store",
    },
  });
}
