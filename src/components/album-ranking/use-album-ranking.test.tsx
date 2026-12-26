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

  test("Unrank replaces the ranked page and drops other visit pages", async () => {
    const fetchRankedPage = spyOn(
      rankingClient,
      "fetchRankedPage",
    ).mockImplementation(async (page) =>
      rankedPage(page, page === 1 ? "First" : "Second"),
    );
    const unrankRelease = spyOn(
      rankingClient,
      "unrankRelease",
    ).mockResolvedValue(rankedPage(1, "After unrank"));

    const { result } = renderRankingHook();

    await waitFor(() => {
      expect(result.current.rankedPage?.page).toBe(1);
    });

    act(() => {
      result.current.handlePageChange(2);
    });
    await waitFor(() => {
      expect(result.current.rankedPage?.page).toBe(2);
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
      expect(result.current.rankedPage?.page).toBe(2);
    });

    expect(unrankRelease).toHaveBeenCalledWith("album-1", 1);
    expect(fetchRankedPage).toHaveBeenCalledTimes(3);

    fetchRankedPage.mockRestore();
    unrankRelease.mockRestore();
  });

  test("a slower earlier Unrank does not restore a release a later Unrank already removed", async () => {
    const fetchRankedPage = spyOn(
      rankingClient,
      "fetchRankedPage",
    ).mockResolvedValue(
      rankedPageWith([
        { albumId: "album-1", title: "First" },
        { albumId: "album-2", title: "Second" },
      ]),
    );

    const firstUnrank = deferred<RankedPageResponse>();
    const secondUnrank = deferred<RankedPageResponse>();
    const unrankRelease = spyOn(
      rankingClient,
      "unrankRelease",
    ).mockImplementation((albumId) => {
      if (albumId === "album-1") {
        return firstUnrank.promise;
      }
      return secondUnrank.promise;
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
      expect(unrankRelease).toHaveBeenCalledWith("album-1", 1);
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    if (unrankRelease.mock.calls.some(([albumId]) => albumId === "album-2")) {
      secondUnrank.resolve(rankedPageWith([]));
      await waitFor(() => {
        expect(result.current.rankedPage?.slots).toEqual([]);
      });
      firstUnrank.resolve(
        rankedPageWith([{ albumId: "album-2", title: "Second" }]),
      );
      await act(async () => {
        await Promise.resolve();
      });
    } else {
      firstUnrank.resolve(
        rankedPageWith([{ albumId: "album-2", title: "Second" }]),
      );
      await waitFor(() => {
        expect(unrankRelease).toHaveBeenCalledWith("album-2", 1);
      });
      secondUnrank.resolve(rankedPageWith([]));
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
