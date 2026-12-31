import * as z from "zod";
import { RandomAlbumStage } from "@/components/random-album/stage";
import { DRAW_MODES } from "@/lib/random-album/pick-random-album";

export default async function RandomAlbumPage({
  searchParams,
}: PageProps<"/app/random-album">) {
  const parsed = randomAlbumSearchParamsSchema.parse(await searchParams);

  return (
    <RandomAlbumStage
      handoff={{
        mode: parsed.mode,
        selection: {
          album: parsed.album,
          single: parsed.single,
          compilation: parsed.compilation,
        },
        autoDraw: parsed.draw === "1",
      }}
    />
  );
}

const queryFlagSchema = z
  .enum(["0", "1"])
  .prefault("1")
  .transform((value) => value === "1");

const randomAlbumSearchParamsSchema = z
  .object({
    mode: z.enum(DRAW_MODES).default("all"),
    album: queryFlagSchema,
    single: queryFlagSchema,
    compilation: queryFlagSchema,
    draw: z.literal("1").optional(),
  })
  .catch({
    mode: "all",
    album: true,
    single: true,
    compilation: true,
    draw: undefined,
  });
