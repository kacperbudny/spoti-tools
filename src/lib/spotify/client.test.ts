import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import { HTTPError } from "ky";
import { SessionDeadError } from "@/lib/auth/errors";
import { http } from "@/lib/http/ky";
import {
  SpotifyClient,
  SpotifyClientError,
  SpotifyRateLimitError,
} from "@/lib/spotify/client";

afterEach(() => {
  mock.restore();
});

describe("SpotifyClient", () => {
  test("creates a private playlist with its temporary recovery marker", async () => {
    let body: unknown;
    spyOn(http, "post").mockImplementation((_input, options) => {
      body = options?.json;

      return {
        json: async () => ({
          id: "playlist-1",
          external_urls: {
            spotify: "https://open.spotify.com/playlist/playlist-1",
          },
        }),
      } as unknown as ReturnType<typeof http.post>;
    });

    await new SpotifyClient("token").createPrivatePlaylist(
      "Ada discography",
      "claim-1",
    );

    expect(body).toEqual({
      name: "Ada discography",
      public: false,
      collaborative: false,
      description: "SpotiTools pending: claim-1",
    });
  });

  test("recovers by owner and exact marker across pages, never by title", async () => {
    const playlist = {
      id: "original",
      name: "Ada discography",
      description: "SpotiTools pending: claim-1",
      owner: { id: "me" },
    };
    const paths: string[] = [];
    spyOn(globalThis, "fetch").mockImplementation((async (input: Request) => {
      const url = new URL(input.url);
      paths.push(url.pathname + url.search);
      if (url.pathname === "/v1/me") return Response.json({ id: "me" });
      if (url.searchParams.get("offset") === "0") {
        return Response.json({
          items: [
            { ...playlist, id: "followed", owner: { id: "another" } },
            { ...playlist, id: "same-title", description: null },
          ],
          next: "next",
        });
      }
      return Response.json({
        items: [{ ...playlist, name: "Renamed" }],
        next: null,
      });
    }) as unknown as typeof fetch);

    expect(
      await new SpotifyClient("token").findPendingPlaylist("claim-1"),
    ).toEqual({
      id: "original",
      name: "Renamed",
    });
    expect(paths).toEqual([
      "/v1/me",
      "/v1/me/playlists?limit=50&offset=0",
      "/v1/me/playlists?limit=50&offset=2",
    ]);
  });

  test("does not choose between two owned playlists with the same marker", async () => {
    const owner = { id: "me" };
    spyOn(globalThis, "fetch").mockImplementation((async (input: Request) => {
      if (input.url.endsWith("/me")) return Response.json(owner);
      return Response.json({
        items: ["first", "second"].map((id) => ({
          id,
          name: "Ada",
          owner,
          description: "SpotiTools pending: claim-1",
        })),
        next: null,
      });
    }) as unknown as typeof fetch);

    expect(
      await new SpotifyClient("token").findPendingPlaylist("claim-1"),
    ).toBeNull();
  });

  test("writes a blank description on its own", async () => {
    let body: unknown;
    spyOn(http, "put").mockImplementation((_input, options) => {
      body = options?.json;

      return {
        text: async () => "",
      } as unknown as ReturnType<typeof http.put>;
    });

    await new SpotifyClient("token").setPlaylistDescription("playlist-1");

    expect(body).toEqual({ description: " " });
  });

  test("sets the playlist private after other edits, and repeats the name", async () => {
    let body: unknown;
    let path = "";
    spyOn(http, "put").mockImplementation((input, options) => {
      const url =
        input instanceof URL
          ? input
          : new URL(input instanceof Request ? input.url : String(input));
      path = url.pathname;
      body = options?.json;

      return {
        text: async () => "",
      } as unknown as ReturnType<typeof http.put>;
    });

    await new SpotifyClient("token").makePlaylistPrivate(
      "playlist-1",
      "Ada discography",
    );

    expect(path).toBe("/v1/playlists/playlist-1");
    expect(body).toEqual({ name: "Ada discography", public: false });
  });

  test("reads the playlist cover from the first image", async () => {
    spyOn(http, "get").mockImplementation(
      () =>
        ({
          json: async () => [
            {
              url: "https://mosaic.scdn.co/640/cover",
              height: 640,
              width: 640,
            },
            {
              url: "https://mosaic.scdn.co/300/cover",
              height: 300,
              width: 300,
            },
          ],
        }) as unknown as ReturnType<typeof http.get>,
    );

    const coverUrl = await new SpotifyClient("token").getPlaylistCoverUrl(
      "playlist-1",
    );

    expect(coverUrl).toBe("https://mosaic.scdn.co/640/cover");
  });

  test("a remembered playlist that Spotify still serves comes back with its live name", async () => {
    let path = "";
    spyOn(globalThis, "fetch").mockImplementation((async (
      input: RequestInfo | URL,
    ) => {
      path = new URL(input instanceof Request ? input.url : input).pathname;
      return Response.json({ id: "playlist-1", name: "Renamed by hand" });
    }) as unknown as typeof fetch);

    const playlist = await new SpotifyClient("token").findPlaylist(
      "playlist-1",
    );

    expect(playlist).toEqual({ id: "playlist-1", name: "Renamed by hand" });
    expect(path).toBe("/v1/playlists/playlist-1");
  });

  test("a playlist Spotify answers 404 for is gone", async () => {
    spyOn(globalThis, "fetch").mockImplementation(
      (async () =>
        new Response(null, { status: 404 })) as unknown as typeof fetch,
    );
    spyOn(console, "error").mockImplementation(() => {});

    const playlist = await new SpotifyClient("token").findPlaylist(
      "playlist-1",
    );

    expect(playlist).toBeNull();
  });

  test("a forbidden playlist read is an error, not a dead session or a missing playlist", async () => {
    spyOn(globalThis, "fetch").mockImplementation(
      (async () =>
        new Response(null, { status: 403 })) as unknown as typeof fetch,
    );
    spyOn(console, "error").mockImplementation(() => {});

    const error = await new SpotifyClient("token")
      .findPlaylist("playlist-1")
      .then(
        () => null,
        (caught: unknown) => caught,
      );

    expect(error).toBeInstanceOf(SpotifyClientError);
    expect(error).not.toBeInstanceOf(SessionDeadError);
  });

  test("an expired token on a playlist read is a dead session", async () => {
    spyOn(globalThis, "fetch").mockImplementation(
      (async () =>
        new Response(null, { status: 401 })) as unknown as typeof fetch,
    );
    spyOn(console, "error").mockImplementation(() => {});

    await expect(
      new SpotifyClient("token").findPlaylist("playlist-1"),
    ).rejects.toBeInstanceOf(SessionDeadError);
  });

  test("logs a failed request with the path and status, not the access token", async () => {
    const lines: unknown[][] = [];
    spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      lines.push(args);
    });
    const response = new Response(null, {
      status: 429,
      headers: { "retry-after": "30" },
    });
    spyOn(http, "get").mockImplementation(() => {
      throw new HTTPError(
        response,
        new Request(
          "https://api.spotify.com/v1/artists/ada/albums?offset=0&limit=10",
        ),
        {} as never,
      );
    });

    await expect(
      new SpotifyClient("super-secret-token").getArtistAlbumsPage(
        "ada",
        ["album"],
        0,
      ),
    ).rejects.toBeInstanceOf(SpotifyClientError);

    const text = JSON.stringify(lines);
    expect(text).toContain("/v1/artists/ada/albums");
    expect(text).toContain("429");
    expect(text).not.toContain("super-secret-token");
  });

  test("reads one album by id", async () => {
    spyOn(globalThis, "fetch").mockImplementation((async (
      input: RequestInfo | URL,
    ) => {
      const path = new URL(input instanceof Request ? input.url : input)
        .pathname;
      expect(path).toBe("/v1/albums/album-1");
      return Response.json({
        id: "album-1",
        name: "Test Title",
        album_type: "album",
        artists: [{ name: "One" }],
        release_date: "2019-05-01",
        images: [{ url: "https://example.com/abc.jpg" }],
        external_urls: { spotify: "https://open.spotify.com/album/album-1" },
      });
    }) as unknown as typeof fetch);

    expect(await new SpotifyClient("token").getAlbum("album-1")).toEqual({
      id: "album-1",
      name: "Test Title",
      album_type: "album",
      artists: [{ name: "One" }],
      release_date: "2019-05-01",
      images: [{ url: "https://example.com/abc.jpg" }],
      external_urls: { spotify: "https://open.spotify.com/album/album-1" },
    });
  });

  test("an album Spotify answers 404 for is unavailable", async () => {
    spyOn(globalThis, "fetch").mockImplementation(
      (async () =>
        new Response(null, { status: 404 })) as unknown as typeof fetch,
    );
    spyOn(console, "error").mockImplementation(() => {});

    expect(await new SpotifyClient("token").getAlbum("gone")).toBeNull();
  });

  test("an album Spotify rejects with 400 is unavailable", async () => {
    spyOn(globalThis, "fetch").mockImplementation(
      (async () =>
        new Response(null, { status: 400 })) as unknown as typeof fetch,
    );
    spyOn(console, "error").mockImplementation(() => {});

    expect(await new SpotifyClient("token").getAlbum("invalid-id")).toBeNull();
  });

  test("a short rate limit on getAlbum fails as a Spotify error, not unavailable", async () => {
    spyOn(globalThis, "fetch").mockImplementation(
      (async () =>
        new Response(null, {
          status: 429,
          headers: { "retry-after": "0" },
        })) as unknown as typeof fetch,
    );
    spyOn(console, "error").mockImplementation(() => {});
    spyOn(console, "info").mockImplementation(() => {});

    await expect(
      new SpotifyClient("token").getAlbum("album-1"),
    ).rejects.toBeInstanceOf(SpotifyClientError);
  });

  test("searches albums only with a limit of 10 and skips null hits", async () => {
    let requested = "";
    spyOn(globalThis, "fetch").mockImplementation((async (
      input: RequestInfo | URL,
    ) => {
      requested = String(input instanceof Request ? input.url : input);
      return Response.json({
        albums: {
          items: [
            null,
            {
              id: "4aawyAB9vmqN3uQ7FjRGTy",
              name: "Global Warming",
              album_type: "album",
              artists: [{ name: "Pitbull" }, { name: "Friends" }],
              release_date: "2012-11-16",
              images: [{ url: "https://example.com/global-warming.jpg" }],
              external_urls: {
                spotify:
                  "https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy",
              },
            },
          ],
        },
      });
    }) as unknown as typeof fetch);

    const hits = await new SpotifyClient("token").searchAlbums("Global");
    const url = new URL(requested);

    expect(url.pathname).toBe("/v1/search");
    expect(url.searchParams.get("q")).toBe("Global");
    expect(url.searchParams.get("type")).toBe("album");
    expect(url.searchParams.get("limit")).toBe("10");
    expect(hits).toEqual([
      {
        id: "4aawyAB9vmqN3uQ7FjRGTy",
        title: "Global Warming",
        artists: ["Pitbull", "Friends"],
        year: 2012,
        type: "album",
        coverUrl: "https://example.com/global-warming.jpg",
        listenUrl: "https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy",
      },
    ]);
  });

  test("checks library membership with album URIs", async () => {
    let requested = "";
    spyOn(globalThis, "fetch").mockImplementation((async (
      input: RequestInfo | URL,
    ) => {
      requested = String(input instanceof Request ? input.url : input);
      return Response.json([true, false]);
    }) as unknown as typeof fetch);

    expect(
      await new SpotifyClient("token").checkSavedAlbums(["album-1", "album-2"]),
    ).toEqual([true, false]);
    expect(requested).toContain("/v1/me/library/contains");
    expect(requested).toContain("spotify%3Aalbum%3Aalbum-1");
    expect(requested).toContain("spotify%3Aalbum%3Aalbum-2");
  });

  test.each([
    "json",
    "text",
  ])("times out a successful write with a stalled %s body without retrying", async (format) => {
    spyOn(console, "error").mockImplementation(() => {});
    skipDelay(20_000);
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"snapshot_id":"ok"}'));
        // Let an unguarded read succeed rather than hang the test runner.
        setTimeout(() => controller.close(), 100);
      },
    });
    const send = spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(body),
    );
    const client = new SpotifyClient("token");
    const write =
      format === "json"
        ? client.appendPlaylistItems("playlist-1", ["spotify:track:1"])
        : client.setPlaylistDescription("playlist-1");

    await expect(write).rejects.toBeInstanceOf(SpotifyClientError);
    expect(send).toHaveBeenCalledTimes(1);
  });

  test("respects Retry-After before retrying a POST rejected with 429", async () => {
    const timer = skipDelay(5_000);
    let calls = 0;
    spyOn(globalThis, "fetch").mockImplementation((async () => {
      calls += 1;

      if (calls === 1) {
        return new Response(null, {
          status: 429,
          headers: { "retry-after": "5" },
        });
      }

      return Response.json({ snapshot_id: "snapshot-1" });
    }) as unknown as typeof fetch);

    await new SpotifyClient("token").appendPlaylistItems("playlist-1", [
      "spotify:track:1",
    ]);

    expect(calls).toBe(2);
    expect(timer).toHaveBeenCalledWith(expect.any(Function), 5_000);
  });

  test("gives up on a POST after bounded 429 retries", async () => {
    let calls = 0;
    spyOn(console, "error").mockImplementation(() => undefined);
    spyOn(globalThis, "fetch").mockImplementation((async () => {
      calls += 1;

      return new Response(null, {
        status: 429,
        headers: { "retry-after": "0" },
      });
    }) as unknown as typeof fetch);

    await expect(
      new SpotifyClient("token").appendPlaylistItems("playlist-1", [
        "spotify:track:1",
      ]),
    ).rejects.toBeInstanceOf(SpotifyClientError);

    expect(calls).toBe(3);
  });

  test("does not retry a POST after an ambiguous failure", async () => {
    let calls = 0;
    spyOn(console, "error").mockImplementation(() => undefined);
    spyOn(globalThis, "fetch").mockImplementation((async () => {
      calls += 1;

      return new Response(null, { status: 503 });
    }) as unknown as typeof fetch);

    await expect(
      new SpotifyClient("token").appendPlaylistItems("playlist-1", [
        "spotify:track:1",
      ]),
    ).rejects.toBeInstanceOf(SpotifyClientError);

    expect(calls).toBe(1);
  });

  test("a day-long rate limit fails instead of waiting", async () => {
    spyOn(globalThis, "fetch").mockImplementation(
      (async () =>
        new Response(null, {
          status: 429,
          headers: { "retry-after": "82459" },
        })) as unknown as typeof fetch,
    );
    const started = Date.now();

    const error = await new SpotifyClient("token")
      .getArtistAlbumsPage("ada", ["album"], 0)
      .then(
        () => null,
        (caught: unknown) => caught,
      );

    expect(Date.now() - started).toBeLessThan(1_000);
    expect(error).toBeInstanceOf(SpotifyRateLimitError);
    expect(error instanceof Error ? error.message : "").toBe(
      "Spotify is rate limiting requests. Try again in about 23 hours.",
    );
  });
});

function skipDelay(milliseconds: number) {
  const timer = new Proxy(globalThis.setTimeout, {
    apply(target, context, args) {
      if (args[1] === milliseconds) args[1] = 0;
      return Reflect.apply(target, context, args);
    },
  });
  return spyOn(globalThis, "setTimeout").mockImplementation(timer);
}
