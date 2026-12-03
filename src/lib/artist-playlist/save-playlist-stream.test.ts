import { describe, expect, test } from "bun:test";
import { savePlaylistStreamEventSchema } from "@/lib/artist-playlist/save-playlist-stream";
import { encodeStreamEvent, parseStreamLine } from "@/lib/http/stream";

describe("save playlist stream", () => {
  test("round-trips progress and a created playlist", () => {
    const progress = encodeStreamEvent({
      type: "progress",
      label: "Retrieving the artist's songs",
      percent: 30,
      loaded: 4,
      total: 8,
    });
    const created = encodeStreamEvent({
      type: "result",
      result: {
        kind: "created",
        url: "https://open.spotify.com/playlist/abc",
        title: "Ada discography",
        trackCount: 12,
        coverUrl: "https://mosaic.scdn.co/640/cover",
        truncated: false,
      },
    });
    const lines = new TextDecoder()
      .decode(new Uint8Array([...progress, ...created]))
      .trim()
      .split("\n");

    expect(
      lines.map((line) => parseStreamLine(savePlaylistStreamEventSchema, line)),
    ).toEqual([
      {
        type: "progress",
        label: "Retrieving the artist's songs",
        percent: 30,
        loaded: 4,
        total: 8,
      },
      {
        type: "result",
        result: {
          kind: "created",
          url: "https://open.spotify.com/playlist/abc",
          title: "Ada discography",
          trackCount: 12,
          coverUrl: "https://mosaic.scdn.co/640/cover",
          truncated: false,
        },
      },
    ]);
  });
});
