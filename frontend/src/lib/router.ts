import { useSyncExternalStore } from "react";
import { listEvents } from "./storage";

export type Route = { page: "create" } | { page: "events" } | { page: "event"; eventId: string };

function parseHash(hash: string): Route {
  const m = /^#\/e\/([^/?#]+)/.exec(hash);
  if (m) {
    try {
      return { page: "event", eventId: decodeURIComponent(m[1]) };
    } catch {
      return { page: "create" };
    }
  }
  if (/^#\/events(?:[/?#]|$)/.test(hash)) return { page: "events" };
  if (/^#\/new(?:[/?#]|$)/.test(hash)) return { page: "create" };
  // Landing: the events list when this browser holds events, else the Create page.
  return listEvents().length > 0 ? { page: "events" } : { page: "create" };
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
