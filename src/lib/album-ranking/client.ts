import { HTTPError } from "ky";
import * as z from "zod";
import { SessionDeadError } from "@/lib/auth/errors";
import { http } from "@/lib/http/ky";
import { albumSchema } from "@/lib/random-album/album";
import { albumTypeSchema } from "@/lib/random-album/album-types";

export class AlbumRankingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AlbumRankingError";
  }
}

export type RankedPageResponse = z.infer<typeof rankedPageResponseSchema>;
export type RankingIdsResponse = z.infer<typeof rankingIdsResponseSchema>;
export type LibraryPageResponse = z.infer<typeof libraryPageResponseSchema>;
export type HeldReleaseResponse = z.infer<typeof heldReleaseResponseSchema>;
export type SearchReleasesResponse = z.infer<
  typeof searchReleasesResponseSchema
>;

export async function fetchRankedPage(
  page: number,
): Promise<RankedPageResponse> {
  return rankingRequest(
    () => http.get("/api/album-ranking", { searchParams: { page } }).json(),
    rankedPageResponseSchema,
  );
}

export async function fetchRankingIds(): Promise<RankingIdsResponse> {
  return rankingRequest(
    () => http.get("/api/album-ranking/ids").json(),
    rankingIdsResponseSchema,
  );
}

export async function fetchLibraryPage(
  offset: number,
): Promise<LibraryPageResponse> {
  return rankingRequest(
    () =>
      http
        .get("/api/album-ranking/library-page", { searchParams: { offset } })
        .json(),
    libraryPageResponseSchema,
  );
}

export async function fetchHeldRelease(
  albumId: string,
): Promise<HeldReleaseResponse> {
  return rankingRequest(
    () =>
      http
        .get("/api/album-ranking/album", { searchParams: { id: albumId } })
        .json(),
    heldReleaseResponseSchema,
  );
}

export async function searchReleases(
  query: string,
): Promise<SearchReleasesResponse> {
  return rankingRequest(
    () =>
      http
        .get("/api/album-ranking/search", { searchParams: { q: query } })
        .json(),
    searchReleasesResponseSchema,
  );
}

export async function resolvePastedRelease(
  input: string,
): Promise<HeldReleaseResponse> {
  return rankingRequest(
    () =>
      http
        .get("/api/album-ranking/resolve", { searchParams: { input } })
        .json(),
    heldReleaseResponseSchema,
  );
}

export async function unrankRelease(albumId: string): Promise<void> {
  await rankingMutation(() =>
    http.post("/api/album-ranking/unrank", {
      json: { albumId },
    }),
  );
}

export async function placeRelease(
  albumId: string,
  position: number,
): Promise<void> {
  await rankingMutation(() =>
    http.post("/api/album-ranking/place", {
      json: { albumId, position },
    }),
  );
}

const rankedSlotSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("available"),
    rank: z.number(),
    albumId: z.string(),
    title: z.string(),
    artists: z.array(z.string()),
    year: z.number().nullable(),
    type: albumTypeSchema,
    coverUrl: z.string().optional(),
    listenUrl: z.string(),
    inLibrary: z.boolean(),
  }),
  z.object({
    kind: z.literal("unavailable"),
    rank: z.number(),
    albumId: z.string(),
    listenUrl: z.string().nullable(),
    inLibrary: z.boolean(),
  }),
]);

const rankedPageResponseSchema = z.object({
  slots: z.array(rankedSlotSchema),
  page: z.number(),
  pageCount: z.number(),
  total: z.number(),
});

const rankingIdsResponseSchema = z.object({
  albumIds: z.array(z.string()),
});

const libraryPageResponseSchema = z.object({
  albums: z.array(albumSchema),
  nextOffset: z.number().nullable(),
});

const heldReleaseResponseSchema = z.object({
  albumId: z.string(),
  title: z.string(),
  artists: z.array(z.string()),
  coverUrl: z.string().optional(),
  listenUrl: z.string(),
  rank: z.number().nullable(),
  year: z.number().nullable(),
  type: albumTypeSchema,
  inLibrary: z.boolean(),
});

const searchReleasesResponseSchema = z.object({
  hits: z.array(heldReleaseResponseSchema),
});

const rankingErrorSchema = z.object({
  message: z.string(),
});

async function rankingRequest<T>(
  send: () => Promise<unknown>,
  schema: z.ZodType<T>,
): Promise<T> {
  try {
    const body: unknown = await send();
    return schema.parse(body);
  } catch (error) {
    throw rankingFailure(error);
  }
}

async function rankingMutation(send: () => Promise<unknown>): Promise<void> {
  try {
    await send();
  } catch (error) {
    throw rankingFailure(error);
  }
}

function rankingFailure(error: unknown): unknown {
  if (error instanceof HTTPError) {
    if (error.response.status === 401) {
      return new SessionDeadError();
    }

    return new AlbumRankingError(rankingErrorMessage(error));
  }

  if (error instanceof z.ZodError) {
    return new AlbumRankingError("Spotify failed. Try again.");
  }

  return error;
}

function rankingErrorMessage(error: HTTPError): string {
  try {
    return rankingErrorSchema.parse(error.data).message;
  } catch {
    return "Spotify failed. Try again.";
  }
}
