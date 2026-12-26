import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import { HTTPError } from "ky";
import { AlbumRankingError, fetchRankedPage } from "@/lib/album-ranking/client";
import { http } from "@/lib/http/ky";

afterEach(() => {
  mock.restore();
});

describe("Album ranking client", () => {
  test("a failed ranked page request surfaces the API error message", async () => {
    spyOn(http, "get").mockImplementation(() => {
      throw consumedRankingHttpError({
        message: "Spotify is busy. Try again later.",
      });
    });

    await expect(fetchRankedPage(1)).rejects.toEqual(
      new AlbumRankingError("Spotify is busy. Try again later."),
    );
  });
});

function consumedRankingHttpError(body: { message: string }): HTTPError {
  const response = new Response(null, {
    status: 502,
    headers: { "content-type": "application/json" },
  });

  const error = new HTTPError(
    response,
    new Request("http://localhost/api/album-ranking"),
    {} as never,
  );
  error.data = body;
  return error;
}
