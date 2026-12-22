import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import * as discography from "@/lib/artist-playlist/load-discography";
import { DEFAULT_RELEASE_GROUP_SELECTION } from "@/lib/artist-playlist/release-groups";
import {
  SpotifyClient,
  SpotifyClientError,
  SpotifyRequestRejectedError,
} from "@/lib/spotify/client";

mock.module("server-only", () => ({}));
mock.module("@/db", () => ({ db: {} }));
mock.module("@/lib/auth/session", () => ({
  getSession: async () => ({ user: { id: "user" } }),
  getSpotifyAccessToken: async () => "token",
}));

const repository = await import("@/lib/artist-playlist/repository");
const { saveArtistPlaylist, PlaylistRecoveryError, SaveInProgressError } =
  await import("@/lib/artist-playlist/save-playlist");

const input = {
  artistId: "artist",
  artistName: "Ada",
  selection: DEFAULT_RELEASE_GROUP_SELECTION,
  replaceConfirmed: false,
};

afterEach(() => mock.restore());

describe("saveArtistPlaylist", () => {
  test("rewrite confirmation uses the remembered playlist's current Spotify name", async () => {
    spyOn(repository, "findPlaylistState").mockResolvedValue({
      kind: "remembered",
      playlistId: "original",
    });
    spyOn(SpotifyClient.prototype, "findPlaylist").mockResolvedValue({
      id: "original",
      name: "Road trip",
    });

    expect(await saveArtistPlaylist(input)).toEqual({
      kind: "confirm-rewrite",
      title: "Road trip",
    });
  });

  test("after all three writes fail, a stale claim restores the original ID before asking to rewrite", async () => {
    const { create, claim, release, state } = setupCreation();
    spyOn(console, "error").mockImplementation(() => {});
    const failure = new Error("Database offline");
    const remember = spyOn(repository, "rememberPlaylist").mockRejectedValue(
      failure,
    );
    const clearMarker = spyOn(
      SpotifyClient.prototype,
      "setPlaylistDescription",
    ).mockResolvedValue();
    const write = spyOn(
      SpotifyClient.prototype,
      "replacePlaylistItems",
    ).mockResolvedValue();

    await expect(saveArtistPlaylist(input)).rejects.toBe(failure);
    expect(remember).toHaveBeenCalledTimes(3);
    expect(release).not.toHaveBeenCalled();
    expect(clearMarker).not.toHaveBeenCalled();
    const creationToken = claim.mock.calls[0][2];
    expect(create).toHaveBeenCalledWith("Ada discography", creationToken);

    state.mockResolvedValue({ kind: "recover", creationToken });
    const recover = spyOn(
      SpotifyClient.prototype,
      "findPendingPlaylist",
    ).mockResolvedValue({
      id: "original",
      name: "Ada discography",
    });
    remember.mockResolvedValue(true);
    expect(await saveArtistPlaylist(input)).toEqual({
      kind: "confirm-rewrite",
      title: "Ada discography",
    });
    expect(recover).toHaveBeenCalledWith(creationToken);
    expect(remember).toHaveBeenLastCalledWith({
      userId: "user",
      artistId: "artist",
      playlistId: "original",
      creationToken,
      writeLockToken: null,
    });
    expect(clearMarker).toHaveBeenCalledWith("original");
    expect(write).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledTimes(1);
    expect(claim).toHaveBeenCalledTimes(1);
  });

  test("an unverified stale claim never authorizes creation, including legacy claims", async () => {
    const { state, create } = setupCreation();
    const recover = spyOn(
      SpotifyClient.prototype,
      "findPendingPlaylist",
    ).mockResolvedValue(null);
    for (const creationToken of [null, "pending"]) {
      state.mockResolvedValue({ kind: "recover", creationToken });
      await expect(saveArtistPlaylist(input)).rejects.toBeInstanceOf(
        PlaylistRecoveryError,
      );
    }
    expect(recover).toHaveBeenCalledTimes(1);
    expect(create).not.toHaveBeenCalled();
  });

  test("losing the claim during recovery cannot clear the marker or write tracks", async () => {
    const { state, create } = setupCreation();
    state.mockResolvedValue({ kind: "recover", creationToken: "pending" });
    spyOn(SpotifyClient.prototype, "findPendingPlaylist").mockResolvedValue({
      id: "original",
      name: "Ada",
    });
    spyOn(repository, "rememberPlaylist").mockResolvedValue(false);
    const clear = spyOn(
      SpotifyClient.prototype,
      "setPlaylistDescription",
    ).mockResolvedValue();
    await expect(saveArtistPlaylist(input)).rejects.toBeInstanceOf(
      SaveInProgressError,
    );
    expect(clear).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  test("only a definite rejection releases the creation claim", async () => {
    const { create, release, claim } = setupCreation();
    create.mockRejectedValueOnce(new SpotifyClientError());
    await expect(saveArtistPlaylist(input)).rejects.toBeInstanceOf(
      SpotifyClientError,
    );
    expect(release).not.toHaveBeenCalled();

    create.mockRejectedValueOnce(new SpotifyRequestRejectedError());
    await expect(saveArtistPlaylist(input)).rejects.toBeInstanceOf(
      SpotifyRequestRejectedError,
    );
    expect(release).toHaveBeenCalledWith(
      "user",
      "artist",
      claim.mock.calls[1][2],
    );
  });
});

function setupCreation() {
  spyOn(discography, "loadArtistDiscography").mockResolvedValue([
    {
      id: "album",
      group: "album",
      name: "Debut",
      releaseDate: "2020",
      releaseDatePrecision: "year",
      tracks: [
        { id: "track", artistIds: ["artist"], discNumber: 1, trackNumber: 1 },
      ],
    },
  ]);
  return {
    state: spyOn(repository, "findPlaylistState").mockResolvedValue(null),
    claim: spyOn(repository, "claimPlaylistCreation").mockResolvedValue({
      kind: "claimed",
    }),
    release: spyOn(repository, "releasePlaylistClaim").mockResolvedValue(),
    create: spyOn(
      SpotifyClient.prototype,
      "createPrivatePlaylist",
    ).mockResolvedValue({
      id: "original",
      external_urls: { spotify: "https://open.spotify.com/playlist/original" },
    }),
  };
}
