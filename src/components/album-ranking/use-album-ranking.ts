"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  AlbumRankingError,
  fetchRankedPage,
  unrankRelease,
} from "@/lib/album-ranking/client";
import type { RankedPageResponse } from "@/lib/album-ranking/ranked-page-response";
import { SessionDeadError } from "@/lib/auth/errors";

export function useAlbumRanking() {
  const router = useRouter();
  const cacheRef = useRef(new Map<number, RankedPageResponse>());
  const [page, setPage] = useState(1);
  const [rankedPage, setRankedPage] = useState<RankedPageResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [unrankingId, setUnrankingId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load(nextPage: number) {
      const cached = cacheRef.current.get(nextPage);
      if (cached) {
        setRankedPage(cached);
        setErrorMessage(null);
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      setErrorMessage(null);

      try {
        const loaded = await fetchRankedPage(nextPage);
        if (cancelled) return;
        cacheRef.current.set(loaded.page, loaded);
        setRankedPage(loaded);
        setPage(loaded.page);
      } catch (error) {
        if (cancelled) return;
        if (error instanceof SessionDeadError) {
          router.push("/");
          return;
        }
        setErrorMessage(rankingErrorMessage(error));
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void load(page);

    return () => {
      cancelled = true;
    };
  }, [page, router]);

  useEffect(() => {
    const cache = cacheRef.current;
    return () => {
      cache.clear();
    };
  }, []);

  async function handleUnrank(albumId: string) {
    setUnrankingId(albumId);
    setErrorMessage(null);

    try {
      const loaded = await unrankRelease(albumId, page);
      cacheRef.current.clear();
      cacheRef.current.set(loaded.page, loaded);
      setRankedPage(loaded);
      setPage(loaded.page);
    } catch (error) {
      if (error instanceof SessionDeadError) {
        router.push("/");
        return;
      }
      setErrorMessage(rankingErrorMessage(error));
    } finally {
      setUnrankingId(null);
    }
  }

  function handlePageChange(nextPage: number) {
    setPage(nextPage);
  }

  return {
    rankedPage,
    errorMessage,
    isLoading,
    unrankingId,
    handleUnrank,
    handlePageChange,
  };
}

function rankingErrorMessage(error: unknown): string {
  if (error instanceof AlbumRankingError) {
    return error.message;
  }

  return "Something went wrong. Try again.";
}
