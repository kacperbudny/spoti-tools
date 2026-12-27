import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { useRandomAlbum } from "@/components/random-album/use-random-album";
import * as rankingClient from "@/lib/album-ranking/client";
import { AlbumRankingError } from "@/lib/album-ranking/client";
import type { Album } from "@/lib/random-album/album";
import * as libraryClient from "@/lib/random-album/client";

afterEach(() => {
  cleanup();
});

describe("useRandomAlbum", () => {
  test("a retry ignores library progress from a draw whose ranking already failed", async () => {
    const firstLibrary = deferred<Album[]>();
    const secondLibrary = deferred<Album[]>();
    let firstProgress: ((loaded: number, total: number) => void) | undefined;
    let secondProgress: ((loaded: number, total: number) => void) | undefined;
    let libraryCalls = 0;

    const fetchSpotifyLibrary = spyOn(
      libraryClient,
      "fetchSpotifyLibrary",
    ).mockImplementation(async (onProgress) => {
      libraryCalls += 1;
      if (libraryCalls === 1) {
        firstProgress = onProgress;
        return firstLibrary.promise;
      }

      secondProgress = onProgress;
      return secondLibrary.promise;
    });
    const fetchRankingIds = spyOn(
      rankingClient,
      "fetchRankingIds",
    ).mockRejectedValueOnce(
      new AlbumRankingError("Could not load ranking. Try again."),
    );

    const { result } = renderRandomAlbumHook();

    act(() => {
      result.current.handleDraw();
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
      expect(result.current.errorMessage).toBe(
        "Could not load ranking. Try again.",
      );
    });

    act(() => {
      firstProgress?.(80, 100);
    });
    expect(result.current.progress).toBeNull();

    fetchRankingIds.mockResolvedValue({ albumIds: ["night-drive"] });

    act(() => {
      result.current.handleDraw();
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(true);
      expect(secondProgress).toBeDefined();
    });

    act(() => {
      secondProgress?.(10, 50);
    });
    expect(result.current.progress).toEqual({ loaded: 10, total: 50 });

    act(() => {
      firstProgress?.(90, 100);
    });
    expect(result.current.progress).toEqual({ loaded: 10, total: 50 });

    secondLibrary.resolve([nightDrive]);
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
      expect(result.current.currentPick?.id).toBe("night-drive");
    });

    firstLibrary.resolve([nightDrive]);
    fetchSpotifyLibrary.mockRestore();
    fetchRankingIds.mockRestore();
  });
});

function renderRandomAlbumHook() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return renderHook(() => useRandomAlbum(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

const nightDrive: Album = {
  id: "night-drive",
  title: "Night Drive",
  artists: ["Neon Roads"],
  year: 2022,
  type: "album",
  coverUrl: "https://example.com/night-drive.jpg",
  listenUrl: "https://open.spotify.com/album/night-drive",
};
