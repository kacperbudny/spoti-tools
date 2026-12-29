import * as z from "zod";
import { place } from "@/lib/album-ranking/ranking";
import { rankingStore } from "@/lib/album-ranking/repository";
import { SessionDeadError } from "@/lib/auth/errors";
import { getSession } from "@/lib/auth/session";
import { apiRoute } from "@/lib/http/api-route";

const placeRequestSchema = z.object({
  albumId: z
    .string({ error: "Choose a release to place." })
    .trim()
    .min(1, "Choose a release to place."),
  position: z
    .number({ error: "Choose a ranking position." })
    .int("Choose a ranking position.")
    .min(1, "Choose a ranking position."),
});

export const POST = apiRoute(
  async ({ body }) => {
    const session = await getSession();
    if (!session) {
      throw new SessionDeadError();
    }

    await place(rankingStore, session.user.id, body.albumId, body.position);
    return new Response(null, {
      status: 204,
      headers: { "Cache-Control": "private, no-store" },
    });
  },
  { body: placeRequestSchema },
);
