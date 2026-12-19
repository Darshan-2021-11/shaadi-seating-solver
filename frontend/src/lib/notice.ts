import { useSyncExternalStore } from "react";

/** A small app-wide notice (toast) for events dropped from the local list because the server no longer has them. */
export const REMOVED_ONE = "This event no longer exists (deleted or expired). It has been removed from your list.";

let removed = 0;
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((l) => l());
}

/** Records that `n` stale events were dropped; several drops while the notice is open are aggregated. */
export function reportRemoved(n = 1): void {
  removed += n;
  emit();
}

export function dismissNotice(): void {
  removed = 0;
  emit();
}

export function noticeText(count: number): string | null {
  if (count <= 0) return null;
  return count === 1 ? REMOVED_ONE : `${count} old events were removed from your list (deleted or expired).`;
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useNotice(): string | null {
  const count = useSyncExternalStore(subscribe, () => removed, () => 0);
  return noticeText(count);
}
