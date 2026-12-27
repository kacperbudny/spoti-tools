"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { AlbumRankingError, fetchRankingIds } from "@/lib/album-ranking/client";
import { SessionDeadError } from "@/lib/auth/errors";
import type { Album } from "@/lib/random-album/album";
import {
  type AlbumType,
  type AlbumTypeSelection,
  DEFAULT_ALBUM_TYPE_SELECTION,
  hasSelectedAlbumType,
  toggleAlbumType,
} from "@/lib/random-album/album-types";
import {
  fetchSpotifyLibrary,
  LibraryLoadError,
} from "@/lib/random-album/client";
import {
  type DrawMode,
  pickRandomAlbum,
} from "@/lib/random-album/pick-random-album";

export function useRandomAlbum() {
  const router = useRouter();
  const [selection, setSelection] = useState<AlbumTypeSelection>(
    DEFAULT_ALBUM_TYPE_SELECTION,
  );
  const [mode, setMode] = useState<DrawMode>("all");
  const [currentPick, setCurrentPick] = useState<Album | null>(null);
  const [progress, setProgress] = useState<{
    loaded: number;
    total: number;
  } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const drawAttemptRef = useRef(0);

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
      setFormError(noMatchMessage(drawMode));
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

  return {
    selection,
    mode,
    currentPick,
    rankedPlace,
    progress,
    errorMessage: formError ?? libraryError,
    isLoading: libraryMutation.isPending,
    handleToggle,
    handleModeChange,
    handleDraw,
  };
}

const EMPTY_LIBRARY_MESSAGE =
  "The library has no saved albums. Save some on Spotify and try again.";

const NO_MATCHING_TYPES_MESSAGE =
  "Nothing in the library matches these types. Turn on another type or try again.";

const NO_MATCHING_RANKED_MESSAGE =
  "No ranked albums match these types. Try another mode or type.";

const NO_MATCHING_UNRANKED_MESSAGE =
  "No unranked albums match these types. Try another mode or type.";

function noMatchMessage(mode: DrawMode): string {
  if (mode === "ranked") {
    return NO_MATCHING_RANKED_MESSAGE;
  }

  if (mode === "unranked") {
    return NO_MATCHING_UNRANKED_MESSAGE;
  }

  return NO_MATCHING_TYPES_MESSAGE;
}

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
