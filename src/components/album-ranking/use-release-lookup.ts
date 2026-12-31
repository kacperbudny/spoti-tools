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
import { classifyReleaseLookupInput } from "@/lib/album-ranking/ranking";
import { SessionDeadError } from "@/lib/auth/errors";

export type ReleaseLookupAction = "search" | "paste";

export function useReleaseLookup({
  onHold,
}: {
  onHold: (release: HeldRelease) => void;
}) {
  const [input, setInputState] = useState("");
  const [popoverOpen, setPopoverOpen] = useState(false);
  const generationRef = useRef(0);

  const searchMutation = useMutation({
    mutationFn: ({ query }: { query: string; generation: number }) =>
      searchReleases(query),
    onSuccess: (_response, variables) => {
      if (variables.generation !== generationRef.current) {
        return;
      }
      setPopoverOpen(true);
    },
  });

  const pasteMutation = useMutation({
    mutationFn: ({ pasted }: { pasted: string; generation: number }) =>
      resolvePastedRelease(pasted),
    onSuccess: (release, variables) => {
      if (variables.generation !== generationRef.current) {
        return;
      }
      setInputState("");
      setPopoverOpen(false);
      onHold(release);
    },
  });

  const intent = classifyReleaseLookupInput(input);
  const action: ReleaseLookupAction =
    intent.kind === "paste" || intent.kind === "invalid-paste"
      ? "paste"
      : "search";
  const isPending = searchMutation.isPending || pasteMutation.isPending;
  const error = searchMutation.error ?? pasteMutation.error;
  const hits = searchMutation.data?.hits ?? [];
  const hasSearched = searchMutation.isSuccess;

  function setInput(value: string) {
    setInputState(value);
    generationRef.current += 1;
    setPopoverOpen(false);
    if (searchMutation.isSuccess || searchMutation.isError) {
      searchMutation.reset();
    }
    if (pasteMutation.isError) {
      pasteMutation.reset();
    }
  }

  function submit() {
    if (intent.kind === "empty" || isPending) {
      return;
    }

    generationRef.current += 1;
    const generation = generationRef.current;

    if (intent.kind === "paste" || intent.kind === "invalid-paste") {
      setPopoverOpen(false);
      searchMutation.reset();
      pasteMutation.mutate({ pasted: input.trim(), generation });
      return;
    }

    pasteMutation.reset();
    searchMutation.mutate({ query: intent.query, generation });
  }

  function holdHit(hit: HeldReleaseResponse) {
    generationRef.current += 1;
    setInputState("");
    setPopoverOpen(false);
    searchMutation.reset();
    pasteMutation.reset();
    onHold(hit);
  }

  function clearHits() {
    generationRef.current += 1;
    setPopoverOpen(false);
    searchMutation.reset();
  }

  function openPopover() {
    if (hasSearched) {
      setPopoverOpen(true);
    }
  }

  function dismiss() {
    setPopoverOpen(false);
    if (searchMutation.isError) {
      searchMutation.reset();
    }
    if (pasteMutation.isError) {
      pasteMutation.reset();
    }
  }

  return {
    action,
    input,
    hits,
    hasSearched,
    popoverOpen: popoverOpen && hasSearched && !isPending && !error,
    isPending,
    error,
    errorMessage: lookupErrorMessage(error),
    setInput,
    submit,
    holdHit,
    clearHits,
    openPopover,
    dismiss,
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
