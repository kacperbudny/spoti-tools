import * as z from "zod";

export function albumRankingHoldHref(albumId: string): string {
  const params = new URLSearchParams();
  params.set("hold", albumId);
  return `/app/album-ranking?${params.toString()}`;
}

export function parseAlbumRankingSearchParams(
  searchParams: Record<string, string | string[] | undefined>,
): { holdAlbumId: string | null } {
  const parsed = albumRankingSearchParamsSchema.safeParse(
    firstSearchParamValues(searchParams),
  );

  if (!parsed.success) {
    return { holdAlbumId: null };
  }

  return { holdAlbumId: parsed.data.hold ?? null };
}

const albumRankingSearchParamsSchema = z.object({
  hold: z.string().trim().min(1).optional(),
});

function firstSearchParamValues(
  searchParams: Record<string, string | string[] | undefined>,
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
