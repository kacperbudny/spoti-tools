import * as z from "zod";
import { AlbumRankingStage } from "@/components/album-ranking/stage";

export default async function AlbumRankingPage({
  searchParams,
}: PageProps<"/app/album-ranking">) {
  const { hold } = albumRankingSearchParamsSchema.parse(await searchParams);
  return <AlbumRankingStage holdAlbumId={hold ?? null} />;
}

const albumRankingSearchParamsSchema = z
  .object({
    hold: z.string().trim().min(1).optional(),
  })
  .catch({ hold: undefined });
