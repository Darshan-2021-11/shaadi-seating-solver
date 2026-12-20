import type {
  ActivityEntry,
  AddConstraintRequest,
  ApiClient,
  ConstraintView,
  CreateEventRequest,
  CreateEventResponse,
  EvaluateResponse,
  EventView,
  HallTableInput,
  ImportGuestsResponse,
  ParseRulesResponse,
  ReadAuth,
  RsvpRequest,
  RsvpResponse,
  ShareResponse,
  StartSolveOptions,
  SolveView,
  Warmth,
  ChaosCap,
  ReseatPreviewResponse,
} from "./types";
import { normalizeSolve } from "../lib/plan";

export class ApiError extends Error {
  code: string;
  status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
}

const enc = encodeURIComponent;

/** A request that has not finished after this long is aborted, so no page waits forever on a stalled connection. */
export const REQUEST_TIMEOUT_MS = 15_000;
/** Idempotent GETs use a shorter per-attempt timeout and are retried on stalls (never on HTTP responses). */
export const GET_TIMEOUT_MS = 8_000;
export const GET_RETRY_BACKOFF_MS = [500, 1_000];

export function isTimeout(err: unknown): boolean {
  return err instanceof ApiError && err.code === "TIMEOUT";
}

/** Extra write added by the 2026-12-19T16:35Z change (DELETE /events/{eventId}/constraints/{constraintId}).
 * Kept outside the core ApiClient contract; check support with hasDeleteConstraint. */
export interface DeleteConstraintResponse {
  deleted: string;
}

export interface ConstraintDeleter {
  deleteConstraint(eventId: string, constraintId: string): Promise<DeleteConstraintResponse>;
}

export function hasDeleteConstraint<T extends object>(client: T): client is T & ConstraintDeleter {
  return typeof (client as Partial<ConstraintDeleter>).deleteConstraint === "function";
}

/** Extra write added (DELETE /events/{eventId}); outside the core ApiClient contract. */
export interface DeleteEventResponse {
  deleted: string;
}

export interface EventDeleter {
  deleteEvent(eventId: string, token: string): Promise<DeleteEventResponse>;
}

export function hasDeleteEvent<T extends object>(client: T): client is T & EventDeleter {
  return typeof (client as Partial<EventDeleter>).deleteEvent === "function";
}

