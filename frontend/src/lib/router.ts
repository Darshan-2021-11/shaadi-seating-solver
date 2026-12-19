import { useSyncExternalStore } from "react";
import { listEvents } from "./storage";

export const SECTIONS = ["hall", "guests", "rules", "plan", "rsvp", "export", "share"] as const;
export type Section = (typeof SECTIONS)[number];

export type Route =
  | { page: "create" }
  | { page: "events" }
  | { page: "view"; eventId: string; token: string }
  | { page: "event"; eventId: string; section: Section | null };

export function eventHash(eventId: string, section?: Section | null): string {
  return `#/e/${encodeURIComponent(eventId)}${section ? `/${section}` : ""}`;
}

function parseHash(hash: string): Route {
  const m = /^#\/e\/([^/?#]+)(?:\/([^/?#]*))?/.exec(hash);
  if (m) {
    try {
      const section = (SECTIONS as readonly string[]).includes(m[2] ?? "") ? (m[2] as Section) : null;
      return { page: "event", eventId: decodeURIComponent(m[1]), section };
    } catch {
      return { page: "create" };
    }
  }
  const v = /^#\/v\/([^/?#]+)(?:\?(.*))?$/.exec(hash);
  if (v) {
    try {
      return { page: "view", eventId: decodeURIComponent(v[1]), token: new URLSearchParams(v[2] ?? "").get("t") ?? "" };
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
