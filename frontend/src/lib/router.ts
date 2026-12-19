import { useSyncExternalStore } from "react";

export type Route = { page: "create" } | { page: "event"; eventId: string };

function parseHash(hash: string): Route {
  const m = /^#\/e\/([^/?#]+)/.exec(hash);
  if (m) {
    try {
      return { page: "event", eventId: decodeURIComponent(m[1]) };
    } catch {
      return { page: "create" };
    }
  }
  return { page: "create" };
}

function subscribe(cb: () => void): () => void {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
}

const getHash = () => window.location.hash;

export function useHashRoute(): Route {
  const hash = useSyncExternalStore(subscribe, getHash, () => "");
  return parseHash(hash);
}

export function navigate(hash: string): void {
  window.location.hash = hash;
}
