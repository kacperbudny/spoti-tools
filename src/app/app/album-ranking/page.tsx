import { AlbumRankingStage } from "@/components/album-ranking/stage";
import { parseAlbumRankingSearchParams } from "@/lib/album-ranking/handoff";

export default async function AlbumRankingPage({
  searchParams,
}: PageProps<"/app/album-ranking">) {
  const { holdAlbumId } = parseAlbumRankingSearchParams(await searchParams);
  return <AlbumRankingStage holdAlbumId={holdAlbumId} />;
}
