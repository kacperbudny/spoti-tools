"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { SavePlaylistError, savePlaylist } from "@/lib/artist-playlist/client";
import {
  RELEASE_GROUPS,
  type ReleaseGroupSelection,
} from "@/lib/artist-playlist/release-groups";
import type { SavePlaylistResponse } from "@/lib/artist-playlist/save-playlist-response";
import type { SaveProgress } from "@/lib/artist-playlist/save-progress";
import { SessionDeadError } from "@/lib/auth/errors";

export function useSavePlaylist(selection: ReleaseGroupSelection) {
  const router = useRouter();
  const [result, setResult] = useState<SavePlaylistResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [progress, setProgress] = useState<SaveProgress | null>(null);
  const selectionKey = RELEASE_GROUPS.map((group) =>
    String(selection[group]),
  ).join();
  const [seenSelection, setSeenSelection] = useState(selectionKey);

  // Reset the previous save's outcome when the selection changes, so we never
  // show a result, error or progress for options that are no longer selected.
  if (seenSelection !== selectionKey) {
    setSeenSelection(selectionKey);
    setResult(null);
    setErrorMessage(null);
    setProgress(null);
  }

  const currentSelectionKey = useRef(selectionKey);

  useEffect(() => {
    currentSelectionKey.current = selectionKey;
  }, [selectionKey]);

  const lastSaveInput = useRef<SaveInput | null>(null);

  const saveMutation = useMutation({
    mutationFn: (input: Parameters<typeof savePlaylist>[0]) => {
      const startedWith = currentSelectionKey.current;

      return savePlaylist(input, (update) => {
        if (currentSelectionKey.current === startedWith) {
          setProgress(update);
        }
      });
    },
    onMutate: () => {
      setResult(null);
      setErrorMessage(null);
      setProgress(null);

      return { selectionKey: currentSelectionKey.current };
    },
    onSuccess: (value, _input, context) => {
      if (context?.selectionKey !== currentSelectionKey.current) {
        return;
      }

      setProgress(null);
      setResult(value);
    },
    onError: (error, _input, context) => {
      if (context?.selectionKey !== currentSelectionKey.current) {
        return;
      }

      if (error instanceof SessionDeadError) {
        router.push("/");
        return;
      }

      setErrorMessage(saveErrorMessage(error));
    },
  });

  function save(input: SaveInput) {
    lastSaveInput.current = input;
    saveMutation.mutate({ ...input, replaceConfirmed: false });
  }

  function confirmRewrite() {
    if (!lastSaveInput.current) {
      return;
    }

    saveMutation.mutate({ ...lastSaveInput.current, replaceConfirmed: true });
  }

  function cancelRewrite() {
    setResult(null);
  }

  return {
    result: result?.kind === "confirm-rewrite" ? null : result,
    pendingRewrite:
      result?.kind === "confirm-rewrite" ? { title: result.title } : null,
    errorMessage,
    progress,
    isSaving: saveMutation.isPending,
    save,
    confirmRewrite,
    cancelRewrite,
  };
}

type SaveInput = Omit<Parameters<typeof savePlaylist>[0], "replaceConfirmed">;

function saveErrorMessage(error: unknown): string {
  if (error instanceof SavePlaylistError) {
    return error.message;
  }

  return "Something went wrong. Try again.";
}
