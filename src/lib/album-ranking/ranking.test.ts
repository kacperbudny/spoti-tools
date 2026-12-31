import { describe, expect, test } from "bun:test";
import type {
  RankingStore,
  SpotifyLibrarySource,
  SpotifyRankingSource,
  SpotifyReleaseSource,
} from "@/lib/album-ranking/ranking";
import {
  classifyReleaseLookupInput,
  createLibraryPageCache,
  InvalidAlbumPasteError,
  loadRanking,
  place,
  RankingConflictError,
  rankedPage,
  resolveRelease,
  searchReleases,
  unrank,
  unrankedPage,
} from "@/lib/album-ranking/ranking";
import { SessionDeadError } from "@/lib/auth/errors";
import type { Album } from "@/lib/random-album/album";
import { DEFAULT_ALBUM_TYPE_SELECTION } from "@/lib/random-album/album-types";
import { SpotifyClientError } from "@/lib/spotify/client";

describe("Album ranking", () => {
  test("empty Ranking loads as no ranked Releases", async () => {
    const store = memoryRankingStore();

    expect(await loadRanking(store, "user-1")).toEqual([]);
  });

  test("Place puts a Release at the chosen position", async () => {
    const store = memoryRankingStore({
      "user-1": ["album-a", "album-b", "album-c"],
    });

    await place(store, "user-1", "album-new", 2);

    expect(await loadRanking(store, "user-1")).toEqual([
      { albumId: "album-a", position: 1 },
      { albumId: "album-new", position: 2 },
      { albumId: "album-b", position: 3 },
      { albumId: "album-c", position: 4 },
    ]);
  });

  test("Place moves a Ranked Release to the chosen position", async () => {
    const store = memoryRankingStore({
      "user-1": ["album-a", "album-b", "album-c", "album-d"],
    });

    await place(store, "user-1", "album-a", 3);

    expect(await loadRanking(store, "user-1")).toEqual([
      { albumId: "album-b", position: 1 },
      { albumId: "album-c", position: 2 },
      { albumId: "album-a", position: 3 },
      { albumId: "album-d", position: 4 },
    ]);
  });

  test("later Place is the Ranking order", async () => {
    const store = memoryRankingStore({
      "user-1": ["album-a", "album-b"],
    });

    await place(store, "user-1", "album-c", 1);
    await place(store, "user-1", "album-d", 2);

    expect(await loadRanking(store, "user-1")).toEqual([
      { albumId: "album-c", position: 1 },
      { albumId: "album-d", position: 2 },
      { albumId: "album-a", position: 3 },
      { albumId: "album-b", position: 4 },
    ]);
  });

  test("Place retries when the Ranking changes before replace", async () => {
    const store = memoryRankingStore({
      "user-1": ["album-a", "album-b"],
    });
    let replaceAttempts = 0;
    const racingStore: RankingStore = {
      load: (userId) => store.load(userId),
      async replace(userId, albumIds, expectedAlbumIds) {
        replaceAttempts += 1;
        if (replaceAttempts === 1) {
          await store.replace(
            userId,
            ["album-c", "album-a", "album-b"],
            ["album-a", "album-b"],
          );
        }
        await store.replace(userId, albumIds, expectedAlbumIds);
      },
    };

    await place(racingStore, "user-1", "album-d", 2);

    expect(await loadRanking(store, "user-1")).toEqual([
      { albumId: "album-c", position: 1 },
      { albumId: "album-d", position: 2 },
      { albumId: "album-a", position: 3 },
      { albumId: "album-b", position: 4 },
    ]);
    expect(replaceAttempts).toBe(2);
  });

  test("Unrank retries when the Ranking changes before replace", async () => {
    const store = memoryRankingStore({
      "user-1": ["album-a", "album-b", "album-c"],
    });
    let replaceAttempts = 0;
    const racingStore: RankingStore = {
      load: (userId) => store.load(userId),
      async replace(userId, albumIds, expectedAlbumIds) {
        replaceAttempts += 1;
        if (replaceAttempts === 1) {
          await store.replace(
            userId,
            ["album-b", "album-c"],
            ["album-a", "album-b", "album-c"],
          );
        }
        await store.replace(userId, albumIds, expectedAlbumIds);
      },
    };

    await unrank(racingStore, "user-1", "album-b");

    expect(await loadRanking(store, "user-1")).toEqual([
      { albumId: "album-c", position: 1 },
    ]);
    expect(replaceAttempts).toBe(2);
  });

  test("Unrank removes the Release and remaining Releases close ranks", async () => {
    const store = memoryRankingStore({
      "user-1": ["album-a", "album-b", "album-c"],
    });

    await unrank(store, "user-1", "album-b");

    expect(await loadRanking(store, "user-1")).toEqual([
      { albumId: "album-a", position: 1 },
      { albumId: "album-c", position: 2 },
    ]);
  });

  test("ranked page holds 20 Releases with live metadata", async () => {
    const albumIds = Array.from(
      { length: 21 },
      (_, index) => `album-${index + 1}`,
    );
    const store = memoryRankingStore({ "user-1": albumIds });
    const source = memorySpotifySource({
      albums: Object.fromEntries(
        albumIds.map((id, index) => [
          id,
          rankedAlbum(id, `Title ${index + 1}`),
        ]),
      ),
      inLibrary: albumIds,
    });

    const page = await rankedPage(store, source, "user-1", 1);

    expect(page.page).toBe(1);
    expect(page.pageCount).toBe(2);
    expect(page.total).toBe(21);
    expect(page.slots).toHaveLength(20);
    expect(page.slots[0]).toEqual({
      kind: "available",
      rank: 1,
      albumId: "album-1",
      title: "Title 1",
      artists: ["Artist"],
      year: 2020,
      type: "album",
      coverUrl: "https://example.com/album-1.jpg",
      listenUrl: "https://open.spotify.com/album/album-1",
      inLibrary: true,
    });
    expect(page.slots[19]?.rank).toBe(20);
    expect(page.slots[19]?.albumId).toBe("album-20");
  });

  test("unavailable ranked slot keeps its rank number", async () => {
    const store = memoryRankingStore({
      "user-1": ["album-a", "album-gone", "album-c"],
    });
    const source = memorySpotifySource({
      albums: {
        "album-a": rankedAlbum("album-a", "A"),
        "album-gone": null,
        "album-c": rankedAlbum("album-c", "C"),
      },
      inLibrary: ["album-a", "album-c"],
    });

    const page = await rankedPage(store, source, "user-1", 1);

    expect(page.slots[1]).toEqual({
      kind: "unavailable",
      rank: 2,
      albumId: "album-gone",
      listenUrl: null,
      inLibrary: false,
    });
    expect(page.slots[2]?.rank).toBe(3);
  });

  test("current ranked page marks Releases that are not in the Library", async () => {
    const store = memoryRankingStore({
      "user-1": ["saved-album", "unsaved-album"],
    });
    const source = memorySpotifySource({
      albums: {
        "saved-album": rankedAlbum("saved-album", "Saved"),
        "unsaved-album": rankedAlbum("unsaved-album", "Unsaved"),
      },
      inLibrary: ["saved-album"],
    });

    const page = await rankedPage(store, source, "user-1", 1);

    expect(page.slots[0]).toMatchObject({
      albumId: "saved-album",
      inLibrary: true,
    });
    expect(page.slots[1]).toMatchObject({
      albumId: "unsaved-album",
      title: "Unsaved",
      inLibrary: false,
    });
  });

  test("empty Ranking page does not ask Spotify for albums", async () => {
    const store = memoryRankingStore();
    let asked = false;
    const source: SpotifyRankingSource = {
      async getAlbums() {
        asked = true;
        return [];
      },
      async checkSavedAlbums() {
        asked = true;
        return [];
      },
    };

    const page = await rankedPage(store, source, "user-1", 1);

    expect(page).toEqual({ slots: [], page: 1, pageCount: 0, total: 0 });
    expect(asked).toBe(false);
  });

  test("ranked page surfaces a dead Session", async () => {
    const store = memoryRankingStore({ "user-1": ["album-a"] });
    const source = memorySpotifySource({
      albums: { "album-a": rankedAlbum("album-a", "A") },
      inLibrary: ["album-a"],
      fail: new SessionDeadError(),
    });

    await expect(rankedPage(store, source, "user-1", 1)).rejects.toBeInstanceOf(
      SessionDeadError,
    );
  });

  test("ranked page surfaces a Spotify failure", async () => {
    const store = memoryRankingStore({ "user-1": ["album-a"] });
    const source = memorySpotifySource({
      albums: { "album-a": rankedAlbum("album-a", "A") },
      inLibrary: ["album-a"],
      fail: new SpotifyClientError(),
    });

    await expect(rankedPage(store, source, "user-1", 1)).rejects.toBeInstanceOf(
      SpotifyClientError,
    );
  });

  test("unranked page skips Ranked IDs", async () => {
    const store = memoryRankingStore({
      "user-1": ["ranked-album"],
    });
    const source = memoryLibrarySource([
      [
        rankedAlbum("ranked-album", "Ranked"),
        rankedAlbum("open-album", "Open"),
      ],
    ]);

    const page = await unrankedPage(store, source, "user-1", {
      types: DEFAULT_ALBUM_TYPE_SELECTION,
    });

    expect(page.albums.map((album) => album.id)).toEqual(["open-album"]);
    expect(page.albums[0]).toEqual(rankedAlbum("open-album", "Open"));
  });

  test("unranked page skips Album types that are off", async () => {
    const store = memoryRankingStore();
    const source = memoryLibrarySource([
      [
        typedAlbum("full-length", "album"),
        typedAlbum("short-release", "single"),
        typedAlbum("best-of", "compilation"),
      ],
    ]);

    const page = await unrankedPage(store, source, "user-1", {
      types: { album: true, single: false, compilation: false },
    });

    expect(page.albums.map((album) => album.id)).toEqual(["full-length"]);
  });

  test("unranked page fills 20 matching Albums across Library pages", async () => {
    const rankedIds = Array.from(
      { length: 10 },
      (_, index) => `ranked-${index + 1}`,
    );
    const firstPage = [
      ...rankedIds.map((id) => rankedAlbum(id, id)),
      ...Array.from({ length: 10 }, (_, index) =>
        rankedAlbum(`open-${index + 1}`, `Open ${index + 1}`),
      ),
    ];
    const secondPage = Array.from({ length: 15 }, (_, index) =>
      rankedAlbum(`open-${index + 11}`, `Open ${index + 11}`),
    );
    const store = memoryRankingStore({ "user-1": rankedIds });
    const source = memoryLibrarySource([firstPage, secondPage]);

    const page = await unrankedPage(store, source, "user-1", {
      types: DEFAULT_ALBUM_TYPE_SELECTION,
    });

    expect(page.albums).toHaveLength(20);
    expect(page.albums.map((album) => album.id)).toEqual(
      Array.from({ length: 20 }, (_, index) => `open-${index + 1}`),
    );
    expect(page.libraryEnded).toBe(false);
    expect(page.nextCursor).toEqual({ libraryOffset: 20, albumIndex: 10 });
  });

  test("unranked Next continues from the sequential cursor", async () => {
    const rankedIds = Array.from(
      { length: 10 },
      (_, index) => `ranked-${index + 1}`,
    );
    const firstPage = [
      ...rankedIds.map((id) => rankedAlbum(id, id)),
      ...Array.from({ length: 10 }, (_, index) =>
        rankedAlbum(`open-${index + 1}`, `Open ${index + 1}`),
      ),
    ];
    const secondPage = Array.from({ length: 15 }, (_, index) =>
      rankedAlbum(`open-${index + 11}`, `Open ${index + 11}`),
    );
    const store = memoryRankingStore({ "user-1": rankedIds });
    const fetchedOffsets: number[] = [];
    const inner = memoryLibrarySource([firstPage, secondPage]);
    const source: SpotifyLibrarySource = {
      async getSavedAlbumsPage(offset) {
        fetchedOffsets.push(offset);
        return inner.getSavedAlbumsPage(offset);
      },
    };
    const cache = createLibraryPageCache();

    const first = await unrankedPage(store, source, "user-1", {
      types: DEFAULT_ALBUM_TYPE_SELECTION,
      cache,
    });
    const second = await unrankedPage(store, source, "user-1", {
      types: DEFAULT_ALBUM_TYPE_SELECTION,
      cursor: first.nextCursor,
      cache,
    });

    expect(first.albums.map((album) => album.id)).toEqual(
      Array.from({ length: 20 }, (_, index) => `open-${index + 1}`),
    );
    expect(second.albums.map((album) => album.id)).toEqual(
      Array.from({ length: 5 }, (_, index) => `open-${index + 21}`),
    );
    expect(second.libraryEnded).toBe(true);
    expect(second.nextCursor).toBeNull();
    expect(fetchedOffsets).toEqual([0, 20]);
  });

  test("changing unranked Album type filters restarts the walk", async () => {
    const firstLibraryPage = [
      ...Array.from({ length: 10 }, (_, index) =>
        typedAlbum(`album-${index + 1}`, "album"),
      ),
      ...Array.from({ length: 10 }, (_, index) =>
        typedAlbum(`single-${index + 1}`, "single"),
      ),
    ];
    const secondLibraryPage = [
      ...Array.from({ length: 10 }, (_, index) =>
        typedAlbum(`album-${index + 11}`, "album"),
      ),
      ...Array.from({ length: 5 }, (_, index) =>
        typedAlbum(`single-${index + 11}`, "single"),
      ),
    ];
    const store = memoryRankingStore();
    const fetchedOffsets: number[] = [];
    const inner = memoryLibrarySource([firstLibraryPage, secondLibraryPage]);
    const source: SpotifyLibrarySource = {
      async getSavedAlbumsPage(offset) {
        fetchedOffsets.push(offset);
        return inner.getSavedAlbumsPage(offset);
      },
    };
    const cache = createLibraryPageCache();

    const firstPage = await unrankedPage(store, source, "user-1", {
      types: DEFAULT_ALBUM_TYPE_SELECTION,
      cache,
    });
    const secondPage = await unrankedPage(store, source, "user-1", {
      types: DEFAULT_ALBUM_TYPE_SELECTION,
      cursor: firstPage.nextCursor,
      cache,
    });
    const albumsOnly = await unrankedPage(store, source, "user-1", {
      types: { album: true, single: false, compilation: false },
      cache,
    });

    expect(firstPage.albums.map((album) => album.id)).toEqual(
      firstLibraryPage.map((album) => album.id),
    );
    expect(secondPage.albums.map((album) => album.id)).toEqual(
      secondLibraryPage.map((album) => album.id),
    );
    expect(albumsOnly.albums.map((album) => album.id)).toEqual(
      Array.from({ length: 20 }, (_, index) => `album-${index + 1}`),
    );
    expect(albumsOnly.nextCursor).toEqual({
      libraryOffset: 20,
      albumIndex: 10,
    });
    expect(fetchedOffsets).toEqual([0, 20]);
  });

  test("empty unranked walk reports when Album types hid the rest", async () => {
    const store = memoryRankingStore({ "user-1": ["ranked-album"] });
    const source = memoryLibrarySource([
      [
        typedAlbum("ranked-album", "album"),
        typedAlbum("short-release", "single"),
      ],
    ]);
    const allRankedStore = memoryRankingStore({
      "user-1": ["ranked-album", "short-release"],
    });

    const hiddenByType = await unrankedPage(store, source, "user-1", {
      types: { album: true, single: false, compilation: false },
    });
    const allRanked = await unrankedPage(allRankedStore, source, "user-1", {
      types: { album: true, single: false, compilation: false },
    });

    expect(hiddenByType.albums).toEqual([]);
    expect(hiddenByType.typesHidUnranked).toBe(true);
    expect(allRanked.albums).toEqual([]);
    expect(allRanked.typesHidUnranked).toBe(false);
  });

  test("unranked page surfaces a dead Session", async () => {
    const store = memoryRankingStore();
    const source: SpotifyLibrarySource = {
      async getSavedAlbumsPage() {
        throw new SessionDeadError();
      },
    };

    await expect(
      unrankedPage(store, source, "user-1", {
        types: DEFAULT_ALBUM_TYPE_SELECTION,
      }),
    ).rejects.toBeInstanceOf(SessionDeadError);
  });

  test("unranked page surfaces a Spotify failure", async () => {
    const store = memoryRankingStore();
    const source: SpotifyLibrarySource = {
      async getSavedAlbumsPage() {
        throw new SpotifyClientError();
      },
    };

    await expect(
      unrankedPage(store, source, "user-1", {
        types: DEFAULT_ALBUM_TYPE_SELECTION,
      }),
    ).rejects.toBeInstanceOf(SpotifyClientError);
  });

  test("search maps up to 10 album hits and marks already Ranked hits", async () => {
    const hits = Array.from({ length: 12 }, (_, index) =>
      rankedAlbum(`album-${index + 1}`, `Title ${index + 1}`),
    );
    const store = memoryRankingStore({
      "user-1": ["other-album", "album-2"],
    });
    const source = memoryReleaseSource({
      searchHits: hits,
      inLibrary: ["album-1"],
    });

    const results = await searchReleases(store, source, "user-1", "  Title  ");

    expect(results).toHaveLength(10);
    expect(results[0]).toEqual({
      albumId: "album-1",
      title: "Title 1",
      artists: ["Artist"],
      year: 2020,
      type: "album",
      coverUrl: "https://example.com/album-1.jpg",
      listenUrl: "https://open.spotify.com/album/album-1",
      rank: null,
      inLibrary: true,
    });
    expect(results[1]).toMatchObject({
      albumId: "album-2",
      title: "Title 2",
      rank: 2,
      inLibrary: false,
    });
  });

  test("blank search returns no hits without asking Spotify", async () => {
    const store = memoryRankingStore();
    let asked = false;
    const source: SpotifyReleaseSource = {
      async searchAlbums() {
        asked = true;
        return [];
      },
      async getAlbum() {
        asked = true;
        return null;
      },
      async checkSavedAlbums() {
        asked = true;
        return [];
      },
    };

    expect(await searchReleases(store, source, "user-1", "   ")).toEqual([]);
    expect(asked).toBe(false);
  });

  test("search surfaces a dead Session and Spotify failure", async () => {
    const store = memoryRankingStore();
    const deadSource = memoryReleaseSource({ fail: new SessionDeadError() });
    const failingSource = memoryReleaseSource({
      fail: new SpotifyClientError(),
    });

    await expect(
      searchReleases(store, deadSource, "user-1", "Night"),
    ).rejects.toBeInstanceOf(SessionDeadError);
    await expect(
      searchReleases(store, failingSource, "user-1", "Night"),
    ).rejects.toBeInstanceOf(SpotifyClientError);
  });

  test.each([
    [
      "HTTPS album URL",
      "https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy",
    ],
    [
      "HTTPS album URL with share query",
      "https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy?si=abc123",
    ],
    [
      "HTTPS album URL with locale segment",
      "https://open.spotify.com/intl-pl/album/4aawyAB9vmqN3uQ7FjRGTy/",
    ],
    ["Spotify album URI", "  spotify:album:4aawyAB9vmqN3uQ7FjRGTy  "],
    ["bare album ID", "4aawyAB9vmqN3uQ7FjRGTy"],
  ])("paste resolves %s into a Release with rank and library status", async (_label, pasted) => {
    const id = "4aawyAB9vmqN3uQ7FjRGTy";
    const store = memoryRankingStore({
      "user-1": ["other-album", id],
    });
    const source = memoryReleaseSource({
      albums: { [id]: rankedAlbum(id, "Global Warming") },
      inLibrary: [],
    });

    expect(await resolveRelease(store, source, "user-1", pasted)).toEqual({
      albumId: id,
      title: "Global Warming",
      artists: ["Artist"],
      year: 2020,
      type: "album",
      coverUrl: `https://example.com/${id}.jpg`,
      listenUrl: `https://open.spotify.com/album/${id}`,
      rank: 2,
      inLibrary: false,
    });
  });

  test.each([
    "https://open.spotify.com/track/4aawyAB9vmqN3uQ7FjRGTy",
    "https://open.spotify.com/artist/4aawyAB9vmqN3uQ7FjRGTy",
    "https://open.spotify.com/playlist/4aawyAB9vmqN3uQ7FjRGTy",
    "http://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy",
    "https://example.com/album/4aawyAB9vmqN3uQ7FjRGTy",
    "https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy/tracks",
    "https://open.spotify.com/album/not-an-id",
    "spotify:track:4aawyAB9vmqN3uQ7FjRGTy",
    "spotify:artist:4aawyAB9vmqN3uQ7FjRGTy",
    "spotify:album:4aawyAB9vmqN3uQ7FjRGTy:extra",
    "not a spotify album",
    "   ",
  ])("paste rejects non-album input %s without calling Spotify", async (pasted) => {
    const store = memoryRankingStore();
    let asked = false;
    const source: SpotifyReleaseSource = {
      async searchAlbums() {
        asked = true;
        return [];
      },
      async getAlbum() {
        asked = true;
        return null;
      },
      async checkSavedAlbums() {
        asked = true;
        return [];
      },
    };

    await expect(
      resolveRelease(store, source, "user-1", pasted),
    ).rejects.toBeInstanceOf(InvalidAlbumPasteError);
    expect(asked).toBe(false);
  });

  test("paste rejects an ID Spotify does not serve as an album", async () => {
    const store = memoryRankingStore();
    const source = memoryReleaseSource({ albums: {} });

    await expect(
      resolveRelease(store, source, "user-1", "4aawyAB9vmqN3uQ7FjRGTy"),
    ).rejects.toBeInstanceOf(InvalidAlbumPasteError);
  });

  test("paste surfaces a dead Session and Spotify failure", async () => {
    const store = memoryRankingStore();
    const deadSource = memoryReleaseSource({ fail: new SessionDeadError() });
    const failingSource = memoryReleaseSource({
      fail: new SpotifyClientError(),
    });

    await expect(
      resolveRelease(store, deadSource, "user-1", "4aawyAB9vmqN3uQ7FjRGTy"),
    ).rejects.toBeInstanceOf(SessionDeadError);
    await expect(
      resolveRelease(store, failingSource, "user-1", "4aawyAB9vmqN3uQ7FjRGTy"),
    ).rejects.toBeInstanceOf(SpotifyClientError);
  });

  test("lookup input classification routes album pastes, non-album links, and search queries", () => {
    expect(classifyReleaseLookupInput("   ")).toEqual({ kind: "empty" });
    expect(
      classifyReleaseLookupInput(
        "https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy?si=abc",
      ),
    ).toEqual({ kind: "paste", albumId: "4aawyAB9vmqN3uQ7FjRGTy" });
    expect(
      classifyReleaseLookupInput("spotify:album:4aawyAB9vmqN3uQ7FjRGTy"),
    ).toEqual({ kind: "paste", albumId: "4aawyAB9vmqN3uQ7FjRGTy" });
    expect(classifyReleaseLookupInput("4aawyAB9vmqN3uQ7FjRGTy")).toEqual({
      kind: "paste",
      albumId: "4aawyAB9vmqN3uQ7FjRGTy",
    });
    expect(
      classifyReleaseLookupInput(
        "https://open.spotify.com/track/4aawyAB9vmqN3uQ7FjRGTy",
      ),
    ).toEqual({ kind: "invalid-paste" });
    expect(
      classifyReleaseLookupInput("spotify:artist:4aawyAB9vmqN3uQ7FjRGTy"),
    ).toEqual({ kind: "invalid-paste" });
    expect(
      classifyReleaseLookupInput(
        "http://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy",
      ),
    ).toEqual({ kind: "invalid-paste" });
    expect(classifyReleaseLookupInput("  FISSION Dead Poet Society  ")).toEqual(
      { kind: "search", query: "FISSION Dead Poet Society" },
    );
  });
});

