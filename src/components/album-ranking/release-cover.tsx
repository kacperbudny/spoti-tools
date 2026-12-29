export function Cover({
  title,
  coverUrl,
  listenUrl,
}: {
  title: string | null;
  coverUrl?: string;
  listenUrl: string | null;
}) {
  if (title && coverUrl && listenUrl) {
    return (
      <a href={listenUrl} target="_blank" rel="noreferrer" className="shrink-0">
        {/* biome-ignore lint/performance/noImgElement: Spotify cover URLs are external and dynamic. */}
        <img
          src={coverUrl}
          alt={`${title} cover art`}
          className="size-14 rounded-md object-contain"
        />
      </a>
    );
  }

  return <div className="size-14 shrink-0 rounded-md bg-muted" />;
}

export function SpotifyLink({
  href,
  children,
}: {
  href: string;
  children: string;
}) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="hover:underline">
      {children}
    </a>
  );
}
