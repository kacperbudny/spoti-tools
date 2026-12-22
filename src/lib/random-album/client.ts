import { HTTPError } from "ky";
import { SessionDeadError } from "@/lib/auth/errors";
import { http } from "@/lib/http/ky";
import { readStreamEvents } from "@/lib/http/stream";
import type { Album } from "@/lib/random-album/album";
import { libraryStreamEventSchema } from "@/lib/random-album/library-stream";

export class LibraryLoadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LibraryLoadError";
  }
}

export async function fetchSpotifyLibrary(
  onProgress?: (loaded: number, total: number) => void,
): Promise<Album[]> {
  let response: Response;

  try {
    response = await http.get("/api/library");
  } catch (error) {
    if (error instanceof HTTPError) {
      throw new LibraryLoadError("Could not load the library. Try again.");
    }

    throw error;
  }

  if (!response.body) {
    throw new LibraryLoadError("Spotify failed. Try again.");
  }

  for await (const event of readStreamEvents(
    response.body,
    libraryStreamEventSchema,
    () => new LibraryLoadError("Spotify failed. Try again."),
  )) {
    switch (event.type) {
      case "progress":
        onProgress?.(event.loaded, event.total);
        break;
      case "complete":
        return event.library;
      case "error":
        throw new LibraryLoadError(event.message);
      case "session-dead":
        throw new SessionDeadError();
    }
  }

  throw new LibraryLoadError("Spotify failed. Try again.");
}
