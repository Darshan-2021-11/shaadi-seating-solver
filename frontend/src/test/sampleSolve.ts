import type { EventView, SolveView } from "../api/types";

// Small fictional fixture used by helper and component tests.
export const sampleSolve: SolveView = {
  runId: "run-sample",
  status: "DONE",
  startedAt: "2026-12-19T10:00:00Z",
  finishedAt: "2026-12-19T10:00:05Z",
  executionArn: null,
  consoleUrl: null,
  error: null,
  result: {
    bestSeed: 3,
    score: 42,
    hardViolations: 0,
    violations: [],
    assignment: {
      t1: ["g1", "g2", "g3"],
      t2: ["g4", "g5"],
      t3: ["g6", "g7"],
      t4: ["g8"],
    },
    metrics: {
      guestsSeated: 8,
      tablesUsed: 4,
      eldersAtWarm: 1,
      eldersTotal: 2,
      withGroupmatePct: 88,
      apartSatisfied: 1,
      apartTotal: 1,
      togetherSatisfied: 1,
      togetherTotal: 1,
    },
    candidates: [
      { seed: 1, score: 38, hardViolations: 0, elapsedMs: 900 },
      { seed: 2, score: 35, hardViolations: 1, elapsedMs: 880 },
      { seed: 3, score: 42, hardViolations: 0, elapsedMs: 910 },
      { seed: 4, score: 40, hardViolations: 0, elapsedMs: 870 },
    ],
  },
};

export const sampleEvent: EventView = {
  eventId: "evt-sample",
  name: "Sample Wedding",
  createdAt: "2026-12-19T09:00:00Z",
  tables: [
    { id: "t1", label: "T1", capacity: 4, warmth: "warm", accessible: false },
    { id: "t2", label: "T2", capacity: 4, warmth: "draughty", accessible: false },
    { id: "t3", label: "T3", capacity: 4, warmth: "neutral", accessible: true },
    { id: "t4", label: "T4", capacity: 4, warmth: "neutral", accessible: false },
  ],
  guests: [
    { id: "g1", name: "Asha Rao", household: "h1", group: "Bride family", tags: ["elder"] },
    { id: "g2", name: "Bina Rao", household: "h1", group: "Bride family", tags: [] },
    { id: "g3", name: "Chetan Rao", household: "h1", group: "Bride family", tags: [] },
    { id: "g4", name: "Deepa Iyer", household: "h2", group: "Groom family", tags: [] },
    { id: "g5", name: "Eshan Iyer", household: "h2", group: "Groom family", tags: [] },
    { id: "g6", name: "Farida Khan", household: "h3", group: "College friends", tags: ["elder", "wheelchair"] },
    { id: "g7", name: "Gopal Nair", household: "h4", group: "College friends", tags: [] },
    { id: "g8", name: "Hari Menon", household: "h5", group: "Groom family", tags: [] },
  ],
  guestSummary: { guests: 8, households: 5, groups: 3, elders: 2, wheelchair: 1 },
  constraints: [
    { id: "c1", kind: "APART", guestIds: ["g4", "g8"], createdAt: "2026-12-19T09:10:00Z" },
    { id: "c2", kind: "TOGETHER", guestIds: ["g6", "g7"], createdAt: "2026-12-19T09:11:00Z" },
  ],
  latestSolve: sampleSolve,
};
