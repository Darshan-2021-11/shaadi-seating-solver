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
export type SolverName = "annealing" | "cpsat" | "cpsat-fallback";
export interface SolveResult { /** Null for a manual edit or a CP-SAT plan. */ bestSeed: number | null; /** "manual" for a plan saved from the drag editor, "reseat" for an accepted re-seat preview. */ source?: "manual" | "solver" | "reseat"; /** Which solver produced the plan (older plans have none). */ solver?: SolverName; /** CP-SAT proved no seating can satisfy every rule; the plan breaks as few as possible. */ hardRulesImpossible?: boolean; /** The CP-SAT fallback ran out of time or failed; the annealing plan is kept. */ fallbackTimedOut?: boolean; /** Plain-language note about the plan, e.g. why it breaks a rule. */ message?: string; score: number; hardViolations: number; violations: Violation[]; assignment: Record<string, string[]>; metrics: SolveMetrics; candidates: CandidateSummary[]; }
export type SolveStatus = "RUNNING" | "DONE" | "FAILED" | "PREVIEW";
export interface SolveView { runId: string; status: SolveStatus; startedAt: string; finishedAt: string | null; executionArn: string | null; consoleUrl: string | null; result: SolveResult | null; error: { code: string; message: string } | null; }
export interface EventFeatures { aiRules?: boolean; workflowType?: "STANDARD" | "EXPRESS"; }
export interface EventView { eventId: string; name: string; createdAt: string; tables: TableView[]; guests: GuestView[]; guestSummary: GuestSummary | null; constraints: ConstraintView[]; latestSolve: SolveView | null; /** Feature switches: aiRules gates the plain-English rules box. */ features?: EventFeatures; /** Optional "YYYY-MM-DD" the event ends on. */ endDate?: string | null; /** Epoch seconds when all event data is deleted. */ expiresAt?: number; }
export interface NewTable { label: string; capacity: number; warmth: Warmth; accessible: boolean; }
/** One row of PUT tables. A row with an existing id keeps it; a row without id is a new table. */
export interface HallTableInput { id?: string; label: string; capacity: number; warmth: Warmth; accessible: boolean; }
export interface CreateEventRequest { name: string; tables: NewTable[]; /** Optional, today or later (UTC), at most 365 days ahead. */ endDate?: string; }
export interface CreateEventResponse { eventId: string; editToken: string; event: EventView; }
export interface ImportGuestsResponse { guestCount: number; summary: GuestSummary; guests: GuestView[]; }
export interface AddConstraintRequest { kind: ConstraintKind; guestIds: [string, string]; }
/** POST constraints with kind PIN. */
export interface PinConstraintRequest { kind: "PIN"; guestIds: [string]; tableId: string; }
/** One guest row as JSON (CSV columns). `tags` is the CSV column; elder/wheelchair are sent too. */
export interface GuestRow { name: string; household?: string; group?: string; tags?: Tag[]; elder?: boolean; wheelchair?: boolean; }
export interface RsvpRequest { add: GuestRow[]; remove: string[]; }
export interface RsvpResponse { guestCount: number; summary: GuestSummary; added: GuestView[]; removed: string[]; removedConstraints: string[]; }
export interface StartSolveOptions { keepSeatsFrom?: string; /** Save this guestId -> tableId map as a manual plan (returns a DONE solve). */ manualAssignment?: Record<string, string>; }
/** Chaos Cap: the most existing guests allowed to change tables. null = Unlimited. */
export type ChaosCap = 0 | 10 | 20 | 50 | null;
export type ReseatStatus = "OPTIMAL" | "FEASIBLE" | "INFEASIBLE" | "UNKNOWN";
/** POST /events/{eventId}/reseat-preview. `solve` (status PREVIEW) is set only when a plan was found; nothing is saved as the plan until it is accepted. */
export interface ReseatPreviewResponse { status: ReseatStatus; cap: ChaosCap; message: string; seconds: number; basedOn: string; /** Smallest cap that fits, when this one proved too tight (null: Unlimited, or nothing fits). */ suggestedCap: ChaosCap | undefined; moved?: number; added?: number; /** FEASIBLE: the best plan found within the time limit, not proven best. */ bestFoundWithinTimeLimit?: boolean; solve: SolveView | null; }
/** Read auth. A view token is sent as x-view-token and never stored. */
export interface ReadAuth { editToken?: string; viewToken?: string; }
export interface ShareResponse { viewToken: string; }
/** POST /events/{eventId}/evaluate. */
export interface EvaluateResponse { metrics: SolveMetrics; score: number; violations: Violation[]; }
/** POST /events/{eventId}/constraints/parse. Nothing is saved. */
export interface RuleProposal { kind: ConstraintKind; guestIds: string[]; tableId: string | null; summary: string; }
export interface ParseRulesResponse { proposals: RuleProposal[]; unmatched: string[]; }
export interface ActivityEntry { at: string; method: string; path: string; status: number; ms: number; requestId: string | null; }
export interface ApiClient {
  createEvent(req: CreateEventRequest): Promise<CreateEventResponse>;
  getEvent(eventId: string, auth?: ReadAuth): Promise<EventView>;
  importGuests(eventId: string, csv: string): Promise<ImportGuestsResponse>;
  addConstraint(eventId: string, req: AddConstraintRequest): Promise<ConstraintView>;
  startSolve(eventId: string, opts?: StartSolveOptions): Promise<SolveView>;
  getSolve(eventId: string, runId: string, auth?: ReadAuth): Promise<SolveView>;
  /** POST /events/{eventId}/share. Replaces any earlier view token. */
  shareEvent?(eventId: string, token: string): Promise<ShareResponse>;
  /** GET /events/{eventId}/solves/latest, with an edit or view token. */
  getLatestSolve?(eventId: string, auth: ReadAuth): Promise<SolveView>;
  /** POST /events/{eventId}/reseat-preview: CP-SAT re-seat with a Chaos Cap. Returns a preview; the plan is unchanged. */
  reseatPreview?(eventId: string, token: string, cap: ChaosCap): Promise<ReseatPreviewResponse>;
  /** POST /events/{eventId}/reseat-preview/{runId}/accept: makes the preview the current plan. */
  acceptReseat?(eventId: string, token: string, runId: string): Promise<SolveView>;
  /** POST /events/{eventId}/evaluate with a full guestId -> tableId map. */
  evaluatePlan?(eventId: string, token: string, assignment: Record<string, string>): Promise<EvaluateResponse>;
  /** POST /events/{eventId}/tables/{tableId}/warmth. Optional, so older clients and mocks stay valid. */
  /** Pin rule. */
  pinGuest?(eventId: string, token: string, guestId: string, tableId: string): Promise<ConstraintView>;
  /** POST /events/{eventId}/guests/rsvp. */
  rsvp?(eventId: string, token: string, req: RsvpRequest): Promise<RsvpResponse>;
  /** Plain-English rules. */
  parseRules?(eventId: string, token: string, text: string): Promise<ParseRulesResponse>;
  /** PATCH /events/{eventId} with {endDate}. Optional, so older clients and mocks stay valid. */
  setEndDate?(eventId: string, token: string, endDate: string): Promise<EventView>;
  setTableWarmth?(eventId: string, tableId: string, warmth: Warmth): Promise<EventView>;
  /** PUT /events/{eventId}/tables replaces the hall. */
  updateTables?(eventId: string, token: string, tables: HallTableInput[]): Promise<EventView>;
}
