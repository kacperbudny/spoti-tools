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

  test.each([
    "ranked",
    "unranked",
  ] as const)("empty holder shows the unified search and paste bar on %s view", (view) => {
    stage = defaultStage({ view });
    render(<AlbumRankingStage />);

    expect(
      screen.getByPlaceholderText(
        "Search Spotify albums or paste a link, URI, or ID…",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Search" })).toBeTruthy();
  });

  test("recognized paste format switches the holder action to Hold", () => {
    stage = defaultStage({
      lookup: defaultLookup({
        action: "paste",
        input: "https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy",
      }),
    });
    render(<AlbumRankingStage />);

    expect(screen.getByRole("button", { name: "Hold" })).toBeTruthy();
  });

  test("search hits appear in a hovering popover with cover, title, artists, year, type, and Ranked markers", () => {
    const holdHit = mock(() => {});
    const dismiss = mock(() => {});
    const rankedHit = {
      albumId: "ranked-1",
      title: "Midnight Echo",
      artists: ["Silver Waves"],
      coverUrl: "https://example.com/midnight.jpg",
      listenUrl: "https://open.spotify.com/album/ranked-1",
      rank: 3,
      year: 2021,
      type: "album" as const,
      inLibrary: true,
    };
    const unsavedHit = {
      albumId: "open-1",
      title: "Daybreak",
      artists: ["Dawn Chorus"],
      coverUrl: "https://example.com/daybreak.jpg",
      listenUrl: "https://open.spotify.com/album/open-1",
      rank: null,
      year: 2023,
      type: "single" as const,
      inLibrary: false,
    };
    stage = defaultStage({
      lookup: defaultLookup({
        hits: [rankedHit, unsavedHit],
        hasSearched: true,
        popoverOpen: true,
        holdHit,
        dismiss,
      }),
    });
    render(<AlbumRankingStage />);

    expect(screen.getByRole("list", { name: "Matching albums" })).toBeTruthy();
    expect(screen.getByText("Midnight Echo")).toBeTruthy();
    expect(screen.getByText("Silver Waves")).toBeTruthy();
    expect(screen.getByText("2021 · Album")).toBeTruthy();
    expect(screen.getByText("Ranked, place 3")).toBeTruthy();
    expect(screen.getByAltText("Midnight Echo cover art")).toBeTruthy();
    expect(screen.getByText("2023 · Single/EP")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Midnight Echo/i }));
    expect(holdHit).toHaveBeenCalledWith(rankedHit);

    fireEvent.click(screen.getByRole("button", { name: /Daybreak/i }));
    expect(holdHit).toHaveBeenCalledWith(unsavedHit);

    fireEvent.keyDown(
      screen.getByPlaceholderText(
        "Search Spotify albums or paste a link, URI, or ID…",
      ),
      { key: "Escape" },
    );
    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  test("a bad paste shows a short error without filling the holder", () => {
    stage = defaultStage({
      lookup: defaultLookup({
        action: "paste",
        input: "https://open.spotify.com/track/4aawyAB9vmqN3uQ7FjRGTy",
        errorMessage: "Not a Spotify album link, URI, or ID.",
      }),
    });
    render(<AlbumRankingStage />);

    expect(screen.getByRole("alert").textContent).toBe(
      "Not a Spotify album link, URI, or ID.",
    );
    expect(screen.queryByText("Holding")).toBeNull();
    expect(
      screen.getByPlaceholderText(
        "Search Spotify albums or paste a link, URI, or ID…",
      ),
    ).toBeTruthy();
  });
});

function defaultLookup(
  overrides: Partial<ReturnType<typeof useAlbumRanking>["lookup"]> = {},
): ReturnType<typeof useAlbumRanking>["lookup"] {
  return {
    action: "search",
    input: "",
    hits: [],
    hasSearched: false,
    popoverOpen: false,
    isPending: false,
    error: null,
    errorMessage: null,
    setInput: mock(() => {}),
    submit: mock(() => {}),
    holdHit: mock(() => {}),
    clearHits: mock(() => {}),
    openPopover: mock(() => {}),
    dismiss: mock(() => {}),
    ...overrides,
  };
}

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
    lookup: defaultLookup(),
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
