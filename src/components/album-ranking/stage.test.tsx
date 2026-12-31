import { afterEach, describe, expect, mock, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { HeldRelease } from "@/components/album-ranking/held-release";
import type {
  AlbumRankingView,
  useAlbumRanking,
} from "@/components/album-ranking/use-album-ranking";
import { DEFAULT_ALBUM_TYPE_SELECTION } from "@/lib/random-album/album-types";

let stage = defaultStage();

mock.module("@/components/album-ranking/use-album-ranking", () => ({
  useAlbumRanking: () => stage,
}));

const { AlbumRankingStage } = await import("@/components/album-ranking/stage");

afterEach(() => {
  cleanup();
  stage = defaultStage();
});

describe("AlbumRankingStage", () => {
  test("ranked view shows Pick random", () => {
    render(<AlbumRankingStage />);

    expect(
      screen.getByRole("link", { name: "Pick random" }).getAttribute("href"),
    ).toBe("/app/random-album?mode=ranked&draw=1");
  });

  test("empty ranking disables Pick random", () => {
    stage = defaultStage({ pickRandomDisabled: true });
    render(<AlbumRankingStage />);

    expect(
      (screen.getByRole("button", { name: "Pick random" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(screen.queryByRole("link", { name: "Pick random" })).toBeNull();
  });

  test("saving ranking shows Saving", () => {
    stage = defaultStage({ rankingWritePending: true });
    render(<AlbumRankingStage />);

    expect(screen.getByText("Saving")).toBeTruthy();
    expect(screen.queryByText("Saving ranking…")).toBeNull();
  });

  test("dragging the held release into an empty ranking keeps the drop target mounted", () => {
    const handleDropReorder = mock(() => {});
    stage = defaultStage({
      rankedPage: { page: 1, pageCount: 0, total: 0, slots: [] },
      holder: heldRelease,
      draggingId: heldRelease.albumId,
      placeHereGaps: [],
      handleDropReorder,
    });
    render(<AlbumRankingStage />);

    const dropTarget = screen.getByRole("button", { name: "Place here" });
    fireEvent.drop(dropTarget);
    expect(handleDropReorder).toHaveBeenCalledTimes(1);
  });

  test("dragging an unavailable ranked row while holding another release shows the unavailable ghost", () => {
    stage = defaultStage({
      rankedPage: {
        page: 1,
        pageCount: 1,
        total: 1,
        slots: [
          {
            kind: "unavailable",
            rank: 1,
            albumId: "missing-1",
            listenUrl: null,
            inLibrary: true,
          },
        ],
      },
      holder: heldRelease,
      draggingId: "missing-1",
    });
    render(<AlbumRankingStage />);

    const dragHandle = screen.getByRole("button", { name: "Drag to reorder" });
    fireEvent.dragStart(dragHandle, {
      clientX: 120,
      clientY: 200,
      dataTransfer: {
        setData: () => {},
        setDragImage: () => {},
        effectAllowed: "move",
      },
    });

    expect(
      screen.getAllByText("Spotify is not serving this release."),
    ).toHaveLength(2);
    expect(screen.getAllByText(heldRelease.title ?? "")).toHaveLength(1);
    expect(screen.getAllByText("Neon Roads")).toHaveLength(1);
  });
});

function defaultStage(
  overrides: Partial<ReturnType<typeof useAlbumRanking>> = {},
): ReturnType<typeof useAlbumRanking> {
  return {
    view: "ranked" as AlbumRankingView,
    rankedPage: null,
    unrankedPage: null,
    unrankedSelection: DEFAULT_ALBUM_TYPE_SELECTION,
    holder: null,
    draggingId: null,
    placeHereGaps: [],
    errorMessage: null,
    isLoading: false,
    rankingWritePending: false,
    unrankingId: null,
    unrankedPageNumber: 1,
    canGoToPreviousUnranked: false,
    canGoToNextUnranked: false,
    handleUnrank: mock(() => {}),
    handleRank: mock(() => {}),
    handleHoldRanked: mock(() => {}),
    handleClearHolder: mock(() => {}),
    handlePlaceHere: mock(() => {}),
    handleDragOverSlot: mock(() => {}),
    handleDropReorder: mock(() => {}),
    handleDropOnHolder: mock(() => {}),
    handleDragStart: mock(() => {}),
    handleDragEnd: mock(() => {}),
    handlePageChange: mock(() => {}),
    handleViewChange: mock(() => {}),
    handleUnrankedTypeToggle: mock(() => {}),
    handleUnrankedPrevious: mock(() => {}),
    handleUnrankedNext: mock(() => {}),
    pickRandomHref: "/app/random-album?mode=ranked&draw=1",
    pickRandomDisabled: false,
    ...overrides,
  };
}

const heldRelease: HeldRelease = {
  albumId: "night-drive",
  title: "Night Drive",
  artists: ["Neon Roads"],
  coverUrl: "https://example.com/night-drive.jpg",
  listenUrl: "https://open.spotify.com/album/night-drive",
  rank: null,
  year: 2022,
  type: "album",
  inLibrary: true,
};
