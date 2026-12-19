// FAKE API: in-memory store for local UI development only (VITE_USE_FAKE_API=1). Never deployed.
import {
  ApiError,
  type ConstraintDeleter,
  type DeleteConstraintResponse,
  type DeleteEventResponse,
  type EventDeleter,
} from "./client";
import type {
  ActivityEntry,
  AddConstraintRequest,
  ApiClient,
  ConstraintView,
  CreateEventRequest,
  CreateEventResponse,
  EventView,
  GuestSummary,
  GuestView,
  ImportGuestsResponse,
  SolveResult,
  SolveView,
  Tag,
  Violation,
} from "./types";

const DELAY_MS = 150;

interface FakeRun {
  solve: SolveView;
  polls: number;
}

interface FakeEvent {
  event: EventView;
  runs: Map<string, FakeRun>;
}

function hex(n: number): string {
  let s = "";
  for (let i = 0; i < n; i++) s += Math.floor(Math.random() * 16).toString(16);
  return s;
}

function randomId(n: number): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let s = "";
  for (let i = 0; i < n; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

function nowIso(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function parseCsv(csv: string): GuestView[] {
  const lines = csv.replace(/^\uFEFF/, "").split("\n").map((l) => l.replace(/\r$/, ""));
  if (lines.length === 0 || lines[0].trim() === "") throw new ApiError("CSV_EMPTY", "The CSV is empty", 422);
  const header = lines[0].split(",").map((h) => h.trim().toLowerCase());
  const col = (name: string) => header.indexOf(name);
  if (col("name") < 0) throw new ApiError("CSV_MISSING_NAME_COLUMN", "The CSV has no name column", 422);
  const guests: GuestView[] = [];
  for (let i = 1; i < lines.length; i++) {
    const fields = lines[i].split(",").map((f) => f.trim());
    if (fields.every((f) => f === "")) continue;
    const get = (name: string) => (col(name) >= 0 ? (fields[col(name)] ?? "") : "");
    const name = get("name");
    if (name.length < 1 || name.length > 60) {
      throw new ApiError("CSV_BAD_ROW", `line ${i + 1}: name must be 1-60 characters`, 422);
    }
    const tags = get("tags")
      .split(";")
      .map((t) => t.trim().toLowerCase())
      .filter((t) => t !== "");
    for (const t of tags) {
      if (t !== "elder" && t !== "wheelchair") {
        throw new ApiError("CSV_BAD_ROW", `line ${i + 1}: unknown tag "${t}"`, 422);
      }
    }
    guests.push({
      id: "g" + String(guests.length + 1).padStart(3, "0"),
      name,
      household: get("household") || null,
      group: get("group") || null,
      tags: [...new Set(tags)].sort() as Tag[],
    });
  }
  if (guests.length === 0) throw new ApiError("CSV_EMPTY", "The CSV has no guest rows", 422);
  if (guests.length > 400) throw new ApiError("CSV_TOO_MANY_ROWS", "At most 400 guests", 422);
  return guests;
}

function summarize(guests: GuestView[]): GuestSummary {
  const households = new Set(guests.filter((g) => g.household).map((g) => g.household!.trim().toLowerCase()));
  const groups = new Set(guests.filter((g) => g.group).map((g) => g.group));
  return {
    guests: guests.length,
    households: households.size,
    groups: groups.size,
    elders: guests.filter((g) => g.tags.includes("elder")).length,
    wheelchair: guests.filter((g) => g.tags.includes("wheelchair")).length,
  };
}

function solveSimply(event: EventView): SolveResult {
  const { tables, guests, constraints } = event;
  const assignment: Record<string, string[]> = {};
  const tableOf: Record<string, string> = {};
  for (const t of tables) assignment[t.id] = [];
  let ti = 0;
  for (const g of guests) {
    for (let tries = 0; tries < tables.length; tries++) {
      const t = tables[(ti + tries) % tables.length];
      if (assignment[t.id].length < t.capacity) {
        assignment[t.id].push(g.id);
        tableOf[g.id] = t.id;
        ti = (ti + tries + 1) % tables.length;
        break;
      }
    }
  }
  const byId = new Map(guests.map((g) => [g.id, g]));
  const tableById = new Map(tables.map((t) => [t.id, t]));
  const elders = guests.filter((g) => g.tags.includes("elder"));
  const violations: Violation[] = [];
  let apartSatisfied = 0;
  let togetherSatisfied = 0;
  for (const c of constraints) {
    const same = tableOf[c.guestIds[0]] === tableOf[c.guestIds[1]];
    if (c.kind === "APART") {
      if (same) {
        violations.push({
          code: "APART_BROKEN",
          tableId: tableOf[c.guestIds[0]] ?? null,
          guestIds: [...c.guestIds],
          message: `${c.guestIds[0]} and ${c.guestIds[1]} must sit apart`,
        });
      } else apartSatisfied++;
    } else if (same) togetherSatisfied++;
  }
  let score = 0;
  for (const t of tables) {
    const seated = assignment[t.id].map((id) => byId.get(id)!);
    const groupCounts = new Map<string, number>();
    for (const g of seated) if (g.group) groupCounts.set(g.group, (groupCounts.get(g.group) ?? 0) + 1);
    for (const n of groupCounts.values()) score += (n * (n - 1)) / 2;
    if (t.warmth === "warm") for (const g of seated) score += g.tags.includes("elder") ? 6 : 1;
    if (t.warmth === "draughty") score -= seated.length;
  }
  const grouped = guests.filter((g) => g.group);
  const withMate = grouped.filter((g) =>
    assignment[tableOf[g.id]]?.some((o) => o !== g.id && byId.get(o)!.group === g.group),
  ).length;
  const b = grouped.length;
  const hard = violations.length;
  return {
    bestSeed: 1,
    score,
    hardViolations: hard,
    violations,
    assignment,
    metrics: {
      guestsSeated: Object.keys(tableOf).length,
      tablesUsed: tables.filter((t) => assignment[t.id].length > 0).length,
      eldersAtWarm: elders.filter((g) => tableById.get(tableOf[g.id])?.warmth === "warm").length,
      eldersTotal: elders.length,
      withGroupmatePct: b > 0 ? Math.floor((200 * withMate + b) / (2 * b)) : 100,
      apartSatisfied,
      apartTotal: constraints.filter((c) => c.kind === "APART").length,
      togetherSatisfied,
      togetherTotal: constraints.filter((c) => c.kind === "TOGETHER").length,
    },
    candidates: [1, 2, 3, 4].map((seed) => ({
      seed,
      score: score - (seed - 1) * 3,
      hardViolations: hard,
      elapsedMs: 400 + seed * 37,
    })),
  };
}

export function createFakeClient(onActivity: (e: ActivityEntry) => void): ApiClient & ConstraintDeleter & EventDeleter {
  const store = new Map<string, FakeEvent>();
  let requestCount = 0;

  async function run<T>(method: string, path: string, status: number, fn: () => T): Promise<T> {
    const at = new Date().toISOString();
    const t0 = performance.now();
    await new Promise((r) => setTimeout(r, DELAY_MS));
    requestCount += 1;
    const requestId = `fake-${requestCount}`;
    try {
      const result = fn();
      onActivity({ at, method, path, status, ms: Math.round(performance.now() - t0), requestId });
      return clone(result);
    } catch (e) {
      const code = e instanceof ApiError ? e.status : 500;
      onActivity({ at, method, path, status: code, ms: Math.round(performance.now() - t0), requestId });
      throw e;
    }
  }

  function load(eventId: string): FakeEvent {
    const fe = store.get(eventId);
    if (!fe) throw new ApiError("NOT_FOUND", "Event not found", 404);
    return fe;
  }

  const enc = encodeURIComponent;

  return {
    createEvent(req: CreateEventRequest): Promise<CreateEventResponse> {
      return run("POST", "/events", 201, () => {
        const name = (req.name ?? "").trim();
        if (name.length < 1 || name.length > 80) {
          throw new ApiError("INVALID_EVENT", "name must be 1-80 characters", 422);
        }
        if (!Array.isArray(req.tables) || req.tables.length < 1) {
          throw new ApiError("INVALID_EVENT", "tables must be a list of at least 1 table", 422);
        }
        req.tables.forEach((t, i) => {
          if (!Number.isInteger(t.capacity) || t.capacity < 2 || t.capacity > 20) {
            throw new ApiError("INVALID_EVENT", `tables[${i}].capacity must be 2-20`, 422);
          }
        });
        const totalSeats = req.tables.reduce((sum, t) => sum + t.capacity, 0);
        if (totalSeats > 400) {
          throw new ApiError("INVALID_EVENT", `total seats must be at most 400 (got ${totalSeats})`, 422);
        }
        const eventId = randomId(19);
        const event: EventView = {
          eventId,
          name,
          createdAt: nowIso(),
          tables: req.tables.map((t, i) => ({ id: "t" + String(i + 1).padStart(2, "0"), ...t })),
          guests: [],
          guestSummary: null,
          constraints: [],
          latestSolve: null,
        };
        store.set(eventId, { event, runs: new Map() });
        return { eventId, editToken: randomId(43), event };
      });
    },

    getEvent(eventId: string): Promise<EventView> {
      return run("GET", `/events/${enc(eventId)}`, 200, () => load(eventId).event);
    },

    importGuests(eventId: string, csv: string): Promise<ImportGuestsResponse> {
      return run("POST", `/events/${enc(eventId)}/guests`, 201, () => {
        const { event } = load(eventId);
        if (event.guestSummary !== null) {
          throw new ApiError("GUESTS_ALREADY_IMPORTED", "Guests were already imported for this event", 409);
        }
        const guests = parseCsv(csv);
        const seats = event.tables.reduce((s, t) => s + t.capacity, 0);
        if (guests.length > seats) {
          throw new ApiError("NOT_ENOUGH_SEATS", `${guests.length} guests for ${seats} seats`, 422);
        }
        const summary = summarize(guests);
        event.guests = guests;
        event.guestSummary = summary;
        return { guestCount: guests.length, summary, guests };
      });
    },

    addConstraint(eventId: string, req: AddConstraintRequest): Promise<ConstraintView> {
      return run("POST", `/events/${enc(eventId)}/constraints`, 201, () => {
        const { event } = load(eventId);
        if (event.guests.length === 0) {
          throw new ApiError("GUESTS_NOT_IMPORTED", "Import guests first", 409);
        }
        const ids = req.guestIds;
        if (
          (req.kind !== "APART" && req.kind !== "TOGETHER") ||
          !Array.isArray(ids) ||
          ids.length !== 2 ||
          ids.some((x) => typeof x !== "string")
        ) {
          throw new ApiError("INVALID_CONSTRAINT", "A rule needs a kind and exactly 2 guests", 422);
        }
        if (event.constraints.length >= 100) {
          throw new ApiError("TOO_MANY_CONSTRAINTS", "At most 100 rules", 422);
        }
        if (ids[0] === ids[1]) throw new ApiError("SAME_GUEST", "Pick two different guests", 422);
        const known = new Set(event.guests.map((g) => g.id));
        const unknown = ids.find((x) => !known.has(x));
        if (unknown) throw new ApiError("UNKNOWN_GUEST", `Unknown guest ${unknown}`, 422);
        const sorted = [...ids].sort() as [string, string];
        if (
          event.constraints.some(
            (c) => c.kind === req.kind && c.guestIds[0] === sorted[0] && c.guestIds[1] === sorted[1],
          )
        ) {
          throw new ApiError("DUPLICATE_CONSTRAINT", "This rule already exists", 409);
        }
        const constraint: ConstraintView = {
          id: "c_" + hex(12),
          kind: req.kind,
          guestIds: sorted,
          createdAt: nowIso(),
        };
        event.constraints.push(constraint);
        return constraint;
      });
    },

    setTableWarmth(eventId: string, tableId: string, warmth: "warm" | "neutral"): Promise<EventView> {
      return run("POST", `/events/${enc(eventId)}/tables/${enc(tableId)}/warmth`, 200, () => {
        const { event } = load(eventId);
        const table = event.tables.find((t) => t.id === tableId);
        if (!table) throw new ApiError("NOT_FOUND", "Table not found", 404);
        if (table.warmth === "draughty") throw new ApiError("INVALID_EVENT", "Draughty tables have no heater", 422);
        table.warmth = warmth;
        return event;
      });
    },

    deleteEvent(eventId: string, token: string): Promise<DeleteEventResponse> {
      void token;
      return run("DELETE", `/events/${enc(eventId)}`, 200, () => {
        load(eventId);
        store.delete(eventId);
        return { deleted: eventId };
      });
    },

    deleteConstraint(eventId: string, constraintId: string): Promise<DeleteConstraintResponse> {
      return run("DELETE", `/events/${enc(eventId)}/constraints/${enc(constraintId)}`, 200, () => {
        const { event } = load(eventId);
        const i = event.constraints.findIndex((c) => c.id === constraintId);
        if (i < 0) throw new ApiError("NOT_FOUND", "Rule not found", 404);
        event.constraints.splice(i, 1);
        return { deleted: constraintId };
      });
    },

    startSolve(eventId: string): Promise<SolveView> {
      return run("POST", `/events/${enc(eventId)}/solves`, 202, () => {
        const fe = load(eventId);
        if (fe.event.guests.length === 0) {
          throw new ApiError("GUESTS_NOT_IMPORTED", "Import guests first", 409);
        }
        const started = nowIso();
        const runId = "r" + started.replace(/[-:]/g, "") + "-" + hex(6);
        const solve: SolveView = {
          runId,
          status: "RUNNING",
          startedAt: started,
          finishedAt: null,
          executionArn: null,
          consoleUrl: null,
          result: null,
          error: null,
        };
        fe.runs.set(runId, { solve, polls: 0 });
        fe.event.latestSolve = solve;
        return solve;
      });
    },

    getSolve(eventId: string, runId: string): Promise<SolveView> {
      return run("GET", `/events/${enc(eventId)}/solves/${enc(runId)}`, 200, () => {
        const fe = load(eventId);
        const r = fe.runs.get(runId);
        if (!r) throw new ApiError("NOT_FOUND", "Solve run not found", 404);
        r.polls += 1;
        if (r.polls >= 2 && r.solve.status === "RUNNING") {
          r.solve = { ...r.solve, status: "DONE", finishedAt: nowIso(), result: solveSimply(fe.event) };
          if (fe.event.latestSolve?.runId === runId) fe.event.latestSolve = r.solve;
        }
        return r.solve;
      });
    },
  };
}
