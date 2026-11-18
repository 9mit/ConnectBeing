"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export const NETWORK_ERROR = "Connection lost. Please try again.";

/** React 18 transitions do not track promises. Keep async mutations pending explicitly. */
export function useAsyncTask(onError: (message: string) => void) {
  const [pending, setPending] = useState(false);
  const running = useRef(false);
  const mounted = useRef(true);
  const errorHandler = useRef(onError);
  errorHandler.current = onError;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const run = useCallback((task: () => void | Promise<unknown>): void => {
    if (running.current || !mounted.current) return;
    running.current = true;
    setPending(true);
    void (async () => {
      try {
        await task();
      } catch {
        if (mounted.current) errorHandler.current(NETWORK_ERROR);
      } finally {
        running.current = false;
        if (mounted.current) setPending(false);
      }
    })();
  }, []);

  return [pending, run] as const;
}
