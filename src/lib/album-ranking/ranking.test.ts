import { describe, expect, test } from "bun:test";
import type {
  RankingStore,
  SpotifyRankingSource,
} from "@/lib/album-ranking/ranking";
import {
  loadRanking,
  RankingConflictError,
  rankedPage,
  unrank,
} from "@/lib/album-ranking/ranking";
import { SessionDeadError } from "@/lib/auth/errors";
import type { Album } from "@/lib/random-album/album";
import { SpotifyClientError } from "@/lib/spotify/client";

describe("Album ranking", () => {
  test("empty Ranking loads as no ranked Releases", async () => {
    const store = memoryRankingStore();

    expect(await loadRanking(store, "user-1")).toEqual([]);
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
  return {
    id,
    title,
    artists: ["Artist"],
    year: 2020,
    type: "album",
    coverUrl: `https://example.com/${id}.jpg`,
    listenUrl: `https://open.spotify.com/album/${id}`,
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
