export type Warmth = "warm" | "neutral" | "draughty";
export type Tag = "elder" | "wheelchair";
export interface TableView { id: string; label: string; capacity: number; warmth: Warmth; accessible: boolean; }
export interface GuestView { id: string; name: string; household: string | null; group: string | null; tags: Tag[]; }
export type ConstraintKind = "APART" | "TOGETHER" | "PIN";
export interface ConstraintView { id: string; kind: ConstraintKind; guestIds: [string, string] | [string]; tableId?: string | null; createdAt: string; }
export interface GuestSummary { guests: number; households: number; groups: number; elders: number; wheelchair: number; }
export interface Violation { code: string; tableId: string | null; guestIds: string[]; message: string; }
export interface SolveMetrics { guestsSeated: number; tablesUsed: number; eldersAtWarm: number; eldersTotal: number; withGroupmatePct: number; apartSatisfied: number; apartTotal: number; togetherSatisfied: number; togetherTotal: number; pinsKept?: number; guestsMoved?: number; guestsAdded?: number; }
export interface CandidateSummary { seed: number; score: number; hardViolations: number; elapsedMs: number; }
export interface SolveResult { bestSeed: number; score: number; hardViolations: number; violations: Violation[]; assignment: Record<string, string[]>; metrics: SolveMetrics; candidates: CandidateSummary[]; }
export type SolveStatus = "RUNNING" | "DONE" | "FAILED";
export interface SolveView { runId: string; status: SolveStatus; startedAt: string; finishedAt: string | null; executionArn: string | null; consoleUrl: string | null; result: SolveResult | null; error: { code: string; message: string } | null; }
export interface EventView { eventId: string; name: string; createdAt: string; tables: TableView[]; guests: GuestView[]; guestSummary: GuestSummary | null; constraints: ConstraintView[]; latestSolve: SolveView | null; /** F7: optional "YYYY-MM-DD" the event ends on. */ endDate?: string | null; /** F7: epoch seconds when all event data is deleted. */ expiresAt?: number; }
export interface NewTable { label: string; capacity: number; warmth: Warmth; accessible: boolean; }
export interface CreateEventRequest { name: string; tables: NewTable[]; /** F7: optional, today or later (UTC), at most 365 days ahead. */ endDate?: string; }
export interface CreateEventResponse { eventId: string; editToken: string; event: EventView; }
export interface ImportGuestsResponse { guestCount: number; summary: GuestSummary; guests: GuestView[]; }
export interface AddConstraintRequest { kind: ConstraintKind; guestIds: [string, string]; }
/** F2: POST constraints with kind PIN. */
export interface PinConstraintRequest { kind: "PIN"; guestIds: [string]; tableId: string; }
/** F3: one guest row as JSON (CSV columns). `tags` is the CSV column; elder/wheelchair are sent too. */
export interface GuestRow { name: string; household?: string; group?: string; tags?: Tag[]; elder?: boolean; wheelchair?: boolean; }
export interface RsvpRequest { add: GuestRow[]; remove: string[]; }
export interface RsvpResponse { guestCount: number; summary: GuestSummary; added: GuestView[]; removed: string[]; removedConstraints: string[]; }
export interface StartSolveOptions { keepSeatsFrom?: string; }
/** F1 (T17a): POST /events/{eventId}/constraints/parse. Nothing is saved. */
export interface RuleProposal { kind: ConstraintKind; guestIds: string[]; tableId: string | null; summary: string; }
export interface ParseRulesResponse { proposals: RuleProposal[]; unmatched: string[]; }
export interface ActivityEntry { at: string; method: string; path: string; status: number; ms: number; requestId: string | null; }
export interface ApiClient {
  createEvent(req: CreateEventRequest): Promise<CreateEventResponse>;
  getEvent(eventId: string): Promise<EventView>;
  importGuests(eventId: string, csv: string): Promise<ImportGuestsResponse>;
  addConstraint(eventId: string, req: AddConstraintRequest): Promise<ConstraintView>;
  startSolve(eventId: string, opts?: StartSolveOptions): Promise<SolveView>;
  getSolve(eventId: string, runId: string): Promise<SolveView>;
  /** T09 stretch: POST /events/{eventId}/tables/{tableId}/warmth. Optional, so older clients and mocks stay valid. */
  /** F2 (T18a). */
  pinGuest?(eventId: string, token: string, guestId: string, tableId: string): Promise<ConstraintView>;
  /** F3 (T18a): POST /events/{eventId}/guests/rsvp. */
  rsvp?(eventId: string, token: string, req: RsvpRequest): Promise<RsvpResponse>;
  /** F1 (T17a): plain-English rules. */
  parseRules?(eventId: string, token: string, text: string): Promise<ParseRulesResponse>;
  /** F7 (T23): PATCH /events/{eventId} with {endDate}. Optional, so older clients and mocks stay valid. */
  setEndDate?(eventId: string, token: string, endDate: string): Promise<EventView>;
  setTableWarmth?(eventId: string, tableId: string, warmth: "warm" | "neutral"): Promise<EventView>;
}
