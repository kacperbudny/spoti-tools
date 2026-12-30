"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AlbumRankingError, fetchRankingIds } from "@/lib/album-ranking/client";
import { SessionDeadError } from "@/lib/auth/errors";
import type { Album } from "@/lib/random-album/album";
import {
  type AlbumType,
  type AlbumTypeSelection,
  hasSelectedAlbumType,
  toggleAlbumType,
} from "@/lib/random-album/album-types";
import {
  fetchSpotifyLibrary,
  LibraryLoadError,
} from "@/lib/random-album/client";
import {
  DEFAULT_RANDOM_ALBUM_HANDOFF,
  type RandomAlbumHandoff,
  randomAlbumFilterHref,
} from "@/lib/random-album/handoff";
import {
  type DrawMode,
  pickRandomAlbum,
} from "@/lib/random-album/pick-random-album";

export function useRandomAlbum(
  handoff: RandomAlbumHandoff = DEFAULT_RANDOM_ALBUM_HANDOFF,
) {
  const router = useRouter();
  const [selection, setSelection] = useState<AlbumTypeSelection>(
    handoff.selection,
  );
  const [mode, setMode] = useState<DrawMode>(handoff.mode);
  const [currentPick, setCurrentPick] = useState<Album | null>(null);
  const [progress, setProgress] = useState<{
    loaded: number;
    total: number;
  } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [awaitingHandoffDraw, setAwaitingHandoffDraw] = useState(
    handoff.autoDraw,
  );
  const drawAttemptRef = useRef(0);
  const handoffDrawStartedRef = useRef(false);
  const handleDrawRef = useRef<() => void>(() => {});

  const libraryMutation = useMutation<LoadedDraw, Error, DrawRequest>({
    mutationFn: async () => {
      const attempt = drawAttemptRef.current;
      const [library, ranking] = await Promise.all([
        fetchSpotifyLibrary((loaded, total) => {
          if (drawAttemptRef.current === attempt) {
            setProgress({ loaded, total });
          }
        }),
        fetchRankingIds(),
      ]);
      return { library, rankingIds: ranking.albumIds };
    },
    onMutate: () => {
      drawAttemptRef.current += 1;
      setProgress(null);
      setCurrentPick(null);
      setFormError(null);
    },
    onSuccess: (loaded, request) => {
      drawAttemptRef.current += 1;
      setProgress(null);

      if (loaded.library.length === 0) {
        setCurrentPick(null);
        setFormError(EMPTY_LIBRARY_MESSAGE);
        return;
      }

      applyPick(loaded.library, loaded.rankingIds, request.types, request.mode);
    },
    onError: (error) => {
      drawAttemptRef.current += 1;
      setProgress(null);

      if (error instanceof SessionDeadError) {
        router.push("/");
        return;
      }

      setFormError(getDrawError(error));
    },
  });

  const loaded = libraryMutation.data ?? null;
  const library = loaded?.library ?? null;
  const rankingIds = loaded?.rankingIds ?? null;
  const libraryError = getDrawError(libraryMutation.error);
  const rankedPlace =
    currentPick && rankingIds ? rankingPlace(currentPick.id, rankingIds) : null;

  function applyPick(
    source: Album[],
    sourceRankingIds: readonly string[],
    types: AlbumTypeSelection,
    drawMode: DrawMode,
  ) {
    const nextPick = pickRandomAlbum(source, types, sourceRankingIds, drawMode);

    if (!nextPick) {
      setCurrentPick(null);
      setFormError(NO_MATCHING_TYPES_MESSAGE);
      return;
    }

    setCurrentPick(nextPick);
    setFormError(null);
  }

  function handleToggle(type: AlbumType) {
    setSelection((current) => {
      const next = toggleAlbumType(current, type);
      if (hasSelectedAlbumType(next)) {
        setFormError(null);
      }
      return next;
    });
  }

  function handleModeChange(nextMode: DrawMode) {
    setMode(nextMode);
    setFormError(null);
  }

  function handleDraw() {
    if (!hasSelectedAlbumType(selection)) {
      setFormError("Select at least one album type.");
      return;
    }

    if (library && library.length > 0 && rankingIds) {
      applyPick(library, rankingIds, selection, mode);
      return;
    }

    libraryMutation.mutate({ types: selection, mode });
  }

  handleDrawRef.current = handleDraw;

  useEffect(() => {
    if (!handoff.autoDraw || handoffDrawStartedRef.current) {
      return;
    }

    handoffDrawStartedRef.current = true;
    setAwaitingHandoffDraw(false);
    handleDrawRef.current();
    router.replace(randomAlbumFilterHref(handoff.mode, handoff.selection));
  }, [handoff.autoDraw, handoff.mode, handoff.selection, router]);

  return {
    selection,
    mode,
    currentPick,
    rankedPlace,
    progress,
    errorMessage: formError ?? libraryError,
    isLoading: libraryMutation.isPending || awaitingHandoffDraw,
    handleToggle,
    handleModeChange,
    handleDraw,
  };
}

const EMPTY_LIBRARY_MESSAGE =
  "The library has no saved albums. Save some on Spotify and try again.";

const NO_MATCHING_TYPES_MESSAGE =
  "Nothing in the library matches these types. Turn on another type or try again.";

function getDrawError(error: unknown): string | null {
  if (error instanceof LibraryLoadError || error instanceof AlbumRankingError) {
    return error.message;
  }

  if (error) {
    return "Something went wrong. Try again.";
  }

  return null;
}

function rankingPlace(
  albumId: string,
  rankingIds: readonly string[],
): number | null {
  const index = rankingIds.indexOf(albumId);
  return index === -1 ? null : index + 1;
}

type LoadedDraw = {
  library: Album[];
  rankingIds: string[];
};

type DrawRequest = {
  types: AlbumTypeSelection;
  mode: DrawMode;
};
