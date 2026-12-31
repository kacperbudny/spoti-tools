"use client";

import { Link2, ListPlus, LoaderCircle, Move, Search, X } from "lucide-react";
import type { FormEvent } from "react";
import { useFindRelease } from "@/components/album-ranking/album-ranking-visit-provider";
import { Cover, SpotifyLink } from "@/components/album-ranking/release-cover";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { HeldReleaseResponse } from "@/lib/album-ranking/client";

export function ReleaseLookup() {
  const {
    mode,
    input,
    hits,
    hasSearched,
    isPending,
    errorMessage,
    changeMode,
    setInput,
    submit,
    holdHit,
    clearHits,
  } = useFindRelease();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submit();
  }

  const isSearch = mode === "search";
  const label = isSearch
    ? "Search Spotify albums"
    : "Paste Spotify album link, URI, or ID";

  return (
    <div className="flex flex-col gap-3">
      <fieldset className="flex items-center gap-1.5">
        <legend className="sr-only">find album</legend>
        <Button
          type="button"
          variant={isSearch ? "secondary" : "ghost"}
          size="sm"
          aria-pressed={isSearch}
          onClick={() => changeMode("search")}
        >
          <Search aria-hidden />
          Search
        </Button>
        <Button
          type="button"
          variant={!isSearch ? "secondary" : "ghost"}
          size="sm"
          aria-pressed={!isSearch}
          onClick={() => changeMode("paste")}
        >
          <Link2 aria-hidden />
          Paste
        </Button>
      </fieldset>

      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <label htmlFor="album-lookup-input" className="sr-only">
          {label}
        </label>
        <Input
          id="album-lookup-input"
          value={input}
          onValueChange={setInput}
          placeholder={label}
          autoComplete="off"
          disabled={isPending}
          aria-invalid={errorMessage !== null || undefined}
          className="h-9 px-3"
        />
        <Button
          type="submit"
          variant="outline"
          size="lg"
          disabled={isPending || input.trim() === ""}
        >
          {isPending ? (
            <>
              <LoaderCircle aria-hidden className="animate-spin" />
              {isSearch ? "Searching" : "Loading"}
            </>
          ) : isSearch ? (
            "Search"
          ) : (
            "Hold"
          )}
        </Button>
      </form>

      {errorMessage ? (
        <p role="alert" className="text-sm text-destructive">
          {errorMessage}
        </p>
      ) : null}

      {isSearch &&
      !isPending &&
      !errorMessage &&
      hasSearched &&
      hits.length === 0 ? (
        <output className="block text-sm text-muted-foreground">
          No albums match that search.
        </output>
      ) : null}

      {isSearch && hits.length > 0 ? (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              {hitCountLabel(hits.length)}
            </p>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="text-muted-foreground"
              onClick={clearHits}
            >
              <X aria-hidden />
              Clear results
            </Button>
          </div>
          <ul aria-label="Matching albums" className="flex flex-col gap-2">
            {hits.map((hit) => (
              <li key={hit.albumId}>
                <SearchHitRow hit={hit} onHold={() => holdHit(hit)} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function SearchHitRow({
  hit,
  onHold,
}: {
  hit: HeldReleaseResponse;
  onHold: () => void;
}) {
  const ranked = hit.rank !== null;

  return (
    <Card className="flex-row items-center gap-3 px-3 py-2">
      <Cover
        title={hit.title}
        coverUrl={hit.coverUrl}
        listenUrl={hit.listenUrl}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h2 className="truncate font-medium">
          <SpotifyLink href={hit.listenUrl}>{hit.title}</SpotifyLink>
        </h2>
        <p className="truncate text-sm text-muted-foreground">
          {hit.artists.join(", ")}
        </p>
        {ranked ? (
          <p className="text-xs text-muted-foreground">
            Ranked, place {hit.rank}
          </p>
        ) : null}
      </div>
      <Button type="button" variant="outline" size="sm" onClick={onHold}>
        {ranked ? <Move aria-hidden /> : <ListPlus aria-hidden />}
        {ranked ? "Move" : "Rank"}
      </Button>
    </Card>
  );
}

function hitCountLabel(count: number): string {
  return count === 1 ? "1 album" : `${count} albums`;
}
