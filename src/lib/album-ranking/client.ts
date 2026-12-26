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

export async function unrankRelease(
  albumId: string,
  page: number,
): Promise<RankedPageResponse> {
  return rankingRequest(() =>
    http
      .post("/api/album-ranking/unrank", {
        json: { albumId },
        searchParams: { page },
      })
      .json(),
  );
}

async function rankingRequest(
  send: () => Promise<unknown>,
): Promise<RankedPageResponse> {
  try {
    const body: unknown = await send();
    return rankedPageResponseSchema.parse(body);
  } catch (error) {
    if (error instanceof HTTPError) {
      if (error.response.status === 401) {
        throw new SessionDeadError();
      }

      throw new AlbumRankingError(await rankingErrorMessage(error));
    }

    if (error instanceof z.ZodError) {
      throw new AlbumRankingError("Spotify failed. Try again.");
    }

    throw error;
  }
}

async function rankingErrorMessage(error: HTTPError): Promise<string> {
  try {
    const payload: unknown = await error.response.json();
    return rankingErrorSchema.parse(payload).message;
  } catch {
    return "Spotify failed. Try again.";
  }
}