function memoryRankingStore(
  initial: Record<string, string[]> = {},
): RankingStore {
  const data = new Map(
    Object.entries(initial).map(([userId, albumIds]) => [
      userId,
      [...albumIds],
    ]),
  );

  return {
    async load(userId) {
      return (data.get(userId) ?? []).map((albumId, index) => ({
        albumId,
        position: index + 1,
      }));
    },
    async replace(userId, albumIds, expectedAlbumIds) {
      const current = data.get(userId) ?? [];
      if (
        expectedAlbumIds &&
        (current.length !== expectedAlbumIds.length ||
          current.some((albumId, index) => albumId !== expectedAlbumIds[index]))
      ) {
        throw new RankingConflictError();
      }
      data.set(userId, [...albumIds]);
    },
  };
}

function rankedAlbum(id: string, title: string): Album {
  return typedAlbum(id, "album", title);
}

function typedAlbum(id: string, type: Album["type"], title = id): Album {
  return {
    id,
    title,
    artists: ["Artist"],
    year: 2020,
    type,
    coverUrl: `https://example.com/${id}.jpg`,
    listenUrl: `https://open.spotify.com/album/${id}`,
  };
}

function memoryLibrarySource(pages: Album[][]): SpotifyLibrarySource {
  return {
    async getSavedAlbumsPage(offset) {
      const pageIndex =
        offset === 0
          ? 0
          : pages.findIndex((_, index) => {
              const start = pages
                .slice(0, index)
                .reduce((sum, page) => sum + page.length, 0);
              return start === offset;
            });
      const albums = pages[pageIndex] ?? [];
      const consumed = pages
        .slice(0, pageIndex + 1)
        .reduce((sum, page) => sum + page.length, 0);
      const hasMore = pageIndex >= 0 && pageIndex < pages.length - 1;
      return {
        albums,
        nextOffset: hasMore ? consumed : null,
      };
    },
  };
}

function memorySpotifySource(input: {
  albums: Record<string, Album | null>;
  inLibrary: string[];
  fail?: Error;
}): SpotifyRankingSource {
  const saved = new Set(input.inLibrary);

  return {
    async getAlbums(ids) {
      if (input.fail) throw input.fail;
      return ids.map((id) => input.albums[id] ?? null);
    },
    async checkSavedAlbums(ids) {
      if (input.fail) throw input.fail;
      return ids.map((id) => saved.has(id));
    },
  };
}

function memoryReleaseSource(
  input: {
    searchHits?: Album[];
    albums?: Record<string, Album | null>;
    inLibrary?: string[];
    fail?: Error;
  } = {},
): SpotifyReleaseSource {
  const saved = new Set(input.inLibrary ?? []);

  return {
    async searchAlbums() {
      if (input.fail) throw input.fail;
      return input.searchHits ?? [];
    },
    async getAlbum(id) {
      if (input.fail) throw input.fail;
      return input.albums?.[id] ?? null;
    },
    async checkSavedAlbums(ids) {
      if (input.fail) throw input.fail;
      return ids.map((id) => saved.has(id));
    },
  };
}
