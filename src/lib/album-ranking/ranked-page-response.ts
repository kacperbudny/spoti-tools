import * as z from "zod";
import { albumTypeSchema } from "@/lib/random-album/album-types";

const rankedSlotSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("available"),
    rank: z.number(),
    albumId: z.string(),
    title: z.string(),
    artists: z.array(z.string()),
    year: z.number().nullable(),
    type: albumTypeSchema,
    coverUrl: z.string().optional(),
    listenUrl: z.string(),
    inLibrary: z.boolean(),
  }),
  z.object({
    kind: z.literal("unavailable"),
    rank: z.number(),
    albumId: z.string(),
    listenUrl: z.string().nullable(),
    inLibrary: z.boolean(),
  }),
]);

export const rankedPageResponseSchema = z.object({
  slots: z.array(rankedSlotSchema),
  page: z.number(),
  pageCount: z.number(),
  total: z.number(),
});

export type RankedPageResponse = z.infer<typeof rankedPageResponseSchema>;

export const rankedPageQuerySchema = z.object({
  page: z.coerce
    .number({ error: "Choose a ranking page." })
    .int("Choose a ranking page.")
    .min(1, "Choose a ranking page.")
    .optional()
    .default(1),
});

export const unrankRequestSchema = z.object({
  albumId: z
    .string({ error: "Choose a release to unrank." })
    .trim()
    .min(1, "Choose a release to unrank."),
});
