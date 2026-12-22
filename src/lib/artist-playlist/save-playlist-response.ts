import * as z from "zod";

const savedPlaylistShape = {
  url: z.string(),
  title: z.string(),
  trackCount: z.number().int().nonnegative(),
  coverUrl: z.string().nullable(),
  truncated: z.boolean(),
};

export const savePlaylistResponseSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("nothing"),
  }),
  // The artist's playlist already exists. Nothing was written; the caller
  // asks the User, then saves again with the rewrite confirmed.
  z.object({
    kind: z.literal("confirm-rewrite"),
    title: z.string(),
  }),
  z.object({
    kind: z.literal("created"),
    ...savedPlaylistShape,
  }),
  z.object({
    kind: z.literal("rewritten"),
    ...savedPlaylistShape,
  }),
]);

export type SavePlaylistResponse = z.infer<typeof savePlaylistResponseSchema>;
