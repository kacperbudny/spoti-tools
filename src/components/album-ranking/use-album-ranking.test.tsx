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

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}
