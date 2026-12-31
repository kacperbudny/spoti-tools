import * as z from "zod";
import { loadRanking } from "@/lib/album-ranking/ranking";
import { rankingStore } from "@/lib/album-ranking/repository";
import { spotifyRankingSource } from "@/lib/album-ranking/spotify-source";
import { SessionDeadError } from "@/lib/auth/errors";
import { getSession, getSpotifyAccessToken } from "@/lib/auth/session";
import { apiRoute } from "@/lib/http/api-route";
import { SpotifyClient } from "@/lib/spotify/client";

const albumQuerySchema = z.object({
  id: z
    .string({ error: "Choose a release to hold." })
    .trim()
    .min(1, "Choose a release to hold."),
});

export const GET = apiRoute(
  async ({ query }) => {
    const session = await getSession();
    if (!session) {
      throw new SessionDeadError();
    }

    const accessToken = await getSpotifyAccessToken();
    const source = spotifyRankingSource(new SpotifyClient(accessToken));
    const [albums, ranking, saved] = await Promise.all([
      source.getAlbums([query.id]),
      loadRanking(rankingStore, session.user.id),
      source.checkSavedAlbums([query.id]),
    ]);
    const album = albums[0] ?? null;

    if (!album) {
      return Response.json(
        { message: "Spotify is not serving this release." },
        {
          status: 404,
          headers: { "Cache-Control": "private, no-store" },
        },
      );
    }

    const rankIndex = ranking.findIndex((entry) => entry.albumId === album.id);

    return {
      albumId: album.id,
      title: album.title,
      artists: album.artists,
      coverUrl: album.coverUrl,
      listenUrl: album.listenUrl,
      rank: rankIndex === -1 ? null : rankIndex + 1,
      year: album.year,
      type: album.type,
      inLibrary: saved[0] ?? false,
    };
  },
  { query: albumQuerySchema },
);
