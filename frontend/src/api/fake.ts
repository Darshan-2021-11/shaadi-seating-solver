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
  GuestRow,
  HallTableInput,
  ImportGuestsResponse,
  EvaluateResponse,
  ParseRulesResponse,
  ChaosCap,
  ReseatPreviewResponse,
  ReadAuth,
  ShareResponse,
  SolveMetrics,
  PinConstraintRequest,
  RuleProposal,
  RsvpRequest,
  RsvpResponse,
  StartSolveOptions,
  SolveResult,
  SolveView,
  Tag,
  Violation,
  Warmth,
} from "./types";

const DELAY_MS = 150;

interface FakeRun {
  solve: SolveView;
  polls: number;
  keep?: Record<string, string[]>;
}

interface FakeEvent {
  event: EventView;
  runs: Map<string, FakeRun>;
  /** Unaccepted re-seat previews, by run id. They are never the event's plan. */
  previews?: Map<string, { solve: SolveView; basedOn: string }>;
  viewToken?: string;
  /** Highest table number ever issued, so ids are never reused. */
  maxTableNo?: number;
}

/** Feature switch for the plain-English rules box. FAKE API only: unset or "1" shows it (so demos keep it), "0" hides it.
 * The real switch is the backend's AI_RULES_ENABLED, returned as event.features.aiRules. */
