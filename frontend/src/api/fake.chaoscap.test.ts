import { describe, expect, it } from "vitest";
import { createFakeClient } from "./fake";
import type { SolveView } from "./types";

const CSV = ["name,household,group,tags", ...Array.from({ length: 10 }, (_, i) => `Guest ${i + 1},,Friends,`)].join("\n");

async function planned() {
  const api = createFakeClient(() => {});
  const { eventId, editToken } = await api.createEvent({
    name: "Test",
    tables: [
      { label: "T1", capacity: 6, warmth: "neutral", accessible: true },
      { label: "T2", capacity: 6, warmth: "neutral", accessible: true },
    ],
  });
  await api.importGuests(eventId, CSV);
  let s: SolveView = await api.startSolve(eventId);
  for (let i = 0; i < 3 && s.status === "RUNNING"; i++) s = await api.getSolve(eventId, s.runId);
  return { api, eventId, editToken, base: s };
}

describe("fake API: reseat preview", () => {
  it("previews without changing the plan, then accepts", async () => {
    const { api, eventId, editToken, base } = await planned();
    await api.rsvp!(eventId, editToken, { add: [{ name: "Late One" }, { name: "Late Two" }], remove: [] });
    const p = await api.reseatPreview!(eventId, editToken, null);
    expect(p.status).toBe("OPTIMAL");
    expect(p.solve?.status).toBe("PREVIEW");
    expect(p.added).toBe(2);
    expect((await api.getEvent(eventId)).latestSolve?.runId).toBe(base.runId);
    const accepted = await api.acceptReseat!(eventId, editToken, p.solve!.runId);
    expect(accepted.status).toBe("DONE");
    expect((await api.getEvent(eventId)).latestSolve?.runId).toBe(accepted.runId);
    await expect(api.acceptReseat!(eventId, editToken, p.solve!.runId)).rejects.toMatchObject({ status: 404 });
  });

  it("needs a plan first", async () => {
    const api = createFakeClient(() => {});
    const { eventId, editToken } = await api.createEvent({
      name: "T",
      tables: [{ label: "T1", capacity: 6, warmth: "neutral", accessible: true }],
    });
    await api.importGuests(eventId, CSV.split("\n").slice(0, 3).join("\n"));
    await expect(api.reseatPreview!(eventId, editToken, 10)).rejects.toMatchObject({ status: 409 });
  });
});