export function createHttpClient(
  baseUrl: string,
  getToken: (eventId: string) => string | null,
  onActivity: (e: ActivityEntry) => void,
): ApiClient & ConstraintDeleter & EventDeleter {
  async function call<T>(
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    path: string,
    eventId: string | null,
    body?: unknown,
    tokenOverride?: string,
    viewToken?: string,
  ): Promise<T> {
    if (method !== "GET") return callOnce<T>(method, path, eventId, REQUEST_TIMEOUT_MS, body, tokenOverride, viewToken);
    for (let i = 0; ; i++) {
      try {
        return await callOnce<T>(method, path, eventId, GET_TIMEOUT_MS, body, tokenOverride, viewToken);
      } catch (err) {
        // Only transport failures (status 0) are retried; any HTTP response is final.
        if (!(err instanceof ApiError && err.status === 0) || i >= GET_RETRY_BACKOFF_MS.length) throw err;
        await new Promise((r) => setTimeout(r, GET_RETRY_BACKOFF_MS[i]));
      }
    }
  }

  async function callOnce<T>(
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    path: string,
    eventId: string | null,
    timeoutMs: number,
    body?: unknown,
    tokenOverride?: string,
    viewToken?: string,
  ): Promise<T> {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (viewToken) headers["x-view-token"] = viewToken;
    else if (eventId !== null) {
      const token = tokenOverride ?? getToken(eventId);
      if (token) headers["x-edit-token"] = token;
    }
    const at = new Date().toISOString();
    const t0 = performance.now();
    let res: Response;
    const ctrl = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, timeoutMs);
    let data: unknown;
    try {
      res = await fetch(baseUrl + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: ctrl.signal,
      });
      try {
        data = await res.json();
      } catch (e) {
        if (timedOut) throw e;
        data = null;
      }
    } catch {
      onActivity({ at, method, path, status: 0, ms: Math.round(performance.now() - t0), requestId: null });
      if (timedOut) throw new ApiError("TIMEOUT", "The server took too long to respond", 0);
      throw new ApiError("NETWORK", "Could not reach the API", 0);
    } finally {
      clearTimeout(timer);
    }
    const ms = Math.round(performance.now() - t0);
    onActivity({ at, method, path, status: res.status, ms, requestId: res.headers.get("apigw-requestid") });
    if (!res.ok) {
      const err = (data as { error?: { code?: unknown; message?: unknown } } | null)?.error;
      if (err && typeof err.code === "string") {
        throw new ApiError(err.code, typeof err.message === "string" ? err.message : err.code, res.status);
      }
      throw new ApiError(`HTTP_${res.status}`, `Request failed with status ${res.status}`, res.status);
    }
    return data as T;
  }

  return {
    createEvent: (req: CreateEventRequest) => call<CreateEventResponse>("POST", "/events", null, req),
    getEvent: async (eventId: string, auth?: ReadAuth) => {
      const ev = (
        await call<{ event: EventView }>("GET", `/events/${enc(eventId)}`, eventId, undefined, auth?.editToken, auth?.viewToken)
      ).event;
      return ev.latestSolve ? { ...ev, latestSolve: normalizeSolve(ev.latestSolve) } : ev;
    },
    importGuests: (eventId: string, csv: string) =>
      call<ImportGuestsResponse>("POST", `/events/${enc(eventId)}/guests`, eventId, { csv }),
    addConstraint: async (eventId: string, req: AddConstraintRequest) =>
      (await call<{ constraint: ConstraintView }>("POST", `/events/${enc(eventId)}/constraints`, eventId, req))
        .constraint,
    startSolve: async (eventId: string, opts?: StartSolveOptions) =>
      normalizeSolve(
        (
          await call<{ solve: SolveView }>(
          "POST",
          `/events/${enc(eventId)}/solves`,
          eventId,
          opts?.manualAssignment
            ? { manualAssignment: opts.manualAssignment }
            : opts?.keepSeatsFrom
              ? { keepSeatsFrom: opts.keepSeatsFrom }
              : {},
          )
        ).solve,
      ),
    pinGuest: async (eventId: string, token: string, guestId: string, tableId: string) =>
      (
        await call<{ constraint: ConstraintView }>(
          "POST",
          `/events/${enc(eventId)}/constraints`,
          eventId,
          { kind: "PIN", guestIds: [guestId], tableId },
          token,
        )
      ).constraint,
    parseRules: (eventId: string, token: string, text: string) =>
      call<ParseRulesResponse>("POST", `/events/${enc(eventId)}/constraints/parse`, eventId, { text }, token),
    rsvp: (eventId: string, token: string, req: RsvpRequest) =>
      call<RsvpResponse>("POST", `/events/${enc(eventId)}/guests/rsvp`, eventId, req, token),
    getSolve: async (eventId: string, runId: string, auth?: ReadAuth) =>
      normalizeSolve(
        (
        await call<{ solve: SolveView }>(
          "GET",
          `/events/${enc(eventId)}/solves/${enc(runId)}`,
          eventId,
          undefined,
          auth?.editToken,
          auth?.viewToken,
        )
        ).solve,
      ),
    getLatestSolve: async (eventId: string, auth: ReadAuth) =>
      normalizeSolve(
        (
        await call<{ solve: SolveView }>(
          "GET",
          `/events/${enc(eventId)}/solves/latest`,
          eventId,
          undefined,
          auth.editToken,
          auth.viewToken,
        )
        ).solve,
      ),
    shareEvent: (eventId: string, token: string) =>
      call<ShareResponse>("POST", `/events/${enc(eventId)}/share`, eventId, {}, token),
    reseatPreview: async (eventId: string, token: string, cap: ChaosCap) => {
      const p = (
        await call<{ preview: ReseatPreviewResponse }>("POST", `/events/${enc(eventId)}/reseat-preview`, eventId, { cap }, token)
      ).preview;
      return p.solve ? { ...p, solve: normalizeSolve(p.solve) } : p;
    },
    acceptReseat: async (eventId: string, token: string, runId: string) =>
      normalizeSolve(
        (
          await call<{ solve: SolveView }>(
            "POST",
            `/events/${enc(eventId)}/reseat-preview/${enc(runId)}/accept`,
            eventId,
            {},
            token,
          )
        ).solve,
      ),
    evaluatePlan: (eventId: string, token: string, assignment: Record<string, string>) =>
      call<EvaluateResponse>("POST", `/events/${enc(eventId)}/evaluate`, eventId, { assignment }, token),
    setTableWarmth: async (eventId: string, tableId: string, warmth: Warmth) =>
      (
        await call<{ event: EventView }>(
          "POST",
          `/events/${enc(eventId)}/tables/${enc(tableId)}/warmth`,
          eventId,
          { warmth },
        )
      ).event,
    updateTables: async (eventId: string, token: string, tables: HallTableInput[]) =>
      (await call<{ event: EventView }>("PUT", `/events/${enc(eventId)}/tables`, eventId, { tables }, token)).event,
    setEndDate: async (eventId: string, token: string, endDate: string) =>
      (await call<{ event: EventView }>("PATCH", `/events/${enc(eventId)}`, eventId, { endDate }, token)).event,
    deleteEvent: (eventId: string, token: string) =>
      call<DeleteEventResponse>("DELETE", `/events/${enc(eventId)}`, eventId, undefined, token),
    deleteConstraint: (eventId: string, constraintId: string) =>
      call<DeleteConstraintResponse>(
        "DELETE",
        `/events/${enc(eventId)}/constraints/${enc(constraintId)}`,
        eventId,
      ),
  };
}