function fakeAiRules(): boolean {
  return import.meta.env.VITE_FAKE_AI_RULES !== "0";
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

const DAY_MS = 86_400_000;
const IST_OFFSET_MS = 330 * 60_000;

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Today or later (UTC) and at most 365 days ahead; otherwise 422 INVALID_EVENT. */
function checkEndDate(endDate: unknown): string {
  const ok = typeof endDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(endDate) && !Number.isNaN(Date.parse(endDate));
  if (!ok) throw new ApiError("INVALID_EVENT", "endDate must be YYYY-MM-DD", 422);
  const d = endDate as string;
  const days = (Date.parse(d) - Date.parse(todayUtc())) / DAY_MS;
  if (days < 0) throw new ApiError("INVALID_EVENT", "endDate must be today or later", 422);
  if (days > 365) throw new ApiError("INVALID_EVENT", "endDate must be at most 365 days ahead", 422);
  return d;
}

/** End of endDate (23:59:59 IST) + 7 days; without endDate, 30 days after creation. Epoch seconds. */
function expiryFor(createdAt: string, endDate: string | null): number {
  if (endDate === null) return Math.floor((Date.parse(createdAt) + 30 * DAY_MS) / 1000);
  const endOfDayIst = Date.parse(`${endDate}T23:59:59Z`) - IST_OFFSET_MS;
  return Math.floor((endOfDayIst + 7 * DAY_MS) / 1000);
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

/** Minimal port of the backend score, shared by the fake solver and the fake evaluate.
 * `strict` also reports capacity, split households, broken pins and wheelchair access as hard violations. */
function scorePlan(
  event: EventView,
  assignment: Record<string, string[]>,
  strict: boolean,
): { score: number; violations: Violation[]; metrics: SolveMetrics } {
  const { tables, guests, constraints } = event;
  const tableOf: Record<string, string> = {};
  for (const [tid, ids] of Object.entries(assignment)) for (const id of ids) tableOf[id] = tid;
  const byId = new Map(guests.map((g) => [g.id, g]));
  const tableById = new Map(tables.map((t) => [t.id, t]));
  const elders = guests.filter((g) => g.tags.includes("elder"));
  const violations: Violation[] = [];
  let apartSatisfied = 0;
  let togetherSatisfied = 0;
  for (const c of constraints) {
    if (c.kind === "PIN") continue;
    const same = tableOf[c.guestIds[0]] === tableOf[c.guestIds[1]!];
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
  if (strict) {
    for (const t of tables) {
      const n = assignment[t.id]?.length ?? 0;
      if (n > t.capacity) {
        violations.push({ code: "CAPACITY", tableId: t.id, guestIds: [...assignment[t.id]], message: `Table ${t.label} has ${n} guests for ${t.capacity} seats` });
      }
    }
    const houses = new Map<string, GuestView[]>();
    for (const g of guests) {
      const k = g.household?.trim().toLowerCase();
      if (k) houses.set(k, [...(houses.get(k) ?? []), g]);
    }
    for (const members of houses.values()) {
      if (new Set(members.map((m) => tableOf[m.id])).size > 1) {
        violations.push({ code: "HOUSEHOLD_SPLIT", tableId: tableOf[members[0].id] ?? null, guestIds: members.map((m) => m.id), message: `${members[0].household} must sit together` });
      }
    }
    for (const c of constraints) {
      if (c.kind !== "PIN" || !c.tableId) continue;
      if (tableOf[c.guestIds[0]] !== c.tableId) {
        violations.push({ code: "PIN_BROKEN", tableId: c.tableId, guestIds: [c.guestIds[0]], message: `${byId.get(c.guestIds[0])?.name ?? c.guestIds[0]} is pinned to table ${tableById.get(c.tableId)?.label ?? c.tableId}` });
      }
    }
    for (const g of guests) {
      const t = tableById.get(tableOf[g.id]);
      if (t && g.tags.includes("wheelchair") && !t.accessible) {
        violations.push({ code: "WHEELCHAIR_ACCESS", tableId: t.id, guestIds: [g.id], message: `${g.name} needs a wheelchair-accessible table` });
      }
    }
  }
  const pins = constraints.filter((c) => c.kind === "PIN" && c.tableId);
  const metrics: SolveMetrics = {
    guestsSeated: Object.keys(tableOf).length,
    tablesUsed: tables.filter((t) => (assignment[t.id]?.length ?? 0) > 0).length,
    eldersAtWarm: elders.filter((g) => tableById.get(tableOf[g.id])?.warmth === "warm").length,
    eldersTotal: elders.length,
    withGroupmatePct: b > 0 ? Math.floor((200 * withMate + b) / (2 * b)) : 100,
    apartSatisfied,
    apartTotal: constraints.filter((c) => c.kind === "APART").length,
    togetherSatisfied,
    togetherTotal: constraints.filter((c) => c.kind === "TOGETHER").length,
  };
  if (strict && pins.length > 0) metrics.pinsKept = pins.filter((c) => tableOf[c.guestIds[0]] === c.tableId).length;
  return { score, violations, metrics };
}

function solveSimply(event: EventView, keep?: Record<string, string[]>): SolveResult {
  const { tables, guests, constraints } = event;
  const assignment: Record<string, string[]> = {};
  const tableOf: Record<string, string> = {};
  for (const t of tables) assignment[t.id] = [];
  const capOf = new Map(tables.map((t) => [t.id, t.capacity]));
  const place = (gid: string, tid: string) => {
    assignment[tid].push(gid);
    tableOf[gid] = tid;
  };
  const present = new Set(guests.map((g) => g.id));
  const pinned = new Map<string, string>();
  for (const c of constraints) if (c.kind === "PIN" && c.tableId) pinned.set(c.guestIds[0], c.tableId);
  for (const [gid, tid] of pinned) if (present.has(gid) && capOf.has(tid)) place(gid, tid);
  // Re-seat: survivors stay where they were.
  const previous = new Map<string, string>();
  const fromRemoved = new Set<string>();
  if (keep) {
    for (const [tid, ids] of Object.entries(keep)) {
      for (const id of ids) {
        // Guests from a table that no longer exists are placed again like new guests, and count as moved.
        if (capOf.has(tid)) previous.set(id, tid);
        else fromRemoved.add(id);
      }
    }
  }
  for (const g of guests) {
    const tid = previous.get(g.id);
    if (!keep || tableOf[g.id] || !tid || !capOf.has(tid)) continue;
    if (assignment[tid].length < capOf.get(tid)!) place(g.id, tid);
  }
  let ti = 0;
  const newGuests = guests.filter((g) => !tableOf[g.id]);
  // Households are placed as units, so a first plan never splits a family when a table has room.
  const units = new Map<string, GuestView[]>();
  for (const g of newGuests) {
    const k = g.household?.trim().toLowerCase() || `\0${g.id}`;
    units.set(k, [...(units.get(k) ?? []), g]);
  }
  for (const unit of units.values()) {
    let seated = false;
    for (let tries = 0; tries < tables.length && !seated; tries++) {
      const t = tables[(ti + tries) % tables.length];
      if (assignment[t.id].length + unit.length <= t.capacity) {
        for (const g of unit) place(g.id, t.id);
        ti = (ti + tries + 1) % tables.length;
        seated = true;
      }
    }
    for (const g of seated ? [] : unit) {
      const t = tables.find((x) => assignment[x.id].length < x.capacity);
      if (t) place(g.id, t.id);
    }
  }
  // A few survivors shuffle to make room, like a real re-solve would.
  let moved = 0;
  if (keep) {
    const addedCount = guests.filter((g) => !previous.has(g.id) && !fromRemoved.has(g.id)).length;
    const budget = Math.min(2, addedCount);
    for (const t of tables) {
      if (moved >= budget) break;
      const mover = assignment[t.id].find((id) => previous.get(id) === t.id && !pinned.has(id));
      const dest = tables.find((d) => d.id !== t.id && assignment[d.id].length < d.capacity);
      if (!mover || !dest) continue;
      assignment[t.id] = assignment[t.id].filter((id) => id !== mover);
      place(mover, dest.id);
      moved++;
    }
  }
  const scored = scorePlan(event, assignment, false);
  const { score, violations } = scored;
  const hard = violations.length;
  const extra: Partial<SolveResult["metrics"]> = {};
  if (pinned.size > 0) extra.pinsKept = [...pinned].filter(([g, t]) => tableOf[g] === t).length;
  if (keep) {
    extra.guestsAdded = guests.filter((g) => !previous.has(g.id) && !fromRemoved.has(g.id)).length;
    extra.guestsMoved = guests.filter(
      (g) => fromRemoved.has(g.id) || (previous.has(g.id) && previous.get(g.id) !== tableOf[g.id]),
    ).length;
  }
  return {
    bestSeed: 1,
    score,
    hardViolations: hard,
    violations,
    assignment,
    metrics: { ...scored.metrics, ...extra },
    candidates: [1, 2, 3, 4].map((seed) => ({
      seed,
      score: score - (seed - 1) * 3,
      hardViolations: hard,
      elapsedMs: 400 + seed * 37,
    })),
  };
}

/** 422 INVALID_ASSIGNMENT unless every guest maps to a known table; then the minimal score. */
function evaluateGuestMap(event: EventView, a: Record<string, string>): EvaluateResponse {
  const tableIds = new Set(event.tables.map((t) => t.id));
  const ids = Object.keys(a ?? {});
  const ok =
    ids.length === event.guests.length &&
    event.guests.every((g) => typeof a[g.id] === "string" && tableIds.has(a[g.id]));
  if (!ok) throw new ApiError("INVALID_ASSIGNMENT", "assignment must seat every guest at a known table", 422);
  const table: Record<string, string[]> = {};
  for (const t of event.tables) table[t.id] = [];
  for (const [gid, tid] of Object.entries(a)) table[tid].push(gid);
  const r = scorePlan(event, table, true);
  return { metrics: r.metrics, score: r.score, violations: r.violations };
}

/** Small deterministic stand-in for the Bedrock parser (demo only; the real one is a Lambda). */
function parseRulesLocally(event: EventView, text: string): ParseRulesResponse {
  const proposals: RuleProposal[] = [];
  const unmatched: string[] = [];
  const words = (s: string): string[] => s.toLowerCase().replace(/['’]s\b/g, "").match(/[a-z0-9]+/g) ?? [];
  const resolve = (part: string): GuestView | null => {
    const low = part.toLowerCase();
    const full = event.guests
      .filter((g) => low.includes(g.name.toLowerCase()))
      .sort((a, b) => b.name.length - a.name.length)[0];
    if (full) return full;
    for (const w of words(part)) {
      if (w.length < 3) continue;
      const hits = event.guests.filter((g) => words(g.name).includes(w));
      if (hits.length === 1) return hits[0];
    }
    return null;
  };
  const NEG = /\b(apart from|away from|not together with|not together|not with|separate from|apart)\b/i;
  const POS = /\b(together with|same table as|same table with|same table|together|with)\b/i;
  for (const raw of text.split(/[.;\n]+/)) {
    const sentence = raw.trim();
    if (!sentence) continue;
    const pin = /\b(?:at|to)\s+(?:table\s*)?T?(\d+)\b|\btable\s*T?(\d+)\b/i.exec(sentence);
    if (pin) {
      const n = pin[1] ?? pin[2];
      const table =
        event.tables.find((t) => t.label.toLowerCase() === `t${n}`) ?? event.tables.find((t) => t.label === n);
      const guest = resolve(sentence.slice(0, pin.index));
      if (table && guest) {
        proposals.push({
          kind: "PIN",
          guestIds: [guest.id],
          tableId: table.id,
          summary: `Pin: ${guest.name} to table ${table.label}`,
        });
      } else unmatched.push(sentence);
      continue;
    }
    const neg = NEG.exec(sentence);
    const m = neg ?? POS.exec(sentence);
    if (!m) {
      unmatched.push(sentence);
      continue;
    }
    const a = resolve(sentence.slice(0, m.index));
    const b = resolve(sentence.slice(m.index + m[0].length));
    if (!a || !b || a.id === b.id) {
      unmatched.push(sentence);
      continue;
    }
    proposals.push({
      kind: neg ? "APART" : "TOGETHER",
      guestIds: [a.id, b.id],
      tableId: null,
      summary: `${neg ? "Keep apart" : "Keep together"}: ${a.name} and ${b.name}`,
    });
  }
  return { proposals, unmatched };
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

  /** With a view token: it must match the current one, else 401. Without one the fake accepts the call (it keeps no edit tokens). */
  function checkViewAuth(fe: FakeEvent, auth?: ReadAuth) {
    if (auth?.viewToken !== undefined && auth.viewToken !== fe.viewToken) {
      throw new ApiError("UNAUTHORIZED", "Invalid view token", 401);
    }
  }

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
        const endDate = req.endDate === undefined || req.endDate === "" ? null : checkEndDate(req.endDate);
        const eventId = randomId(19);
        const createdAt = nowIso();
        const event: EventView = {
          eventId,
          name,
          createdAt,
          endDate,
          expiresAt: expiryFor(createdAt, endDate),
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

    getEvent(eventId: string, auth?: ReadAuth): Promise<EventView> {
      return run("GET", `/events/${enc(eventId)}`, 200, () => {
        const fe = load(eventId);
        checkViewAuth(fe, auth);
        return { ...fe.event, features: { aiRules: fakeAiRules(), workflowType: "STANDARD" as const } };
      });
    },

    shareEvent(eventId: string, token: string): Promise<ShareResponse> {
      void token;
      return run("POST", `/events/${enc(eventId)}/share`, 201, () => {
        const fe = load(eventId);
        fe.viewToken = randomId(43);
        return { viewToken: fe.viewToken };
      });
    },

    getLatestSolve(eventId: string, auth: ReadAuth): Promise<SolveView> {
      return run("GET", `/events/${enc(eventId)}/solves/latest`, 200, () => {
        const fe = load(eventId);
        checkViewAuth(fe, auth);
        if (!fe.event.latestSolve) throw new ApiError("NOT_FOUND", "No solve yet", 404);
        return fe.event.latestSolve;
      });
    },

    evaluatePlan(eventId: string, token: string, assignment: Record<string, string>): Promise<EvaluateResponse> {
      void token;
      return run("POST", `/events/${enc(eventId)}/evaluate`, 200, () => {
        const { event } = load(eventId);
        return evaluateGuestMap(event, assignment);
      });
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

    parseRules(eventId: string, token: string, text: string): Promise<ParseRulesResponse> {
      void token;
      return run("POST", `/events/${enc(eventId)}/constraints/parse`, 200, () => {
        const { event } = load(eventId);
        if (typeof text !== "string" || text.trim().length < 1 || text.length > 500) {
          throw new ApiError("INVALID_TEXT", "text must be 1-500 characters", 422);
        }
        return parseRulesLocally(event, text);
      });
    },

    pinGuest(eventId: string, token: string, guestId: string, tableId: string): Promise<ConstraintView> {
      void token;
      return run("POST", `/events/${enc(eventId)}/constraints`, 201, () => {
        const { event } = load(eventId);
        if (event.guests.length === 0) throw new ApiError("GUESTS_NOT_IMPORTED", "Import guests first", 409);
        const req: PinConstraintRequest = { kind: "PIN", guestIds: [guestId], tableId };
        const guest = event.guests.find((g) => g.id === guestId);
        if (!guest) throw new ApiError("UNKNOWN_GUEST", `Unknown guest ${guestId}`, 422);
        const table = event.tables.find((t) => t.id === req.tableId);
        if (!table) throw new ApiError("INVALID_CONSTRAINT", "That table does not exist", 422);
        if (guest.tags.includes("wheelchair") && !table.accessible) {
          throw new ApiError("INVALID_CONSTRAINT", `${guest.name} uses a wheelchair, and table ${table.label} is not wheelchair accessible`, 422);
        }
        if (guest.tags.includes("elder") && table.warmth === "draughty") {
          throw new ApiError("INVALID_CONSTRAINT", `${guest.name} is an elder, and table ${table.label} is draughty`, 422);
        }
        const pins = event.constraints.filter((c) => c.kind === "PIN");
        const pinOf = (id: string) => pins.find((c) => c.guestIds[0] === id)?.tableId ?? null;
        if (pinOf(guestId)) throw new ApiError("DUPLICATE_CONSTRAINT", `${guest.name} is already pinned`, 409);
        const house = guest.household
          ? event.guests.filter((g) => g.household === guest.household).map((g) => g.id)
          : [guestId];
        const other = house.find((id) => id !== guestId && pinOf(id) && pinOf(id) !== tableId);
        if (other) {
          throw new ApiError("CONFLICTING_CONSTRAINTS", `${guest.name}'s household is pinned to a different table`, 422);
        }
        const there = new Set(pins.filter((c) => c.tableId === tableId).flatMap((c) => c.guestIds));
        for (const id of house) there.add(id);
        if (there.size > table.capacity) {
          throw new ApiError("INVALID_CONSTRAINT", `${guest.name}'s household does not fit at table ${table.label}`, 422);
        }
        const clash = event.constraints.find(
          (c) => c.kind === "APART" && c.guestIds.includes(guestId) && c.guestIds.some((id) => id !== guestId && pinOf(id) === tableId),
        );
        if (clash) throw new ApiError("CONFLICTING_CONSTRAINTS", "That pin contradicts a keep-apart rule", 422);
        const constraint: ConstraintView = {
          id: "c_" + hex(12),
          kind: "PIN",
          guestIds: [guestId],
          tableId,
          createdAt: nowIso(),
        };
        event.constraints.push(constraint);
        return constraint;
      });
    },

    rsvp(eventId: string, token: string, req: RsvpRequest): Promise<RsvpResponse> {
      void token;
      return run("POST", `/events/${enc(eventId)}/guests/rsvp`, 200, () => {
        const { event } = load(eventId);
        if (event.guests.length === 0) throw new ApiError("GUESTS_NOT_IMPORTED", "Import guests first", 409);
        const add: GuestRow[] = req.add ?? [];
        const remove = req.remove ?? [];
        const known = new Set(event.guests.map((g) => g.id));
        const unknown = remove.find((id) => !known.has(id));
        if (unknown) throw new ApiError("UNKNOWN_GUEST", `Unknown guest ${unknown}`, 422);
        const seats = event.tables.reduce((n, t) => n + t.capacity, 0);
        const count = event.guests.length - new Set(remove).size + add.length;
        if (count > seats) throw new ApiError("NOT_ENOUGH_SEATS", `${count} guests for ${seats} seats`, 422);
        let next = Math.max(0, ...event.guests.map((g) => Number(/\d+/.exec(g.id)?.[0] ?? 0)));
        const added: GuestView[] = add.map((row) => {
          const name = (row.name ?? "").trim();
          if (name.length < 1 || name.length > 60) {
            throw new ApiError("INVALID_EVENT", "name must be 1-60 characters", 422);
          }
          const tags = new Set<Tag>(row.tags ?? []);
          if (row.elder) tags.add("elder");
          if (row.wheelchair) tags.add("wheelchair");
          next += 1;
          return {
            id: "g" + String(next).padStart(3, "0"),
            name,
            household: row.household?.trim() || null,
            group: row.group?.trim() || null,
            tags: [...tags].sort(),
          };
        });
        const gone = new Set(remove);
        const removedConstraints = event.constraints.filter((c) => c.guestIds.some((id) => gone.has(id))).map((c) => c.id);
        event.constraints = event.constraints.filter((c) => !removedConstraints.includes(c.id));
        event.guests = [...event.guests.filter((g) => !gone.has(g.id)), ...added];
        event.guestSummary = summarize(event.guests);
        return {
          guestCount: event.guests.length,
          summary: event.guestSummary,
          added,
          removed: [...gone],
          removedConstraints,
        };
      });
    },

    updateTables(eventId: string, token: string, tables: HallTableInput[]): Promise<EventView> {
      void token;
      return run("PUT", `/events/${enc(eventId)}/tables`, 200, () => {
        const fe = load(eventId);
        const { event } = fe;
        if (!Array.isArray(tables) || tables.length < 1) {
          throw new ApiError("INVALID_EVENT", "tables must be a list of at least 1 table", 422);
        }
        const labels = new Set<string>();
        tables.forEach((t, i) => {
          const label = (t.label ?? "").trim();
          if (label.length < 1 || label.length > 20) {
            throw new ApiError("INVALID_EVENT", `tables[${i}].label must be 1-20 characters`, 422);
          }
          if (labels.has(label.toLowerCase())) {
            throw new ApiError("INVALID_EVENT", `Table label "${label}" is used twice`, 422);
          }
          labels.add(label.toLowerCase());
          if (!Number.isInteger(t.capacity) || t.capacity < 2 || t.capacity > 20) {
            throw new ApiError("INVALID_EVENT", `tables[${i}].capacity must be 2-20`, 422);
          }
          if (!["warm", "neutral", "draughty"].includes(t.warmth)) {
            throw new ApiError("INVALID_EVENT", `tables[${i}].warmth must be warm, neutral or draughty`, 422);
          }
          if (t.id !== undefined && !event.tables.some((x) => x.id === t.id)) {
            throw new ApiError("INVALID_EVENT", `tables[${i}].id ${t.id} is not a table of this event`, 422);
          }
        });
        const ids = tables.filter((t) => t.id !== undefined).map((t) => t.id);
        if (new Set(ids).size !== ids.length) throw new ApiError("INVALID_EVENT", "A table id is used twice", 422);
        const seats = tables.reduce((n, t) => n + t.capacity, 0);
        if (seats > 400) throw new ApiError("INVALID_EVENT", `total seats must be at most 400 (got ${seats})`, 422);
        if (seats < event.guests.length) {
          throw new ApiError("NOT_ENOUGH_SEATS", `${event.guests.length} guests for ${seats} seats`, 422);
        }
        const chairs = event.guests.filter((g) => g.tags.includes("wheelchair")).length;
        const accessibleSeats = tables.filter((t) => t.accessible).reduce((n, t) => n + t.capacity, 0);
        if (accessibleSeats < chairs) {
          throw new ApiError("NOT_ENOUGH_SEATS", `${chairs} wheelchair users for ${accessibleSeats} accessible seats`, 422);
        }
        const nameOf = (id: string) => event.guests.find((g) => g.id === id)?.name ?? id;
        const kept = new Map(tables.filter((t) => t.id !== undefined).map((t) => [t.id as string, t]));
        const pins = event.constraints.filter((c) => c.kind === "PIN");
        for (const old of event.tables) {
          if (kept.has(old.id)) continue;
          const pinned = pins.filter((c) => c.tableId === old.id).flatMap((c) => c.guestIds);
          if (pinned.length > 0) {
            throw new ApiError(
              "CONFLICTING_CONSTRAINTS",
              `Table ${old.label} cannot be removed: ${pinned.map(nameOf).join(", ")} ${pinned.length === 1 ? "is" : "are"} pinned to it`,
              422,
            );
          }
        }
        for (const c of pins) {
          const t = c.tableId ? kept.get(c.tableId) : undefined;
          if (!t) continue;
          const g = event.guests.find((x) => x.id === c.guestIds[0]);
          if (!g) continue;
          const house = g.household ? event.guests.filter((x) => x.household === g.household) : [g];
          const there = new Set<string>();
          for (const p of pins.filter((q) => q.tableId === c.tableId)) {
            const pg = event.guests.find((x) => x.id === p.guestIds[0]);
            const pgHouse = pg?.household ? event.guests.filter((x) => x.household === pg.household) : pg ? [pg] : [];
            for (const m of pgHouse) there.add(m.id);
          }
          if (there.size > t.capacity) {
            throw new ApiError("CONFLICTING_CONSTRAINTS", `${g.name}'s household no longer fits at table ${t.label}`, 422);
          }
          if (house.some((m) => m.tags.includes("wheelchair")) && !t.accessible) {
            throw new ApiError("CONFLICTING_CONSTRAINTS", `${g.name}'s household needs an accessible table, and ${t.label} is not`, 422);
          }
          if (house.some((m) => m.tags.includes("elder")) && t.warmth === "draughty") {
            throw new ApiError("CONFLICTING_CONSTRAINTS", `An elder in ${g.name}'s household is pinned to ${t.label}, which would be draughty`, 422);
          }
        }
        let next = Math.max(fe.maxTableNo ?? 0, ...event.tables.map((t) => Number(/\d+/.exec(t.id)?.[0] ?? 0)));
        event.tables = tables.map((t) => {
          const id = t.id ?? "t" + String(++next).padStart(2, "0");
          return { id, label: t.label.trim(), capacity: t.capacity, warmth: t.warmth, accessible: t.accessible };
        });
        fe.maxTableNo = next;
        return event;
      });
    },

    setTableWarmth(eventId: string, tableId: string, warmth: Warmth): Promise<EventView> {
      return run("POST", `/events/${enc(eventId)}/tables/${enc(tableId)}/warmth`, 200, () => {
        const { event } = load(eventId);
        const table = event.tables.find((t) => t.id === tableId);
        if (!table) throw new ApiError("NOT_FOUND", "Table not found", 404);
        if (warmth === "draughty" && event.constraints.some((c) => c.kind === "PIN" && c.tableId === tableId && c.guestIds.some((id) => event.guests.find((g) => g.id === id)?.tags.includes("elder")))) {
          throw new ApiError("CONFLICTING_CONSTRAINTS", "An elder is pinned to this table, so it cannot be draughty", 422);
        }
        table.warmth = warmth;
        return event;
      });
    },

    setEndDate(eventId: string, token: string, endDate: string): Promise<EventView> {
      void token;
      return run("PATCH", `/events/${enc(eventId)}`, 200, () => {
        const { event } = load(eventId);
        event.endDate = checkEndDate(endDate);
        event.expiresAt = expiryFor(event.createdAt, event.endDate);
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

    reseatPreview(eventId: string, _token: string, cap: ChaosCap): Promise<ReseatPreviewResponse> {
      return run("POST", `/events/${enc(eventId)}/reseat-preview`, 200, () => {
        const fe = load(eventId);
        const base = fe.event.latestSolve;
        if (!base || base.status !== "DONE" || !base.result) {
          throw new ApiError("NO_PLAN", "Make a seating plan before re-seating.", 409);
        }
        const result = solveSimply(fe.event, base.result.assignment);
        const moved = result.metrics.guestsMoved ?? 0;
        const added = result.metrics.guestsAdded ?? 0;
        const head = { cap, seconds: 0.4, basedOn: base.runId, solve: null };
        if (result.hardViolations > 0) {
          return {
            ...head,
            status: "INFEASIBLE" as const,
            suggestedCap: null,
            message:
              "No seating can satisfy every rule with this hall, even if everyone may move. Check table sizes, accessible tables and rules.",
          };
        }
        if (cap !== null && moved > cap) {
          const next = ([0, 10, 20, 50] as const).find((k) => k >= moved) ?? null;
          return {
            ...head,
            status: "INFEASIBLE" as const,
            suggestedCap: next,
            message: `No plan fits with at most ${cap} people moving. Try ${next ?? "Unlimited"}.`,
          };
        }
        const started = nowIso();
        const runId = "r" + started.replace(/[-:]/g, "") + "-" + hex(6);
        const solve: SolveView = {
          runId,
          status: "PREVIEW",
          startedAt: started,
          finishedAt: started,
          executionArn: null,
          consoleUrl: null,
          error: null,
          result: { ...result, bestSeed: null, source: "reseat", solver: "cpsat", candidates: [] },
        };
        (fe.previews ??= new Map()).set(runId, { solve, basedOn: base.runId });
        return {
          ...head,
          status: "OPTIMAL" as const,
          suggestedCap: undefined,
          message: `Best possible plan: ${moved} existing guests change tables.`,
          moved,
          added,
          bestFoundWithinTimeLimit: false,
          solve,
        };
      });
    },

    acceptReseat(eventId: string, _token: string, runId: string): Promise<SolveView> {
      return run("POST", `/events/${enc(eventId)}/reseat-preview/${enc(runId)}/accept`, 200, () => {
        const fe = load(eventId);
        const p = fe.previews?.get(runId);
        if (!p) throw new ApiError("NOT_FOUND", "Preview not found", 404);
        if (fe.event.latestSolve?.runId !== p.basedOn) {
          throw new ApiError(
            "STALE_PREVIEW",
            "The guests, hall or rules changed after this preview. Preview the re-seat again.",
            409,
          );
        }
        const started = nowIso();
        const newId = "r" + started.replace(/[-:]/g, "") + "-" + hex(6);
        const solve: SolveView = { ...p.solve, runId: newId, status: "DONE", startedAt: started, finishedAt: started };
        fe.runs.set(newId, { solve, polls: 2 });
        fe.event.latestSolve = solve;
        fe.previews?.delete(runId);
        return solve;
      });
    },

    startSolve(eventId: string, opts?: StartSolveOptions): Promise<SolveView> {
      return run("POST", `/events/${enc(eventId)}/solves`, 202, () => {
        const fe = load(eventId);
        if (fe.event.guests.length === 0) {
          throw new ApiError("GUESTS_NOT_IMPORTED", "Import guests first", 409);
        }
        if (opts?.manualAssignment) {
          const ev = evaluateGuestMap(fe.event, opts.manualAssignment);
          const started = nowIso();
          const runId = "r" + started.replace(/[-:]/g, "") + "-" + hex(6);
          const table: Record<string, string[]> = {};
          for (const t of fe.event.tables) table[t.id] = [];
          for (const [gid, tid] of Object.entries(opts.manualAssignment)) table[tid].push(gid);
          const solve: SolveView = {
            runId,
            status: "DONE",
            startedAt: started,
            finishedAt: started,
            executionArn: null,
            consoleUrl: null,
            error: null,
            result: {
              bestSeed: null,
              source: "manual",
              score: ev.score,
              hardViolations: ev.violations.length,
              violations: ev.violations,
              assignment: table,
              metrics: ev.metrics,
              candidates: [],
            },
          };
          fe.runs.set(runId, { solve, polls: 2 });
          fe.event.latestSolve = solve;
          return solve;
        }
        let keep: Record<string, string[]> | undefined;
        if (opts?.keepSeatsFrom) {
          const prev = fe.runs.get(opts.keepSeatsFrom);
          if (!prev) throw new ApiError("NOT_FOUND", "Solve run not found", 404);
          if (!prev.solve.result) throw new ApiError("INVALID_RUN", "That run has no plan to keep", 409);
          keep = prev.solve.result.assignment;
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
        fe.runs.set(runId, { solve, polls: 0, keep });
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
          r.solve = { ...r.solve, status: "DONE", finishedAt: nowIso(), result: solveSimply(fe.event, r.keep) };
          if (fe.event.latestSolve?.runId === runId) fe.event.latestSolve = r.solve;
        }
        return r.solve;
      });
    },
  };
}
