"use client";
import { useEffect, useSyncExternalStore } from "react";

function subscribe(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

/** navigator.onLine (fast but optimistic). Combine with real request results. */
export function useOnlineStatus(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}

/** Runs `fn` when the browser regains connectivity and every `intervalMs`. */
export function useOnReconnect(fn: () => void, intervalMs = 30_000): void {
  useEffect(() => {
    const run = () => {
      if (navigator.onLine) fn();
    };
    window.addEventListener("online", run);
    const timer = window.setInterval(run, intervalMs);
    return () => {
      window.removeEventListener("online", run);
      window.clearInterval(timer);
    };
  }, [fn, intervalMs]);
}
