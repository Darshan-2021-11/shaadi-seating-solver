import type { EventView, SolveView } from "../api/types";

export const t22Event: EventView = {
  eventId: "evT22",
  name: "T22 wedding",
  createdAt: "2026-12-19T00:00:00Z",
  tables: [
    { id: "t01", label: "T1", capacity: 4, warmth: "warm", accessible: true },
    { id: "t02", label: "T2", capacity: 4, warmth: "neutral", accessible: false },
  ],
  guests: [
    { id: "g001", name: "Kamla Devi (Dadi)", household: "Sharma - Dadi", group: "Bride family", tags: ["elder", "wheelchair"] },
    { id: "g002", name: "Ramesh Mama", household: "Sharma - Dadi", group: "Bride family", tags: [] },
    { id: "g003", name: "Neel Verma", household: null, group: "Groom family", tags: [] },
  ],
  guestSummary: { guests: 3, households: 1, groups: 2, elders: 1, wheelchair: 1 },
  constraints: [],
  latestSolve: null,
};

export function t22Solve(runId: string, assignment: Record<string, string[]>): SolveView {
  return {
    runId,
    status: "DONE",
    startedAt: "2026-12-19T10:00:00Z",
    finishedAt: "2026-12-19T10:00:05Z",
    executionArn: null,
    consoleUrl: null,
    error: null,
    result: {
      bestSeed: 1,
      score: 5,
      hardViolations: 0,
      violations: [],
      assignment,
      metrics: {
        guestsSeated: 3,
        tablesUsed: 2,
        eldersAtWarm: 1,
        eldersTotal: 1,
        withGroupmatePct: 66,
        apartSatisfied: 0,
        apartTotal: 0,
        togetherSatisfied: 0,
        togetherTotal: 0,
      },
      candidates: [{ seed: 1, score: 5, hardViolations: 0, elapsedMs: 100 }],
    },
  };
}
