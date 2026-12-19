const key = (eventId: string) => `shaadi.token.${eventId}`;

export function getToken(eventId: string): string | null {
  try {
    return window.localStorage.getItem(key(eventId));
  } catch {
    return null;
  }
}

export function setToken(eventId: string, token: string): void {
  try {
    window.localStorage.setItem(key(eventId), token);
  } catch {
    // Storage unavailable (private mode or blocked); the token is lost for this browser.
  }
}

const INDEX_KEY = "shaadi.events";

export interface StoredEvent {
  eventId: string;
  name: string;
  createdAt: string;
  /** F7: "YYYY-MM-DD" the event ends on, when the user set one. */
  endDate?: string | null;
}

/** Events this browser created (per-browser only; there is no list-all API). Newest first. */
export function listEvents(): StoredEvent[] {
  try {
    const raw = window.localStorage.getItem(INDEX_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (e): e is StoredEvent =>
        typeof e === "object" &&
        e !== null &&
        typeof (e as StoredEvent).eventId === "string" &&
        typeof (e as StoredEvent).name === "string" &&
        typeof (e as StoredEvent).createdAt === "string",
    );
  } catch {
    return [];
  }
}

const listeners = new Set<() => void>();
let version = 0;

/** Lets the sidebar and pages follow index changes made anywhere in this tab. */
export function subscribeEvents(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function eventsVersion(): number {
  return version;
}

function changed(): void {
  version += 1;
  listeners.forEach((l) => l());
}

function writeEvents(list: StoredEvent[]): void {
  try {
    window.localStorage.setItem(INDEX_KEY, JSON.stringify(list));
  } catch {
    // Storage unavailable; the list is not kept.
  }
  changed();
}

export function addStoredEvent(entry: StoredEvent): void {
  writeEvents([entry, ...listEvents().filter((e) => e.eventId !== entry.eventId)]);
}

/** F7: remember (or clear) an event's end date in the local index. */
export function setStoredEndDate(eventId: string, endDate: string | null): void {
  const list = listEvents();
  if (!list.some((e) => e.eventId === eventId && (e.endDate ?? null) !== endDate)) return;
  writeEvents(list.map((e) => (e.eventId === eventId ? { ...e, endDate } : e)));
}

/** Removes the event from the index and drops its edit token. */
export function removeStoredEvent(eventId: string): void {
  writeEvents(listEvents().filter((e) => e.eventId !== eventId));
  try {
    window.localStorage.removeItem(key(eventId));
  } catch {
    // Storage unavailable.
  }
  changed();
}

const staleKey = (eventId: string) => `shaadi.stale.${eventId}`;

/** The run id of the plan that was current when the hall, guests or rules last changed (null when none is flagged). */
export function getStaleRun(eventId: string): string | null {
  try {
    return window.localStorage.getItem(staleKey(eventId));
  } catch {
    return null;
  }
}

export function setStaleRun(eventId: string, runId: string | null): void {
  try {
    if (runId === null) window.localStorage.removeItem(staleKey(eventId));
    else window.localStorage.setItem(staleKey(eventId), runId);
  } catch {
    // Storage unavailable: the flag only lasts for this page load.
  }
}
