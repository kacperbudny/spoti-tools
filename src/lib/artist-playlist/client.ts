import { HTTPError } from "ky";
import type { ReleaseGroupSelection } from "@/lib/artist-playlist/release-groups";
import type { SavePlaylistResponse } from "@/lib/artist-playlist/save-playlist-response";
import { savePlaylistStreamEventSchema } from "@/lib/artist-playlist/save-playlist-stream";
import type { SaveProgress } from "@/lib/artist-playlist/save-progress";
import { SessionDeadError } from "@/lib/auth/errors";
import { http } from "@/lib/http/ky";
import { readStreamEvents } from "@/lib/http/stream";

export class SavePlaylistError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SavePlaylistError";
  }
}

export async function savePlaylist(
  input: {
    artistId: string;
    artistName: string;
    selection: ReleaseGroupSelection;
    replaceConfirmed: boolean;
  },
  onProgress?: (progress: SaveProgress) => void,
): Promise<SavePlaylistResponse> {
  let response: Awaited<ReturnType<typeof http.post>>;

  try {
    response = await http.post("/api/artist-playlist", {
      json: input,
      timeout: 300_000,
    });
  } catch (error) {
    if (error instanceof HTTPError && error.response.status === 401) {
      throw new SessionDeadError();
    }

    if (error instanceof HTTPError) {
      throw new SavePlaylistError("Spotify failed. Try again.");
    }

    throw error;
  }

  if (!response.body) {
    throw new SavePlaylistError("Spotify failed. Try again.");
  }

  for await (const event of readStreamEvents(
    response.body,
    savePlaylistStreamEventSchema,
    () => new SavePlaylistError("Spotify failed. Try again."),
  )) {
    switch (event.type) {
      case "progress":
        onProgress?.({
          label: event.label,
          percent: event.percent,
          loaded: event.loaded,
          total: event.total,
        });
        break;
      case "result":
        return event.result;
      case "error":
        throw new SavePlaylistError(event.message);
      case "session-dead":
        throw new SessionDeadError();
    }
  }

  throw new SavePlaylistError("Spotify failed. Try again.");
}
