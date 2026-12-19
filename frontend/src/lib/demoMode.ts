import { useSyncExternalStore } from "react";

const KEY = "shaadi.demo";
const listeners = new Set<() => void>();
let memory = false; // fallback when localStorage is unavailable

function readStored(): boolean {
  try {
    const v = window.localStorage.getItem(KEY);
    if (v !== null) return v === "1";
  } catch {
    // storage blocked: use the in-memory value
  }
  return memory;
}

/** Sets demo mode, persists it when storage works, and notifies subscribers. */
export function setDemoMode(on: boolean): void {
  memory = on;
  try {
    window.localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    // storage blocked: the in-memory value still applies for this page load
  }
  listeners.forEach((l) => l());
}

export function isDemoMode(): boolean {
  return readStored();
}

/** Applies `?demo=1` / `?demo=0` from the query string or the hash query; call once at start-up. */
export function applyDemoParam(): void {
  const hashQuery = window.location.hash.includes("?") ? window.location.hash.split("?")[1] : "";
  for (const q of [window.location.search, hashQuery]) {
    const v = new URLSearchParams(q).get("demo");
    if (v === "1" || v === "0") {
      setDemoMode(v === "1");
      return;
    }
  }
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

export function useDemoMode(): boolean {
  return useSyncExternalStore(subscribe, readStored, () => false);
}
