import { describe, expect, it } from "vitest";
import { ApiError } from "./client";
import { createFakeClient } from "./fake";
import type { SolveView } from "./types";

const CSV = [
  "name,household,group,tags",
  "Kamla Devi (Dadi),Sharma - Dadi,Bride family,elder;wheelchair",
  "Asha Sharma,Sharma - Dadi,Bride family,",
  "Ramesh Mama,Ramesh family,Bride family,",
  "Suresh Mama,Suresh family,Bride family,",
  "Neel Verma,,Groom family,",
  "Tara Verma,,Groom family,",
  "Isha Rao,,Friends,",
  "Dev Rao,,Friends,",
].join("\n");

async function setup() {
  const api = createFakeClient(() => {});
  const { eventId, editToken } = await api.createEvent({
    name: "Test",
    tables: [
      { label: "T1", capacity: 4, warmth: "warm", accessible: true },
      { label: "T2", capacity: 4, warmth: "neutral", accessible: false },
      { label: "T3", capacity: 4, warmth: "draughty", accessible: false },
    ],
  });
  await api.importGuests(eventId, CSV);
  return { api, eventId, editToken };
}

async function solve(api: ReturnType<typeof createFakeClient>, eventId: string, keep?: string): Promise<SolveView> {
  let s = await api.startSolve(eventId, keep ? { keepSeatsFrom: keep } : undefined);
  for (let i = 0; i < 3 && s.status === "RUNNING"; i++) s = await api.getSolve(eventId, s.runId);
  return s;
}

describe("fake API: pins and RSVP", () => {
  it("pins a guest, rejects a wheelchair user at a non-accessible table", async () => {
    const { api, eventId, editToken } = await setup();
    const ev = await api.getEvent(eventId);
    const dadi = ev.guests[0].id;
    const t = (label: string) => ev.tables.find((x) => x.label === label)!.id;
    await expect(api.pinGuest!(eventId, editToken, dadi, t("T2"))).rejects.toMatchObject({ status: 422 });
    const c = await api.pinGuest!(eventId, editToken, dadi, t("T1"));
    expect(c).toMatchObject({ kind: "PIN", guestIds: [dadi], tableId: t("T1") });
    const s = await solve(api, eventId);
    expect(s.result!.assignment[t("T1")]).toContain(dadi);
    expect(s.result!.metrics.pinsKept).toBe(1);
  });

  it("rsvp adds and removes guests, drops rules, then re-seat keeps most seats", async () => {
    const { api, eventId, editToken } = await setup();
    const ev = await api.getEvent(eventId);
    const [dadi, asha, ramesh, suresh] = ev.guests.map((g) => g.id);
    await api.addConstraint(eventId, { kind: "APART", guestIds: [ramesh, suresh] });
    await api.pinGuest!(eventId, editToken, dadi, ev.tables[0].id);
    const first = await solve(api, eventId);
    const res = await api.rsvp!(eventId, editToken, {
      add: [{ name: "Meera Joshi", household: "Joshi family", group: "Bride family", tags: [], elder: false, wheelchair: false }],
      remove: [suresh],
    });
    expect(res.added).toHaveLength(1);
    expect(res.removed).toEqual([suresh]);
    expect(res.removedConstraints).toHaveLength(1);
    expect(res.guestCount).toBe(8);
    const second = await solve(api, eventId, first.runId);
    const m = second.result!.metrics;
    expect(m.guestsAdded).toBe(1);
    expect(m.guestsMoved).toBeLessThanOrEqual(2);
    expect(second.result!.assignment[ev.tables[0].id]).toContain(dadi);
    expect(asha).toBeTruthy();
  });

  it("rejects too many guests and unknown run", async () => {
    const { api, eventId, editToken } = await setup();
    const add = Array.from({ length: 6 }, (_, i) => ({ name: `Guest ${i}` }));
    await expect(api.rsvp!(eventId, editToken, { add, remove: [] })).rejects.toBeInstanceOf(ApiError);
    await expect(api.startSolve(eventId, { keepSeatsFrom: "nope" })).rejects.toMatchObject({ status: 404 });
  });
});
