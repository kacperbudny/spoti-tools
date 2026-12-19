import { describe, expect, test } from "bun:test";
import { toSaveProgress } from "@/lib/artist-playlist/save-progress";

describe("saveProgress", () => {
  test("names the discography read and the playlist write", () => {
    expect(toSaveProgress("releases", 0, 4).label).toBe(
      "Retrieving the artist's songs",
    );
    expect(toSaveProgress("playlist", 0, 2).label).toBe("Saving the playlist");
    expect(toSaveProgress("tracks", 23, 153)).toMatchObject({
      loaded: 23,
      total: 153,
    });
    expect(toSaveProgress("releases", 1, 4)).toMatchObject({
      loaded: null,
      total: null,
    });
    expect(toSaveProgress("playlist", 1, 2)).toMatchObject({
      loaded: null,
      total: null,
    });
  });

  test("fills each stage in order without moving backward", () => {
    expect(toSaveProgress("releases", 0, 4).percent).toBe(0);
    expect(toSaveProgress("releases", 4, 4).percent).toBe(10);
    expect(toSaveProgress("tracks", 0, 10).percent).toBe(10);
    expect(toSaveProgress("tracks", 5, 10).percent).toBe(50);
    expect(toSaveProgress("tracks", 10, 10).percent).toBe(90);
    expect(toSaveProgress("playlist", 0, 2).percent).toBe(90);
    expect(toSaveProgress("playlist", 1, 2).percent).toBe(95);
    expect(toSaveProgress("playlist", 2, 2).percent).toBe(100);
  });
});
