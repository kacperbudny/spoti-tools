import * as z from "zod";
import {
  PlaylistRecoveryError,
  SaveInProgressError,
  saveArtistPlaylist,
} from "@/lib/artist-playlist/save-playlist";
import { savePlaylistStreamEventSchema } from "@/lib/artist-playlist/save-playlist-stream";
import { apiStreamRoute } from "@/lib/http/api-route";

const invalidSavePlaylistRequest = "Choose an artist and what to include.";

const savePlaylistRequestSchema = z.object(
  {
    artistId: z
      .string({ error: invalidSavePlaylistRequest })
      .trim()
      .min(1, invalidSavePlaylistRequest),
    artistName: z
      .string({ error: invalidSavePlaylistRequest })
      .trim()
      .min(1, invalidSavePlaylistRequest),
    selection: z.object(
      {
        album: z.boolean({ error: invalidSavePlaylistRequest }),
        single: z.boolean({ error: invalidSavePlaylistRequest }),
        compilation: z.boolean({ error: invalidSavePlaylistRequest }),
        appearances: z.boolean({ error: invalidSavePlaylistRequest }),
      },
      { error: invalidSavePlaylistRequest },
    ),
    replaceConfirmed: z.boolean({ error: invalidSavePlaylistRequest }),
  },
  { error: invalidSavePlaylistRequest },
);

export const POST = apiStreamRoute(
  async ({ body, send }) => {
    const result = await saveArtistPlaylist(body, (progress) => {
      send({ type: "progress", ...progress });
    });
    send({ type: "result", result });
  },
  {
    event: savePlaylistStreamEventSchema,
    body: savePlaylistRequestSchema,
    mapError(error) {
      if (error instanceof PlaylistRecoveryError) {
        return { type: "error", message: error.message };
      }

      if (error instanceof SaveInProgressError) {
        return {
          type: "error",
          message:
            "This artist's playlist is already being saved. Try again in a moment.",
        };
      }
    },
  },
);
