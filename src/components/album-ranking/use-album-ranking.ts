"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  AlbumRankingError,
  fetchRankedPage,
  unrankRelease,
} from "@/lib/album-ranking/client";
import { SessionDeadError } from "@/lib/auth/errors";

const RANKED_PAGE_QUERY_PREFIX = ["album-ranking", "ranked-page"] as const;
const UNRANK_MUTATION_SCOPE = { id: "album-ranking-unrank" } as const;

export function useAlbumRanking() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);

  const rankedPageQuery = useQuery({
    queryKey: rankedPageQueryKey(page),
    queryFn: () => fetchRankedPage(page),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
    retry: false,
  });

  const unrankMutation = useMutation({
    mutationFn: (albumId: string) => unrankRelease(albumId, page),
    scope: UNRANK_MUTATION_SCOPE,
    onSuccess: (loaded) => {
      dropOtherRankedPages(queryClient, loaded.page);
      queryClient.setQueryData(rankedPageQueryKey(loaded.page), loaded);
      setPage(loaded.page);
    },
  });

  useEffect(() => {
    return () => {
      queryClient.removeQueries({ queryKey: ["album-ranking"] });
    };
  }, [queryClient]);

  useEffect(() => {
    const loadedPage = rankedPageQuery.data?.page;
    if (loadedPage !== undefined && loadedPage !== page) {
      setPage(loadedPage);
    }
  }, [page, rankedPageQuery.data?.page]);

  const sessionDead =
    rankedPageQuery.error instanceof SessionDeadError ||
    unrankMutation.error instanceof SessionDeadError;

  useEffect(() => {
    if (sessionDead) {
      router.push("/");
    }
  }, [router, sessionDead]);

  return {
    rankedPage: rankedPageQuery.data ?? null,
    errorMessage: rankingErrorMessage(
      sessionDead ? null : (rankedPageQuery.error ?? unrankMutation.error),
    ),
    isLoading: rankedPageQuery.isPending,
    unrankingId: unrankMutation.isPending
      ? (unrankMutation.variables ?? null)
      : null,
    handleUnrank: (albumId: string) => {
      unrankMutation.mutate(albumId);
    },
    handlePageChange: setPage,
  };
}

function rankedPageQueryKey(page: number) {
  return [...RANKED_PAGE_QUERY_PREFIX, page] as const;
}

function dropOtherRankedPages(
  queryClient: ReturnType<typeof useQueryClient>,
  keepPage: number,
) {
  for (const query of queryClient.getQueryCache().findAll({
    queryKey: RANKED_PAGE_QUERY_PREFIX,
  })) {
    if (query.queryKey[2] !== keepPage) {
      queryClient.removeQueries({ queryKey: query.queryKey, exact: true });
    }
  }
}

function rankingErrorMessage(error: unknown): string | null {
  if (!error) {
    return null;
  }

  if (error instanceof AlbumRankingError) {
    return error.message;
  }

  return "Something went wrong. Try again.";
}
