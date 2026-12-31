import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { useAlbumRanking } from "@/components/album-ranking/use-album-ranking";
import type { RankedPageResponse } from "@/lib/album-ranking/client";
import * as rankingClient from "@/lib/album-ranking/client";
import type { LibraryAlbumsPage } from "@/lib/album-ranking/ranking";
import type { Album } from "@/lib/random-album/album";

afterEach(() => {
  cleanup();
});

describe("useAlbumRanking", () => {
  test("opening Album ranking loads the first ranked page", async () => {
    const fetchRankedPage = spyOn(
      rankingClient,
      "fetchRankedPage",
    ).mockResolvedValue(rankedPage(1, "First"));

    const { result } = renderRankingHook();

    await waitFor(() => {
      expect(result.current.rankedPage?.slots[0]).toMatchObject({
        title: "First",
      });
    });
    expect(fetchRankedPage).toHaveBeenCalledTimes(1);
    expect(fetchRankedPage).toHaveBeenCalledWith(1);

    fetchRankedPage.mockRestore();
  });

  test("paging back to a ranked page already seen this visit does not refetch metadata", async () => {
    const fetchRankedPage = spyOn(
      rankingClient,
      "fetchRankedPage",
    ).mockImplementation(async (page) =>
      rankedPage(page, page === 1 ? "First" : "Second"),
    );

    const { result } = renderRankingHook();

    await waitFor(() => {
      expect(result.current.rankedPage?.page).toBe(1);
    });

    act(() => {
      result.current.handlePageChange(2);
    });
    await waitFor(() => {
      expect(result.current.rankedPage?.slots[0]).toMatchObject({
        title: "Second",
      });
    });

    act(() => {
      result.current.handlePageChange(1);
    });
    await waitFor(() => {
      expect(result.current.rankedPage?.slots[0]).toMatchObject({
        title: "First",
      });
    });

    expect(fetchRankedPage).toHaveBeenCalledTimes(2);
    expect(fetchRankedPage).toHaveBeenNthCalledWith(1, 1);
    expect(fetchRankedPage).toHaveBeenNthCalledWith(2, 2);

    fetchRankedPage.mockRestore();
  });

  test("leaving Album ranking drops visit metadata", async () => {
    const fetchRankedPage = spyOn(
      rankingClient,
      "fetchRankedPage",
    ).mockResolvedValue(rankedPage(1, "First"));

    const queryClient = rankingQueryClient();
    const firstVisit = renderRankingHook(queryClient);

    await waitFor(() => {
      expect(firstVisit.result.current.rankedPage?.page).toBe(1);
    });

    firstVisit.unmount();

    const secondVisit = renderRankingHook(queryClient);
    await waitFor(() => {
      expect(secondVisit.result.current.rankedPage?.page).toBe(1);
    });

    expect(fetchRankedPage).toHaveBeenCalledTimes(2);

    fetchRankedPage.mockRestore();
  });

  test("Unrank reloads the ranked page and drops other visit pages", async () => {
    let firstPageTitle = "First";
    const fetchRankedPage = spyOn(
      rankingClient,
      "fetchRankedPage",
    ).mockImplementation(async (page) =>
      rankedPage(page, page === 1 ? firstPageTitle : "Second"),
    );
    const unrankRelease = spyOn(
      rankingClient,
      "unrankRelease",
    ).mockImplementation(async () => {
      firstPageTitle = "After unrank";
    });

    const { result } = renderRankingHook();

    await waitFor(() => {
      expect(result.current.rankedPage?.page).toBe(1);
    });

    act(() => {
      result.current.handlePageChange(2);
    });
    await waitFor(() => {
      expect(result.current.rankedPage?.slots[0]).toMatchObject({
        title: "Second",
      });
    });

    act(() => {
      result.current.handlePageChange(1);
    });
    await waitFor(() => {
      expect(result.current.rankedPage?.slots[0]).toMatchObject({
        title: "First",
      });
    });

    act(() => {
      result.current.handleUnrank("album-1");
    });
    await waitFor(() => {
      expect(result.current.rankedPage?.slots[0]).toMatchObject({
        title: "After unrank",
      });
    });

    act(() => {
      result.current.handlePageChange(2);
    });
    await waitFor(() => {
      expect(result.current.rankedPage?.slots[0]).toMatchObject({
        title: "Second",
      });
    });

    expect(unrankRelease).toHaveBeenCalledWith("album-1");
    expect(fetchRankedPage).toHaveBeenCalledTimes(4);

    fetchRankedPage.mockRestore();
    unrankRelease.mockRestore();
  });

  test("a failed Unrank still reloads ranked pages so a committed removal is not left on screen", async () => {
    let ranking = [
      { albumId: "album-1", title: "First" },
      { albumId: "album-2", title: "Second" },
    ];
    const fetchRankedPage = spyOn(
      rankingClient,
      "fetchRankedPage",
    ).mockImplementation(async () => rankedPageWith(ranking));
    const unrankRelease = spyOn(
      rankingClient,
      "unrankRelease",
    ).mockImplementation(async (albumId) => {
      ranking = ranking.filter((release) => release.albumId !== albumId);
      throw new rankingClient.AlbumRankingError("Spotify failed. Try again.");
    });

    const { result } = renderRankingHook();

    await waitFor(() => {
      expect(result.current.rankedPage?.slots).toHaveLength(2);
    });

    act(() => {
      result.current.handleUnrank("album-1");
    });
    await waitFor(() => {
      expect(result.current.rankedPage?.slots).toEqual([
        expect.objectContaining({ albumId: "album-2", title: "Second" }),
      ]);
    });
    expect(result.current.errorMessage).toBe("Spotify failed. Try again.");

    fetchRankedPage.mockRestore();
    unrankRelease.mockRestore();
  });

  test("a failed ranked page fetch can be retried by opening that page again", async () => {
    let pageTwoAttempts = 0;
    const fetchRankedPage = spyOn(
      rankingClient,
      "fetchRankedPage",
    ).mockImplementation(async (page) => {
      if (page === 2) {
        pageTwoAttempts += 1;
        if (pageTwoAttempts === 1) {
          throw new rankingClient.AlbumRankingError(
            "Spotify failed. Try again.",
          );
        }
      }

      return rankedPage(page, page === 1 ? "First" : "Second");
    });

    const { result } = renderRankingHook();

    await waitFor(() => {
      expect(result.current.rankedPage?.page).toBe(1);
    });

    act(() => {
      result.current.handlePageChange(2);
    });
    await waitFor(() => {
      expect(result.current.errorMessage).toBe("Spotify failed. Try again.");
      expect(result.current.rankedPage?.slots[0]).toMatchObject({
        title: "First",
      });
    });

    act(() => {
      result.current.handlePageChange(2);
    });
    await waitFor(() => {
      expect(result.current.rankedPage?.slots[0]).toMatchObject({
        title: "Second",
      });
    });
    expect(pageTwoAttempts).toBe(2);

    fetchRankedPage.mockRestore();
  });

  test("a slower earlier Unrank does not restore a release a later Unrank already removed", async () => {
    let ranking = [
      { albumId: "album-1", title: "First" },
      { albumId: "album-2", title: "Second" },
    ];
    const fetchRankedPage = spyOn(
      rankingClient,
      "fetchRankedPage",
    ).mockImplementation(async () => rankedPageWith(ranking));

    const firstUnrank = deferred<void>();
    const secondUnrank = deferred<void>();
    const unrankRelease = spyOn(
      rankingClient,
      "unrankRelease",
    ).mockImplementation((albumId) => {
      if (albumId === "album-1") {
        return firstUnrank.promise.then(() => {
          ranking = ranking.filter((release) => release.albumId !== albumId);
        });
      }
      return secondUnrank.promise.then(() => {
        ranking = ranking.filter((release) => release.albumId !== albumId);
      });
    });

    const { result } = renderRankingHook();

    await waitFor(() => {
      expect(result.current.rankedPage?.slots).toHaveLength(2);
    });

    act(() => {
      result.current.handleUnrank("album-1");
    });
    act(() => {
      result.current.handleUnrank("album-2");
    });

    await waitFor(() => {
      expect(unrankRelease).toHaveBeenCalledWith("album-1");
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    if (unrankRelease.mock.calls.some(([albumId]) => albumId === "album-2")) {
      secondUnrank.resolve();
      await waitFor(() => {
        expect(result.current.rankedPage?.slots).toEqual([]);
      });
      firstUnrank.resolve();
      await act(async () => {
        await Promise.resolve();
      });
    } else {
      firstUnrank.resolve();
      await waitFor(() => {
        expect(unrankRelease).toHaveBeenCalledWith("album-2");
      });
      secondUnrank.resolve();
      await waitFor(() => {
        expect(result.current.rankedPage?.slots).toEqual([]);
      });
    }

    expect(result.current.rankedPage?.slots).toEqual([]);
    expect(result.current.rankedPage?.total).toBe(0);

    fetchRankedPage.mockRestore();
    unrankRelease.mockRestore();
  });

  test("opening Album ranking does not load Library pages", async () => {
    const fetchRankedPage = spyOn(
      rankingClient,
      "fetchRankedPage",
    ).mockResolvedValue(rankedPage(1, "First"));
    const fetchLibraryPage = spyOn(
      rankingClient,
      "fetchLibraryPage",
    ).mockResolvedValue(libraryPage([]));
    const fetchRankingIds = spyOn(
      rankingClient,
      "fetchRankingIds",
    ).mockResolvedValue({ albumIds: [] });

    const { result } = renderRankingHook();

    await waitFor(() => {
      expect(result.current.rankedPage?.page).toBe(1);
    });
    expect(fetchLibraryPage).not.toHaveBeenCalled();
    expect(fetchRankingIds).not.toHaveBeenCalled();

    fetchRankedPage.mockRestore();
    fetchLibraryPage.mockRestore();
    fetchRankingIds.mockRestore();
  });

  test("switching to unranked starts loading Library pages", async () => {
    const fetchRankedPage = spyOn(
      rankingClient,
      "fetchRankedPage",
    ).mockResolvedValue(rankedPage(1, "First"));
    const fetchRankingIds = spyOn(
      rankingClient,
      "fetchRankingIds",
    ).mockResolvedValue({ albumIds: ["ranked-album"] });
    const fetchLibraryPage = spyOn(
      rankingClient,
      "fetchLibraryPage",
    ).mockResolvedValue(
      libraryPage([
        visitAlbum("ranked-album", "Ranked"),
        visitAlbum("open-album", "Open"),
      ]),
    );

    const { result } = renderRankingHook();

    await waitFor(() => {
      expect(result.current.rankedPage?.page).toBe(1);
    });

    act(() => {
      result.current.handleViewChange("unranked");
    });
    await waitFor(() => {
      expect(
        result.current.unrankedPage?.albums.map((album) => album.id),
      ).toEqual(["open-album"]);
    });
    expect(fetchLibraryPage).toHaveBeenCalledWith(0);

    fetchRankedPage.mockRestore();
    fetchRankingIds.mockRestore();
    fetchLibraryPage.mockRestore();
  });

  test("unranked Next walks further Library pages from the last loaded display page", async () => {
    const fetchRankedPage = spyOn(
      rankingClient,
      "fetchRankedPage",
    ).mockResolvedValue(rankedPage(1, "First"));
    const fetchRankingIds = spyOn(
      rankingClient,
      "fetchRankingIds",
    ).mockResolvedValue({ albumIds: [] });
    const firstLibraryPage = Array.from({ length: 20 }, (_, index) =>
      visitAlbum(`open-${index + 1}`, `Open ${index + 1}`),
    );
    const fetchLibraryPage = spyOn(
      rankingClient,
      "fetchLibraryPage",
    ).mockImplementation(async (offset) => {
      if (offset === 0) {
        return { albums: firstLibraryPage, nextOffset: 20 };
      }

      return libraryPage([visitAlbum("open-21", "Open 21")]);
    });

    const { result } = renderRankingHook();

    await waitFor(() => {
      expect(result.current.rankedPage?.page).toBe(1);
    });

    act(() => {
      result.current.handleViewChange("unranked");
    });
    await waitFor(() => {
      expect(result.current.unrankedPage?.albums).toHaveLength(20);
    });
    expect(result.current.canGoToNextUnranked).toBe(true);
    expect(result.current.unrankedPageNumber).toBe(1);

    act(() => {
      result.current.handleUnrankedNext();
    });
    await waitFor(() => {
      expect(
        result.current.unrankedPage?.albums.map((album) => album.id),
      ).toEqual(["open-21"]);
    });
    expect(result.current.canGoToPreviousUnranked).toBe(true);
    expect(result.current.unrankedPageNumber).toBe(2);
    expect(fetchLibraryPage).toHaveBeenCalledWith(20);

    fetchRankedPage.mockRestore();
    fetchRankingIds.mockRestore();
    fetchLibraryPage.mockRestore();
  });

  test("a failed unranked load can be retried by opening Unranked again", async () => {
    const fetchRankedPage = spyOn(
      rankingClient,
      "fetchRankedPage",
    ).mockResolvedValue(rankedPage(1, "First"));
    const fetchRankingIds = spyOn(
      rankingClient,
      "fetchRankingIds",
    ).mockResolvedValue({ albumIds: [] });
    let libraryAttempts = 0;
    const fetchLibraryPage = spyOn(
      rankingClient,
      "fetchLibraryPage",
    ).mockImplementation(async () => {
      libraryAttempts += 1;
      if (libraryAttempts === 1) {
        throw new rankingClient.AlbumRankingError("Spotify failed. Try again.");
      }
      return libraryPage([visitAlbum("open-album", "Open")]);
    });

    const { result } = renderRankingHook();

    await waitFor(() => {
      expect(result.current.rankedPage?.page).toBe(1);
    });

    act(() => {
      result.current.handleViewChange("unranked");
    });
    await waitFor(() => {
      expect(result.current.errorMessage).toBe("Spotify failed. Try again.");
    });
    expect(result.current.isLoading).toBe(false);

    act(() => {
      result.current.handleViewChange("unranked");
    });
    await waitFor(() => {
      expect(
        result.current.unrankedPage?.albums.map((album) => album.id),
      ).toEqual(["open-album"]);
    });
    expect(result.current.errorMessage).toBeNull();
    expect(libraryAttempts).toBe(2);

    fetchRankedPage.mockRestore();
    fetchRankingIds.mockRestore();
    fetchLibraryPage.mockRestore();
  });

  test("an unranked load error stays on unranked view", async () => {
    const fetchRankedPage = spyOn(
      rankingClient,
      "fetchRankedPage",
    ).mockResolvedValue(rankedPage(1, "First"));
    const fetchRankingIds = spyOn(
      rankingClient,
      "fetchRankingIds",
    ).mockResolvedValue({ albumIds: [] });
    const fetchLibraryPage = spyOn(
      rankingClient,
      "fetchLibraryPage",
    ).mockRejectedValue(
      new rankingClient.AlbumRankingError("Spotify failed. Try again."),
    );

    const { result } = renderRankingHook();

    await waitFor(() => {
      expect(result.current.rankedPage?.page).toBe(1);
    });

    act(() => {
      result.current.handleViewChange("unranked");
    });
    await waitFor(() => {
      expect(result.current.errorMessage).toBe("Spotify failed. Try again.");
    });

    act(() => {
      result.current.handleViewChange("ranked");
    });
    expect(result.current.errorMessage).toBeNull();
    expect(result.current.rankedPage?.page).toBe(1);

    fetchRankedPage.mockRestore();
    fetchRankingIds.mockRestore();
    fetchLibraryPage.mockRestore();
  });

  test("leaving Album ranking drops walked Library pages", async () => {
    const fetchRankedPage = spyOn(
      rankingClient,
      "fetchRankedPage",
    ).mockResolvedValue(rankedPage(1, "First"));
    const fetchRankingIds = spyOn(
      rankingClient,
      "fetchRankingIds",
    ).mockResolvedValue({ albumIds: [] });
    const fetchLibraryPage = spyOn(
      rankingClient,
      "fetchLibraryPage",
    ).mockResolvedValue(libraryPage([visitAlbum("open-album", "Open")]));

    const queryClient = rankingQueryClient();
    const firstVisit = renderRankingHook(queryClient);

    await waitFor(() => {
      expect(firstVisit.result.current.rankedPage?.page).toBe(1);
    });

    act(() => {
      firstVisit.result.current.handleViewChange("unranked");
    });
    await waitFor(() => {
      expect(firstVisit.result.current.unrankedPage?.albums).toHaveLength(1);
    });

    firstVisit.unmount();

    const secondVisit = renderRankingHook(queryClient);
    await waitFor(() => {
      expect(secondVisit.result.current.rankedPage?.page).toBe(1);
    });
    act(() => {
      secondVisit.result.current.handleViewChange("unranked");
    });
    await waitFor(() => {
      expect(secondVisit.result.current.unrankedPage?.albums).toHaveLength(1);
    });

    expect(fetchLibraryPage).toHaveBeenCalledTimes(2);

    fetchRankedPage.mockRestore();
    fetchRankingIds.mockRestore();
    fetchLibraryPage.mockRestore();
  });

  test("unranking while an Unranked load is in flight still shows the album after returning to Unranked", async () => {
    let rankingIds = ["album-1"];
    const firstIds = deferred<{ albumIds: string[] }>();
    const firstLibrary = deferred<LibraryAlbumsPage>();
    let idsCalls = 0;
    let libraryCalls = 0;

    const fetchRankedPage = spyOn(
      rankingClient,
      "fetchRankedPage",
    ).mockImplementation(async () =>
      rankingIds.length === 0
        ? { page: 1, pageCount: 0, total: 0, slots: [] }
        : rankedPage(1, "First"),
    );
    const fetchRankingIds = spyOn(
      rankingClient,
      "fetchRankingIds",
    ).mockImplementation(async () => {
      idsCalls += 1;
      if (idsCalls === 1) {
        return firstIds.promise;
      }
      return { albumIds: rankingIds };
    });
    const fetchLibraryPage = spyOn(
      rankingClient,
      "fetchLibraryPage",
    ).mockImplementation(async () => {
      libraryCalls += 1;
      if (libraryCalls === 1) {
        return firstLibrary.promise;
      }
      return libraryPage([visitAlbum("album-1", "First")]);
    });
    const unrankRelease = spyOn(
      rankingClient,
      "unrankRelease",
    ).mockImplementation(async () => {
      rankingIds = [];
    });

    const { result } = renderRankingHook();

    await waitFor(() => {
      expect(result.current.rankedPage?.page).toBe(1);
    });

    act(() => {
      result.current.handleViewChange("unranked");
    });
    await waitFor(() => {
      expect(fetchRankingIds).toHaveBeenCalledTimes(1);
    });

    act(() => {
      result.current.handleViewChange("ranked");
    });
    act(() => {
      result.current.handleUnrank("album-1");
    });
    await waitFor(() => {
      expect(result.current.rankedPage?.slots).toEqual([]);
    });

    firstIds.resolve({ albumIds: ["album-1"] });
    firstLibrary.resolve(libraryPage([visitAlbum("album-1", "First")]));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    act(() => {
      result.current.handleViewChange("unranked");
    });
    await waitFor(() => {
      expect(
        result.current.unrankedPage?.albums.map((album) => album.id),
      ).toEqual(["album-1"]);
    });

    fetchRankedPage.mockRestore();
    fetchRankingIds.mockRestore();
    fetchLibraryPage.mockRestore();
    unrankRelease.mockRestore();
  });

  test("unranking during the initial Unranked load still finishes that load", async () => {
    let rankingIds = ["album-1"];
    const firstIds = deferred<{ albumIds: string[] }>();
    const firstLibrary = deferred<LibraryAlbumsPage>();
    let idsCalls = 0;
    let libraryCalls = 0;

    const fetchRankedPage = spyOn(
      rankingClient,
      "fetchRankedPage",
    ).mockImplementation(async () =>
      rankingIds.length === 0
        ? { page: 1, pageCount: 0, total: 0, slots: [] }
        : rankedPage(1, "First"),
    );
    const fetchRankingIds = spyOn(
      rankingClient,
      "fetchRankingIds",
    ).mockImplementation(async () => {
      idsCalls += 1;
      if (idsCalls === 1) {
        return firstIds.promise;
      }
      return { albumIds: rankingIds };
    });
    const fetchLibraryPage = spyOn(
      rankingClient,
      "fetchLibraryPage",
    ).mockImplementation(async () => {
      libraryCalls += 1;
      if (libraryCalls === 1) {
        return firstLibrary.promise;
      }
      return libraryPage([visitAlbum("album-1", "First")]);
    });
    const unrankRelease = spyOn(
      rankingClient,
      "unrankRelease",
    ).mockImplementation(async () => {
      rankingIds = [];
    });

    const { result } = renderRankingHook();

    await waitFor(() => {
      expect(result.current.rankedPage?.page).toBe(1);
    });

    act(() => {
      result.current.handleViewChange("unranked");
    });
    await waitFor(() => {
      expect(fetchRankingIds).toHaveBeenCalledTimes(1);
    });
    expect(result.current.isLoading).toBe(true);

    act(() => {
      result.current.handleUnrank("album-1");
    });
    await waitFor(() => {
      expect(unrankRelease).toHaveBeenCalledWith("album-1");
    });

    firstIds.resolve({ albumIds: ["album-1"] });
    firstLibrary.resolve(libraryPage([visitAlbum("album-1", "First")]));

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
      expect(
        result.current.unrankedPage?.albums.map((album) => album.id),
      ).toEqual(["album-1"]);
    });

    fetchRankedPage.mockRestore();
    fetchRankingIds.mockRestore();
    fetchLibraryPage.mockRestore();
    unrankRelease.mockRestore();
  });

  test("Unrank updates the ranked page before the write finishes", async () => {
    let ranking = [
      { albumId: "album-1", title: "First" },
      { albumId: "album-2", title: "Second" },
    ];
    const pending = deferred<void>();
    const fetchRankedPage = spyOn(
      rankingClient,
      "fetchRankedPage",
    ).mockImplementation(async () => rankedPageWith(ranking));
    const unrankRelease = spyOn(
      rankingClient,
      "unrankRelease",
    ).mockImplementation(async (albumId) => {
      await pending.promise;
      ranking = ranking.filter((release) => release.albumId !== albumId);
    });

    const { result } = renderRankingHook();

    await waitFor(() => {
      expect(result.current.rankedPage?.slots).toHaveLength(2);
    });

    act(() => {
      result.current.handleUnrank("album-1");
    });

    await waitFor(() => {
      expect(result.current.rankedPage?.slots).toEqual([
        expect.objectContaining({ albumId: "album-2", rank: 1 }),
      ]);
    });
    expect(result.current.isLoading).toBe(false);

    pending.resolve();
    await waitFor(() => {
      expect(unrankRelease).toHaveBeenCalledWith("album-1");
    });

    fetchRankedPage.mockRestore();
    unrankRelease.mockRestore();
  });

  test("Place reorders the ranked page before the write finishes", async () => {
    let ranking = [
      { albumId: "album-1", title: "First" },
      { albumId: "album-2", title: "Second" },
    ];
    const pending = deferred<void>();
    const fetchRankedPage = spyOn(
      rankingClient,
      "fetchRankedPage",
    ).mockImplementation(async () => rankedPageWith(ranking));
    const placeRelease = spyOn(
      rankingClient,
      "placeRelease",
    ).mockImplementation(async (albumId, position) => {
      await pending.promise;
      ranking = ranking.filter((release) => release.albumId !== albumId);
      ranking.splice(position - 1, 0, {
        albumId,
        title: albumId === "album-1" ? "First" : "Second",
      });
    });

    const { result } = renderRankingHook();

    await waitFor(() => {
      expect(result.current.rankedPage?.slots).toHaveLength(2);
    });

    const firstSlot = result.current.rankedPage?.slots[0];
    if (!firstSlot) {
      throw new Error("Expected a ranked release to hold.");
    }
    act(() => {
      result.current.handleHoldRanked(firstSlot);
    });
    act(() => {
      result.current.handlePlaceHere(2);
    });

    await waitFor(() => {
      expect(
        result.current.rankedPage?.slots.map((slot) => slot.albumId),
      ).toEqual(["album-2", "album-1"]);
    });
    expect(result.current.isLoading).toBe(false);

    pending.resolve();
    await waitFor(() => {
      expect(placeRelease).toHaveBeenCalledWith("album-1", 2);
    });

    fetchRankedPage.mockRestore();
    placeRelease.mockRestore();
  });

  test("dragging a ranked row reorders the list before drop", async () => {
    const fetchRankedPage = spyOn(
      rankingClient,
      "fetchRankedPage",
    ).mockResolvedValue(
      rankedPageWith([
        { albumId: "album-1", title: "First" },
        { albumId: "album-2", title: "Second" },
      ]),
    );
    const placeRelease = spyOn(rankingClient, "placeRelease").mockResolvedValue(
      undefined,
    );

    const { result } = renderRankingHook();

    await waitFor(() => {
      expect(result.current.rankedPage?.slots).toHaveLength(2);
    });

    act(() => {
      result.current.handleDragStart("album-1");
    });
    act(() => {
      result.current.handleDragOverSlot(1);
    });

    expect(
      result.current.rankedPage?.slots.map((slot) => slot.albumId),
    ).toEqual(["album-2", "album-1"]);
    expect(placeRelease).not.toHaveBeenCalled();

    act(() => {
      result.current.handleDropReorder();
    });
    await waitFor(() => {
      expect(placeRelease).toHaveBeenCalledWith("album-1", 2);
    });

    fetchRankedPage.mockRestore();
    placeRelease.mockRestore();
  });

  test("Place here hides gaps that would leave the held Release in place", async () => {
    const fetchRankedPage = spyOn(
      rankingClient,
      "fetchRankedPage",
    ).mockResolvedValue(
      rankedPageWith([
        { albumId: "album-1", title: "First" },
        { albumId: "album-2", title: "Second" },
      ]),
    );

    const { result } = renderRankingHook();

    await waitFor(() => {
      expect(result.current.rankedPage?.slots).toHaveLength(2);
    });

    const firstSlot = result.current.rankedPage?.slots[0];
    if (!firstSlot) {
      throw new Error("Expected a ranked release to hold.");
    }
    act(() => {
      result.current.handleHoldRanked(firstSlot);
    });

    expect(result.current.placeHereGaps).toEqual([2]);

    fetchRankedPage.mockRestore();
  });

  test("unranked stays loading while Next fetches the next page and ignores Previous", async () => {
    const fetchRankedPage = spyOn(
      rankingClient,
      "fetchRankedPage",
    ).mockResolvedValue(rankedPage(1, "First"));
    const fetchRankingIds = spyOn(
      rankingClient,
      "fetchRankingIds",
    ).mockResolvedValue({ albumIds: [] });
    const firstLibraryPage = Array.from({ length: 20 }, (_, index) =>
      visitAlbum(`open-${index + 1}`, `Open ${index + 1}`),
    );
    const secondLibraryPage = Array.from({ length: 20 }, (_, index) =>
      visitAlbum(`open-${index + 21}`, `Open ${index + 21}`),
    );
    const thirdLibraryPage = deferred<LibraryAlbumsPage>();
    const fetchLibraryPage = spyOn(
      rankingClient,
      "fetchLibraryPage",
    ).mockImplementation(async (offset) => {
      if (offset === 0) {
        return { albums: firstLibraryPage, nextOffset: 20 };
      }
      if (offset === 20) {
        return { albums: secondLibraryPage, nextOffset: 40 };
      }
      return thirdLibraryPage.promise;
    });

    const { result } = renderRankingHook();

    await waitFor(() => {
      expect(result.current.rankedPage?.page).toBe(1);
    });

    act(() => {
      result.current.handleViewChange("unranked");
    });
    await waitFor(() => {
      expect(result.current.unrankedPageNumber).toBe(1);
      expect(result.current.isLoading).toBe(false);
    });

    act(() => {
      result.current.handleUnrankedNext();
    });
    await waitFor(() => {
      expect(result.current.unrankedPageNumber).toBe(2);
      expect(result.current.isLoading).toBe(false);
    });

    act(() => {
      result.current.handleUnrankedNext();
    });
    await waitFor(() => {
      expect(result.current.isLoading).toBe(true);
    });

    act(() => {
      result.current.handleUnrankedPrevious();
    });
    expect(result.current.unrankedPageNumber).toBe(2);

    thirdLibraryPage.resolve(libraryPage([visitAlbum("open-41", "Open 41")]));
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
      expect(result.current.unrankedPageNumber).toBe(3);
    });

    fetchRankedPage.mockRestore();
    fetchRankingIds.mockRestore();
    fetchLibraryPage.mockRestore();
  });

  test("placing a held release from an earlier page before rank 21 shifts the target position down", async () => {
    const fetchRankedPage = spyOn(
      rankingClient,
      "fetchRankedPage",
    ).mockImplementation(async (page) => {
      if (page === 1) {
        return {
          page: 1,
          pageCount: 2,
          total: 22,
          slots: [
            {
              kind: "available",
              rank: 5,
              albumId: "album-5",
              title: "Fifth",
              artists: ["Artist"],
              year: 2020,
              type: "album",
              listenUrl: "https://open.spotify.com/album/album-5",
              inLibrary: true,
            },
          ],
        };
      }
      return {
        page: 2,
        pageCount: 2,
        total: 22,
        slots: [
          {
            kind: "available",
            rank: 21,
            albumId: "album-21",
            title: "Twenty-first",
            artists: ["Artist"],
            year: 2020,
            type: "album",
            listenUrl: "https://open.spotify.com/album/album-21",
            inLibrary: true,
          },
          {
            kind: "available",
            rank: 22,
            albumId: "album-22",
            title: "Twenty-second",
            artists: ["Artist"],
            year: 2020,
            type: "album",
            listenUrl: "https://open.spotify.com/album/album-22",
            inLibrary: true,
          },
        ],
      };
    });
    const placeRelease = spyOn(rankingClient, "placeRelease").mockResolvedValue(
      undefined,
    );

    const { result } = renderRankingHook();

    await waitFor(() => {
      expect(result.current.rankedPage?.slots[0]?.albumId).toBe("album-5");
    });

    const heldSlot = result.current.rankedPage?.slots[0];
    if (!heldSlot) {
      throw new Error("Expected a ranked release to hold.");
    }
    act(() => {
      result.current.handleHoldRanked(heldSlot);
      result.current.handlePageChange(2);
    });
    await waitFor(() => {
      expect(result.current.rankedPage?.slots[0]?.albumId).toBe("album-21");
    });

    act(() => {
      result.current.handlePlaceHere(0);
    });
    await waitFor(() => {
      expect(placeRelease).toHaveBeenCalledWith("album-5", 20);
    });

    fetchRankedPage.mockRestore();
    placeRelease.mockRestore();
  });

  test("a failed drag reorder rolls back to the pre-drop order even when reconciliation fails", async () => {
    let fetchAttempts = 0;
    const fetchRankedPage = spyOn(
      rankingClient,
      "fetchRankedPage",
    ).mockImplementation(async () => {
      fetchAttempts += 1;
      if (fetchAttempts === 1) {
        return rankedPageWith([
          { albumId: "album-1", title: "First" },
          { albumId: "album-2", title: "Second" },
        ]);
      }
      throw new rankingClient.AlbumRankingError("Spotify failed. Try again.");
    });
    const placeRelease = spyOn(rankingClient, "placeRelease").mockRejectedValue(
      new rankingClient.AlbumRankingError("Save failed."),
    );

    const { result } = renderRankingHook();

    await waitFor(() => {
      expect(
        result.current.rankedPage?.slots.map((slot) => slot.albumId),
      ).toEqual(["album-1", "album-2"]);
    });

    act(() => {
      result.current.handleDragStart("album-1");
    });
    act(() => {
      result.current.handleDragOverSlot(1);
    });
    act(() => {
      result.current.handleDropReorder();
    });

    await waitFor(() => {
      expect(placeRelease).toHaveBeenCalledWith("album-1", 2);
      expect(result.current.rankingWritePending).toBe(false);
    });
    expect(
      result.current.rankedPage?.slots.map((slot) => slot.albumId),
    ).toEqual(["album-1", "album-2"]);

    fetchRankedPage.mockRestore();
    placeRelease.mockRestore();
  });

  test("Place here gaps follow the held release's shifted rank after another release is unranked", async () => {
    let ranking = [
      { albumId: "album-a", title: "A" },
      { albumId: "album-b", title: "B" },
      { albumId: "album-c", title: "C" },
    ];
    const fetchRankedPage = spyOn(
      rankingClient,
      "fetchRankedPage",
    ).mockImplementation(async () => rankedPageWith(ranking));
    const unrankRelease = spyOn(
      rankingClient,
      "unrankRelease",
    ).mockImplementation(async (albumId) => {
      ranking = ranking.filter((release) => release.albumId !== albumId);
    });

    const { result } = renderRankingHook();

    await waitFor(() => {
      expect(result.current.rankedPage?.slots).toHaveLength(3);
    });

    const secondSlot = result.current.rankedPage?.slots[1];
    if (!secondSlot) {
      throw new Error("Expected a second ranked release to hold.");
    }
    act(() => {
      result.current.handleHoldRanked(secondSlot);
    });
    expect(result.current.placeHereGaps).toEqual([0, 3]);

    act(() => {
      result.current.handleUnrank("album-a");
    });
    await waitFor(() => {
      expect(
        result.current.rankedPage?.slots.map((slot) => slot.albumId),
      ).toEqual(["album-b", "album-c"]);
    });

    expect(result.current.holder?.rank).toBe(1);
    expect(result.current.placeHereGaps).toEqual([2]);

    fetchRankedPage.mockRestore();
    unrankRelease.mockRestore();
  });

  test("unranking a release ahead of an off-page holder shifts its rank and hides the no-op gap", async () => {
    let ranking = Array.from({ length: 22 }, (_, index) => ({
      albumId: `album-${index + 1}`,
      title: `Album ${index + 1}`,
    }));
    const pending = deferred<void>();
    const fetchRankedPage = spyOn(
      rankingClient,
      "fetchRankedPage",
    ).mockImplementation(async (page) => pagedRanking(ranking, page));
    const fetchRankingIds = spyOn(
      rankingClient,
      "fetchRankingIds",
    ).mockImplementation(async () => ({
      albumIds: ranking.map((release) => release.albumId),
    }));
    const unrankRelease = spyOn(
      rankingClient,
      "unrankRelease",
    ).mockImplementation(async (albumId) => {
      await pending.promise;
      ranking = ranking.filter((release) => release.albumId !== albumId);
    });

    const { result } = renderRankingHook();

    await waitFor(() => {
      expect(result.current.rankedPage?.page).toBe(1);
    });

    act(() => {
      result.current.handlePageChange(2);
    });
    await waitFor(() => {
      expect(result.current.rankedPage?.slots[1]?.albumId).toBe("album-22");
    });

    const heldSlot = result.current.rankedPage?.slots[1];
    if (!heldSlot) {
      throw new Error("Expected album-22 to hold.");
    }
    act(() => {
      result.current.handleHoldRanked(heldSlot);
      result.current.handlePageChange(1);
    });
    await waitFor(() => {
      expect(result.current.rankedPage?.page).toBe(1);
    });
    expect(result.current.holder?.rank).toBe(22);
    expect(result.current.placeHereGaps).toContain(20);

    act(() => {
      result.current.handleUnrank("album-5");
    });
    await waitFor(() => {
      expect(result.current.holder?.rank).toBe(21);
    });

    pending.resolve();
    await waitFor(() => {
      expect(result.current.rankingWritePending).toBe(false);
    });

    expect(result.current.holder?.rank).toBe(21);
    expect(result.current.placeHereGaps).not.toContain(20);
    expect(result.current.placeHereGaps).toContain(19);
    expect(fetchRankingIds).toHaveBeenCalledTimes(1);

    fetchRankedPage.mockRestore();
    fetchRankingIds.mockRestore();
    unrankRelease.mockRestore();
  });

  test("a failed unrank ahead of an off-page holder rolls back when uncommitted", async () => {
    const ranking = Array.from({ length: 22 }, (_, index) => ({
      albumId: `album-${index + 1}`,
      title: `Album ${index + 1}`,
    }));
    const fetchRankedPage = spyOn(
      rankingClient,
      "fetchRankedPage",
    ).mockImplementation(async (page) => pagedRanking(ranking, page));
    const fetchRankingIds = spyOn(
      rankingClient,
      "fetchRankingIds",
    ).mockImplementation(async () => ({
      albumIds: ranking.map((release) => release.albumId),
    }));
    const unrankRelease = spyOn(
      rankingClient,
      "unrankRelease",
    ).mockRejectedValue(
      new rankingClient.AlbumRankingError("Spotify failed. Try again."),
    );

    const { result } = renderRankingHook();

    await waitFor(() => {
      expect(result.current.rankedPage?.page).toBe(1);
    });

    act(() => {
      result.current.handlePageChange(2);
    });
    await waitFor(() => {
      expect(result.current.rankedPage?.slots[1]?.albumId).toBe("album-22");
    });

    const heldSlot = result.current.rankedPage?.slots[1];
    if (!heldSlot) {
      throw new Error("Expected album-22 to hold.");
    }
    act(() => {
      result.current.handleHoldRanked(heldSlot);
      result.current.handlePageChange(1);
    });
    await waitFor(() => {
      expect(result.current.rankedPage?.page).toBe(1);
    });

    act(() => {
      result.current.handleUnrank("album-5");
    });
    await waitFor(() => {
      expect(result.current.rankingWritePending).toBe(false);
    });

    expect(result.current.holder?.rank).toBe(22);
    expect(result.current.placeHereGaps).toContain(20);
    expect(result.current.errorMessage).toBe("Spotify failed. Try again.");

    fetchRankedPage.mockRestore();
    fetchRankingIds.mockRestore();
    unrankRelease.mockRestore();
  });

  test("a committed unrank that still errors reconciles an off-page holder's rank", async () => {
    let ranking = Array.from({ length: 22 }, (_, index) => ({
      albumId: `album-${index + 1}`,
      title: `Album ${index + 1}`,
    }));
    const fetchRankedPage = spyOn(
      rankingClient,
      "fetchRankedPage",
    ).mockImplementation(async (page) => pagedRanking(ranking, page));
    const fetchRankingIds = spyOn(
      rankingClient,
      "fetchRankingIds",
    ).mockImplementation(async () => ({
      albumIds: ranking.map((release) => release.albumId),
    }));
    const unrankRelease = spyOn(
      rankingClient,
      "unrankRelease",
    ).mockImplementation(async (albumId) => {
      ranking = ranking.filter((release) => release.albumId !== albumId);
      throw new rankingClient.AlbumRankingError("Spotify failed. Try again.");
    });

    const { result } = renderRankingHook();

    await waitFor(() => {
      expect(result.current.rankedPage?.page).toBe(1);
    });

    act(() => {
      result.current.handlePageChange(2);
    });
    await waitFor(() => {
      expect(result.current.rankedPage?.slots[1]?.albumId).toBe("album-22");
    });

    const heldSlot = result.current.rankedPage?.slots[1];
    if (!heldSlot) {
      throw new Error("Expected album-22 to hold.");
    }
    act(() => {
      result.current.handleHoldRanked(heldSlot);
      result.current.handlePageChange(1);
    });
    await waitFor(() => {
      expect(result.current.rankedPage?.page).toBe(1);
    });

    act(() => {
      result.current.handleUnrank("album-5");
    });
    await waitFor(() => {
      expect(result.current.rankingWritePending).toBe(false);
    });

    expect(result.current.holder?.rank).toBe(21);
    expect(result.current.placeHereGaps).not.toContain(20);
    expect(result.current.errorMessage).toBe("Spotify failed. Try again.");

    fetchRankedPage.mockRestore();
    fetchRankingIds.mockRestore();
    unrankRelease.mockRestore();
  });

  test("unranking a release behind an off-page holder keeps its rank unchanged", async () => {
    let ranking = Array.from({ length: 22 }, (_, index) => ({
      albumId: `album-${index + 1}`,
      title: `Album ${index + 1}`,
    }));
    const fetchRankedPage = spyOn(
      rankingClient,
      "fetchRankedPage",
    ).mockImplementation(async (page) => pagedRanking(ranking, page));
    const fetchRankingIds = spyOn(
      rankingClient,
      "fetchRankingIds",
    ).mockImplementation(async () => ({
      albumIds: ranking.map((release) => release.albumId),
    }));
    const unrankRelease = spyOn(
      rankingClient,
      "unrankRelease",
    ).mockImplementation(async (albumId) => {
      ranking = ranking.filter((release) => release.albumId !== albumId);
    });

    const { result } = renderRankingHook();

    await waitFor(() => {
      expect(result.current.rankedPage?.slots[4]?.albumId).toBe("album-5");
    });

    const heldSlot = result.current.rankedPage?.slots[4];
    if (!heldSlot) {
      throw new Error("Expected album-5 to hold.");
    }
    act(() => {
      result.current.handleHoldRanked(heldSlot);
      result.current.handlePageChange(2);
    });
    await waitFor(() => {
      expect(result.current.rankedPage?.slots[1]?.albumId).toBe("album-22");
    });

    act(() => {
      result.current.handleUnrank("album-22");
    });
    await waitFor(() => {
      expect(result.current.rankingWritePending).toBe(false);
    });

    expect(result.current.holder?.rank).toBe(5);

    fetchRankedPage.mockRestore();
    fetchRankingIds.mockRestore();
    unrankRelease.mockRestore();
  });

  test("choosing a search hit puts that Release in the holder and clears hits", async () => {
    const fetchRankedPage = spyOn(
      rankingClient,
      "fetchRankedPage",
    ).mockResolvedValue(rankedPage(1, "First"));
    const hit = {
      albumId: "4aawyAB9vmqN3uQ7FjRGTy",
      title: "Global Warming",
      artists: ["Pitbull"],
      coverUrl: "https://example.com/gw.jpg",
      listenUrl: "https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy",
      rank: 7,
      year: 2012,
      type: "album" as const,
      inLibrary: false,
    };
    const searchReleases = spyOn(
      rankingClient,
      "searchReleases",
    ).mockResolvedValue({ hits: [hit] });

    const { result } = renderRankingHook();

    await waitFor(() => {
      expect(result.current.rankedPage?.page).toBe(1);
    });

    act(() => {
      result.current.lookup.setInput("Global");
    });
    expect(result.current.lookup.action).toBe("search");
    act(() => {
      result.current.lookup.submit();
    });

    await waitFor(() => {
      expect(result.current.lookup.hits).toEqual([hit]);
      expect(result.current.lookup.popoverOpen).toBe(true);
    });
    expect(searchReleases).toHaveBeenCalledWith("Global");

    act(() => {
      result.current.lookup.dismiss();
    });
    expect(result.current.lookup.popoverOpen).toBe(false);

    act(() => {
      result.current.lookup.openPopover();
    });
    expect(result.current.lookup.popoverOpen).toBe(true);

    act(() => {
      result.current.lookup.holdHit(hit);
    });

    expect(result.current.holder).toEqual(hit);
    expect(result.current.lookup.hits).toEqual([]);
    expect(result.current.lookup.hasSearched).toBe(false);
    expect(result.current.lookup.popoverOpen).toBe(false);

    fetchRankedPage.mockRestore();
    searchReleases.mockRestore();
  });

  test("auto-detected paste puts that Release in the holder and a bad paste leaves the holder untouched", async () => {
    const fetchRankedPage = spyOn(
      rankingClient,
      "fetchRankedPage",
    ).mockResolvedValue(rankedPage(1, "First"));
    const pastedRelease = {
      albumId: "4aawyAB9vmqN3uQ7FjRGTy",
      title: "Global Warming",
      artists: ["Pitbull"],
      coverUrl: "https://example.com/gw.jpg",
      listenUrl: "https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy",
      rank: null,
      year: 2012,
      type: "album" as const,
      inLibrary: false,
    };
    const resolvePastedRelease = spyOn(
      rankingClient,
      "resolvePastedRelease",
    ).mockImplementation(async (input) => {
      if (input.includes("/track/")) {
        throw new rankingClient.AlbumRankingError(
          "Not a Spotify album link, URI, or ID.",
        );
      }
      return pastedRelease;
    });

    const { result } = renderRankingHook();

    await waitFor(() => {
      expect(result.current.rankedPage?.page).toBe(1);
    });

    act(() => {
      result.current.lookup.setInput(
        "https://open.spotify.com/track/4aawyAB9vmqN3uQ7FjRGTy",
      );
    });
    expect(result.current.lookup.action).toBe("paste");
    act(() => {
      result.current.lookup.submit();
    });

    await waitFor(() => {
      expect(result.current.lookup.errorMessage).toBe(
        "Not a Spotify album link, URI, or ID.",
      );
    });
    expect(result.current.holder).toBeNull();

    act(() => {
      result.current.lookup.setInput(
        "https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy",
      );
    });
    expect(result.current.lookup.action).toBe("paste");
    expect(result.current.lookup.errorMessage).toBeNull();
    act(() => {
      result.current.lookup.submit();
    });

    await waitFor(() => {
      expect(result.current.holder).toEqual(pastedRelease);
    });
    expect(result.current.lookup.input).toBe("");
    expect(resolvePastedRelease).toHaveBeenCalledWith(
      "https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy",
    );

    fetchRankedPage.mockRestore();
    resolvePastedRelease.mockRestore();
  });
});

