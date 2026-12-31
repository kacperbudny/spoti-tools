"use client";

import { useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";
import type { HeldRelease } from "@/components/album-ranking/held-release";
import {
  AlbumRankingError,
  type HeldReleaseResponse,
  resolvePastedRelease,
  searchReleases,
} from "@/lib/album-ranking/client";
import { SessionDeadError } from "@/lib/auth/errors";

export type ReleaseLookupMode = "search" | "paste";

export function useReleaseLookup({
  onHold,
}: {
  onHold: (release: HeldRelease) => void;
}) {
  const [mode, setMode] = useState<ReleaseLookupMode>("search");
  const [input, setInputState] = useState("");
  const generationRef = useRef(0);

  const searchMutation = useMutation({
    mutationFn: ({ query }: { query: string; generation: number }) =>
      searchReleases(query),
  });

  const pasteMutation = useMutation({
    mutationFn: ({ pasted }: { pasted: string; generation: number }) =>
      resolvePastedRelease(pasted),
    onSuccess: (release, variables) => {
      if (variables.generation !== generationRef.current) {
        return;
      }
      setInputState("");
      onHold(release);
    },
  });

  const isPending =
    mode === "search" ? searchMutation.isPending : pasteMutation.isPending;
  const error = mode === "search" ? searchMutation.error : pasteMutation.error;
  const hits = mode === "search" ? (searchMutation.data?.hits ?? []) : [];
  const hasSearched = mode === "search" && searchMutation.isSuccess;

  function changeMode(nextMode: ReleaseLookupMode) {
    if (nextMode === mode) {
      return;
    }
    generationRef.current += 1;
    setMode(nextMode);
    setInputState("");
    searchMutation.reset();
    pasteMutation.reset();
  }

  function setInput(value: string) {
    setInputState(value);
    if (mode === "search" && searchMutation.isError) {
      searchMutation.reset();
    } else if (mode === "paste" && pasteMutation.isError) {
      pasteMutation.reset();
    }
  }

  function submit() {
    const trimmed = input.trim();
    if (trimmed === "" || isPending) {
      return;
    }

    generationRef.current += 1;
    const generation = generationRef.current;

    if (mode === "search") {
      searchMutation.mutate({ query: trimmed, generation });
      return;
    }

    pasteMutation.mutate({ pasted: trimmed, generation });
  }

  function holdHit(hit: HeldReleaseResponse) {
    generationRef.current += 1;
    searchMutation.reset();
    onHold(hit);
  }

  function clearHits() {
    generationRef.current += 1;
    searchMutation.reset();
  }

  return {
    mode,
    input,
    hits,
    hasSearched,
    isPending,
    error,
    errorMessage: lookupErrorMessage(error),
    changeMode,
    setInput,
    submit,
    holdHit,
    clearHits,
  };
}

function lookupErrorMessage(error: unknown): string | null {
  if (!error || error instanceof SessionDeadError) {
    return null;
  }

  if (error instanceof AlbumRankingError) {
    return error.message;
  }

  return "Something went wrong. Try again.";
}
