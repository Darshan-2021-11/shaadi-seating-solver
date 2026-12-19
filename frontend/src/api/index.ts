import { addActivity } from "../lib/activity";
import { getToken } from "../lib/storage";
import { ApiError, createHttpClient } from "./client";
import { createFakeClient } from "./fake";
import type { ApiClient } from "./types";

export type ApiMode = "fake" | "http" | "unconfigured";

const BASE_URL: string = import.meta.env.VITE_API_BASE_URL ?? "";

export const API_MODE: ApiMode =
  import.meta.env.VITE_USE_FAKE_API === "1" ? "fake" : BASE_URL ? "http" : "unconfigured";

function unconfigured(): Promise<never> {
  return Promise.reject(new ApiError("UNCONFIGURED", "VITE_API_BASE_URL is not set", 0));
}

const unconfiguredClient: ApiClient = {
  createEvent: unconfigured,
  getEvent: unconfigured,
  importGuests: unconfigured,
  addConstraint: unconfigured,
  startSolve: unconfigured,
  getSolve: unconfigured,
};

export const api: ApiClient =
  API_MODE === "fake"
    ? createFakeClient(addActivity)
    : API_MODE === "http"
      ? createHttpClient(BASE_URL.replace(/\/+$/, ""), getToken, addActivity)
      : unconfiguredClient;

export function apiRegion(): string {
  if (API_MODE === "fake") return "FAKE";
  try {
    const host = new URL(BASE_URL).host;
    const m = /\.execute-api\.([a-z0-9-]+)\.amazonaws\.com$/.exec(host);
    if (m) return m[1];
  } catch {
    // not a URL
  }
  return "unknown";
}

export { ApiError };
export type * from "./types";
