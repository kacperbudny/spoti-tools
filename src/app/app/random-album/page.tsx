import { RandomAlbumStage } from "@/components/random-album/stage";
import { parseRandomAlbumSearchParams } from "@/lib/random-album/handoff";

export default async function RandomAlbumPage({
  searchParams,
}: PageProps<"/app/random-album">) {
  const handoff = parseRandomAlbumSearchParams(await searchParams);
  return <RandomAlbumStage handoff={handoff} />;
}
