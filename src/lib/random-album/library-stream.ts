import * as z from "zod";
import { albumSchema } from "@/lib/random-album/album";

// TODO: maybe this can be unified with other stream schemas?
export const libraryStreamEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("progress"),
    loaded: z.number(),
    total: z.number(),
  }),
  z.object({
    type: z.literal("complete"),
    library: z.array(albumSchema),
  }),
  z.object({
    type: z.literal("error"),
    reason: z.literal("source-unavailable"),
    message: z.string(),
  }),
  z.object({
    type: z.literal("session-dead"),
  }),
]);

export type LibraryStreamEvent = z.infer<typeof libraryStreamEventSchema>;