function renderRankingHook(queryClient = rankingQueryClient()) {
  return renderHook(() => useAlbumRanking(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });
}

function rankingQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

function visitAlbum(id: string, title: string): Album {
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

function libraryPage(albums: Album[]): LibraryAlbumsPage {
  return { albums, nextOffset: null };
}

function rankedPage(page: number, title: string): RankedPageResponse {
  return {
    page,
    pageCount: 2,
    total: 21,
    slots: [
      {
        kind: "available",
        rank: page,
        albumId: `album-${page}`,
        title,
        artists: ["Artist"],
        year: 2020,
        type: "album",
        listenUrl: `https://open.spotify.com/album/album-${page}`,
        inLibrary: true,
      },
    ],
  };
}

function rankedPageWith(
  releases: { albumId: string; title: string }[],
): RankedPageResponse {
  return {
    page: 1,
    pageCount: 1,
    total: releases.length,
    slots: releases.map((release, index) => ({
      kind: "available" as const,
      rank: index + 1,
      albumId: release.albumId,
      title: release.title,
      artists: ["Artist"],
      year: 2020,
      type: "album" as const,
      listenUrl: `https://open.spotify.com/album/${release.albumId}`,
      inLibrary: true,
    })),
  };
}

function pagedRanking(
  releases: { albumId: string; title: string }[],
  page: number,
): RankedPageResponse {
  const pageSize = 20;
  const pageCount =
    releases.length === 0 ? 0 : Math.ceil(releases.length / pageSize);
  const safePage = pageCount === 0 ? 1 : Math.min(Math.max(page, 1), pageCount);
  const start = (safePage - 1) * pageSize;
  return {
    page: safePage,
    pageCount,
    total: releases.length,
    slots: releases.slice(start, start + pageSize).map((release, index) => ({
      kind: "available" as const,
      rank: start + index + 1,
      albumId: release.albumId,
      title: release.title,
      artists: ["Artist"],
      year: 2020,
      type: "album" as const,
      listenUrl: `https://open.spotify.com/album/${release.albumId}`,
      inLibrary: true,
    })),
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}
