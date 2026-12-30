import * as z from "zod";
import {
  ALBUM_TYPES,
  type AlbumTypeSelection,
  DEFAULT_ALBUM_TYPE_SELECTION,
} from "@/lib/random-album/album-types";
import {
  DRAW_MODES,
  type DrawMode,
} from "@/lib/random-album/pick-random-album";

export type RandomAlbumHandoff = {
  mode: DrawMode;
  selection: AlbumTypeSelection;
  autoDraw: boolean;
};

export const DEFAULT_RANDOM_ALBUM_HANDOFF: RandomAlbumHandoff = {
  mode: "all",
  selection: DEFAULT_ALBUM_TYPE_SELECTION,
  autoDraw: false,
};

export function parseRandomAlbumSearchParams(
  searchParams: SearchParamsInput,
): RandomAlbumHandoff {
  const parsed = randomAlbumSearchParamsSchema.safeParse(
    firstSearchParamValues(searchParams),
  );

  if (!parsed.success) {
    return DEFAULT_RANDOM_ALBUM_HANDOFF;
  }

  return {
    mode: parsed.data.mode,
    selection: {
      album: parsed.data.album,
      single: parsed.data.single,
      compilation: parsed.data.compilation,
    },
    autoDraw: parsed.data.draw === "1",
  };
}

export function randomAlbumHandoffHref(
  mode: Exclude<DrawMode, "all">,
  selection: AlbumTypeSelection = DEFAULT_ALBUM_TYPE_SELECTION,
): string {
  const params = new URLSearchParams();
  params.set("mode", mode);
  params.set("draw", "1");

  if (mode === "unranked") {
    for (const type of ALBUM_TYPES) {
      params.set(type, selection[type] ? "1" : "0");
    }
  }

  return `/app/random-album?${params.toString()}`;
}

export function randomAlbumFilterHref(
  mode: DrawMode,
  selection: AlbumTypeSelection,
): string {
  const params = new URLSearchParams();

  if (mode !== "all") {
    params.set("mode", mode);
  }

  if (mode === "unranked") {
    for (const type of ALBUM_TYPES) {
      params.set(type, selection[type] ? "1" : "0");
    }
  }

  const query = params.toString();
  return query ? `/app/random-album?${query}` : "/app/random-album";
}

type SearchParamsInput = Record<string, string | string[] | undefined>;

const queryFlagSchema = z
  .enum(["0", "1"])
  .optional()
  .default("1")
  .transform((value) => value === "1");

const randomAlbumSearchParamsSchema = z.object({
  mode: z.enum(DRAW_MODES).optional().default("all"),
  album: queryFlagSchema,
  single: queryFlagSchema,
  compilation: queryFlagSchema,
  draw: z.literal("1").optional(),
});

function firstSearchParamValues(
  searchParams: SearchParamsInput,
): Record<string, string> {
  const values: Record<string, string> = {};

  for (const [key, value] of Object.entries(searchParams)) {
    const first = Array.isArray(value) ? value[0] : value;
    if (first !== undefined) {
      values[key] = first;
    }
  }

  return values;
}
