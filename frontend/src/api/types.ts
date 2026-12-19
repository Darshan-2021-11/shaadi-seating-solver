export type Warmth = "warm" | "neutral" | "draughty";
export type Tag = "elder" | "wheelchair";
export interface TableView { id: string; label: string; capacity: number; warmth: Warmth; accessible: boolean; }
export interface GuestView { id: string; name: string; household: string | null; group: string | null; tags: Tag[]; }
export type ConstraintKind = "APART" | "TOGETHER";
export interface ConstraintView { id: string; kind: ConstraintKind; guestIds: [string, string]; createdAt: string; }
export interface GuestSummary { guests: number; households: number; groups: number; elders: number; wheelchair: number; }
export interface Violation { code: string; tableId: string | null; guestIds: string[]; message: string; }
export interface SolveMetrics { guestsSeated: number; tablesUsed: number; eldersAtWarm: number; eldersTotal: number; withGroupmatePct: number; apartSatisfied: number; apartTotal: number; togetherSatisfied: number; togetherTotal: number; }
export interface CandidateSummary { seed: number; score: number; hardViolations: number; elapsedMs: number; }
export interface SolveResult { bestSeed: number; score: number; hardViolations: number; violations: Violation[]; assignment: Record<string, string[]>; metrics: SolveMetrics; candidates: CandidateSummary[]; }
export type SolveStatus = "RUNNING" | "DONE" | "FAILED";
export interface SolveView { runId: string; status: SolveStatus; startedAt: string; finishedAt: string | null; executionArn: string | null; consoleUrl: string | null; result: SolveResult | null; error: { code: string; message: string } | null; }
export interface EventView { eventId: string; name: string; createdAt: string; tables: TableView[]; guests: GuestView[]; guestSummary: GuestSummary | null; constraints: ConstraintView[]; latestSolve: SolveView | null; }
export interface NewTable { label: string; capacity: number; warmth: Warmth; accessible: boolean; }
export interface CreateEventRequest { name: string; tables: NewTable[]; }
export interface CreateEventResponse { eventId: string; editToken: string; event: EventView; }
export interface ImportGuestsResponse { guestCount: number; summary: GuestSummary; guests: GuestView[]; }
export interface AddConstraintRequest { kind: ConstraintKind; guestIds: [string, string]; }
export interface ActivityEntry { at: string; method: string; path: string; status: number; ms: number; requestId: string | null; }
export interface ApiClient {
  createEvent(req: CreateEventRequest): Promise<CreateEventResponse>;
  getEvent(eventId: string): Promise<EventView>;
  importGuests(eventId: string, csv: string): Promise<ImportGuestsResponse>;
  addConstraint(eventId: string, req: AddConstraintRequest): Promise<ConstraintView>;
  startSolve(eventId: string): Promise<SolveView>;
  getSolve(eventId: string, runId: string): Promise<SolveView>;
  /** T09 stretch: POST /events/{eventId}/tables/{tableId}/warmth. Optional, so older clients and mocks stay valid. */
  setTableWarmth?(eventId: string, tableId: string, warmth: "warm" | "neutral"): Promise<EventView>;
}
