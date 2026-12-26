import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { useAlbumRanking } from "@/components/album-ranking/use-album-ranking";
import * as rankingClient from "@/lib/album-ranking/client";
import type { RankedPageResponse } from "@/lib/album-ranking/ranked-page-response";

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
