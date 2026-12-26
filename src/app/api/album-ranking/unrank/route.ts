import * as z from "zod";
import { unrank } from "@/lib/album-ranking/ranking";
import { rankingStore } from "@/lib/album-ranking/repository";
import { SessionDeadError } from "@/lib/auth/errors";
import { getSession } from "@/lib/auth/session";
import { apiRoute } from "@/lib/http/api-route";

const unrankRequestSchema = z.object({
  albumId: z
    .string({ error: "Choose a release to unrank." })
    .trim()
    .min(1, "Choose a release to unrank."),
});

export const POST = apiRoute(
  async ({ body }) => {
    const session = await getSession();
    if (!session) {
      throw new SessionDeadError();
    }

    await unrank(rankingStore, session.user.id, body.albumId);
    return new Response(null, {
      status: 204,
      headers: { "Cache-Control": "private, no-store" },
    });
  },
  { body: unrankRequestSchema },
);
