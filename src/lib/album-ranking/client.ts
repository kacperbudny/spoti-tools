import { HTTPError } from "ky";
import * as z from "zod";
import {
  type RankedPageResponse,
  rankedPageResponseSchema,
} from "@/lib/album-ranking/ranked-page-response";
import { SessionDeadError } from "@/lib/auth/errors";
import { http } from "@/lib/http/ky";

const rankingErrorSchema = z.object({
  message: z.string(),
});

export class AlbumRankingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AlbumRankingError";
  }
}

export async function fetchRankedPage(
  page: number,
): Promise<RankedPageResponse> {
  return rankingRequest(() =>
    http.get("/api/album-ranking", { searchParams: { page } }).json(),
  );
}

export async function unrankRelease(albumId: string): Promise<void> {
  await rankingMutation(() =>
    http.post("/api/album-ranking/unrank", {
      json: { albumId },
    }),
  );
}

async function rankingRequest(
  send: () => Promise<unknown>,
): Promise<RankedPageResponse> {
  try {
    const body: unknown = await send();
    return rankedPageResponseSchema.parse(body);
  } catch (error) {
    throw await rankingFailure(error);
  }
}

async function rankingMutation(send: () => Promise<unknown>): Promise<void> {
  try {
    await send();
  } catch (error) {
    throw await rankingFailure(error);
  }
}

async function rankingFailure(error: unknown): Promise<unknown> {
  if (error instanceof HTTPError) {
    if (error.response.status === 401) {
      return new SessionDeadError();
    }

    return new AlbumRankingError(await rankingErrorMessage(error));
  }

  if (error instanceof z.ZodError) {
    return new AlbumRankingError("Spotify failed. Try again.");
  }

  return error;
}

async function rankingErrorMessage(error: HTTPError): Promise<string> {
  try {
    const payload: unknown = await error.response.json();
    return rankingErrorSchema.parse(payload).message;
  } catch {
    return "Spotify failed. Try again.";
  }
}
