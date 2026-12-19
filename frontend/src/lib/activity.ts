import { useSyncExternalStore } from "react";
import type { ActivityEntry } from "../api/types";

const MAX = 20;
let entries: ActivityEntry[] = [];
const listeners = new Set<() => void>();

export function addActivity(e: ActivityEntry): void {
  entries = [e, ...entries].slice(0, MAX);
  for (const l of listeners) l();
}

export function getActivity(): ActivityEntry[] {
  return entries;
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useActivity(): ActivityEntry[] {
  return useSyncExternalStore(subscribe, getActivity, getActivity);
}
