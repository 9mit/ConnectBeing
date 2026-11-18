"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Debounce typing and discard responses from obsolete queries or filters. */
export function useDebouncedSearch<T>(query: string, search: (query: string) => Promise<T>, delay = 350) {
  const [result, setResult] = useState<T | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sequence = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  const run = useCallback(() => {
    clearTimeout(timer.current);
    const current = ++sequence.current;
    const value = query.trim();
    setError(null);
    setResult(null);
    setPending(Boolean(value));
    if (!value) return;
    void (async () => {
      try {
        const data = await search(value);
        if (sequence.current === current) setResult(data);
      } catch {
        if (sequence.current === current) setError("Search could not be completed. Please try again.");
      } finally {
        if (sequence.current === current) setPending(false);
      }
    })();
  }, [query, search]);

  useEffect(() => {
    setError(null);
    setResult(null);
    setPending(Boolean(query.trim()));
    timer.current = setTimeout(run, query.trim() ? delay : 0);
    return () => {
      clearTimeout(timer.current);
      sequence.current += 1;
    };
  }, [query, run, delay]);

  return { result, pending, error, run };
}
