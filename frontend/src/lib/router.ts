import { useEffect, useSyncExternalStore } from "react";

export const SECTIONS = ["hall", "guests", "rules", "plan"] as const;
export type Section = (typeof SECTIONS)[number];

export type Route =
  | { page: "create"; demo?: boolean }
  | { page: "events" }
  | { page: "view"; eventId: string; token: string }
  | { page: "event"; eventId: string; section: Section | null };

export function eventHash(eventId: string, section?: Section | null): string {
  return `#/e/${encodeURIComponent(eventId)}${section ? `/${section}` : ""}`;
}

/** Layout v2 (F9): the old Late RSVP, Export and Share sections moved into Guests and Plan. */
const LEGACY_SECTIONS: Record<string, Section> = { rsvp: "guests", export: "plan", share: "plan" };

/** The new hash for an old section route, or null when the hash needs no redirect. */
export function legacyRedirect(hash: string): string | null {
  const m = /^#\/e\/([^/?#]+)\/(rsvp|export|share)(?:[/?#]|$)/.exec(hash);
  return m ? `#/e/${m[1]}/${LEGACY_SECTIONS[m[2]]}` : null;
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
  const n = /^#\/new(?:\?(.*))?$/.exec(hash);
  if (n) return { page: "create", demo: new URLSearchParams(n[1] ?? "").get("demo") === "1" };
  if (/^#\/new[/#]/.test(hash)) return { page: "create" };
  // Landing: the events page (it shows an empty state when this browser holds no events).
  return { page: "events" };
}

function subscribe(cb: () => void): () => void {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
}

const getHash = () => window.location.hash;

export function useHashRoute(): Route {
  const hash = useSyncExternalStore(subscribe, getHash, () => "");
  const redirect = legacyRedirect(hash);
  useEffect(() => {
    if (redirect !== null) window.location.replace(redirect);
  }, [redirect]);
  return parseHash(redirect ?? hash);
}

export function navigate(hash: string): void {
  window.location.hash = hash;
}
