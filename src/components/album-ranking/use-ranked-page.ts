"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { fetchRankedPage } from "@/lib/album-ranking/client";

export function useRankedPage(enabled: boolean) {
  const [page, setPage] = useState(1);
  const [pageError, setPageError] = useState<unknown>(null);
  const lastSuccessfulPageRef = useRef(1);

  const query = useQuery({
    queryKey: rankedPageQueryKey(page),
    queryFn: () => fetchRankedPage(page),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
    retry: false,
    enabled,
  });

  useEffect(() => {
    const loadedPage = query.data?.page;
    if (loadedPage !== undefined) {
      lastSuccessfulPageRef.current = loadedPage;
      if (loadedPage !== page) {
        setPage(loadedPage);
      }
    }
  }, [page, query.data?.page]);

  useEffect(() => {
    if (!query.isError) {
      return;
    }

    setPageError(query.error);
    if (page !== lastSuccessfulPageRef.current) {
      setPage(lastSuccessfulPageRef.current);
    }
  }, [page, query.error, query.isError]);

  return {
    page,
    data: query.data ?? null,
    isPending: query.isPending,
    error: pageError ?? query.error,
    changePage: (nextPage: number) => {
      setPageError(null);
      setPage(nextPage);
    },
  };
}

export const RANKED_PAGE_QUERY_PREFIX = [
  "album-ranking",
  "ranked-page",
] as const;

export function rankedPageQueryKey(page: number) {
  return [...RANKED_PAGE_QUERY_PREFIX, page] as const;
}
