import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EventView } from "../api/types";
import { createFakeClient } from "../api/fake";
import RulesInWords from "./RulesInWords";

vi.mock("../api", () => ({
  api: { addConstraint: vi.fn(), parseRules: vi.fn(), pinGuest: vi.fn() },
  ApiError: class extends Error {},
}));

const base: EventView = {
  eventId: "ev1",
  name: "Wedding",
  createdAt: "2026-12-19T00:00:00Z",
  tables: [],
  guests: [],
  guestSummary: null,
  constraints: [],
  latestSolve: null,
};

describe("AI rules gate", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
  });

  it("renders nothing when features.aiRules is false", () => {
    const { container } = render(<RulesInWords event={{ ...base, features: { aiRules: false } }} onChanged={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing when features is missing", () => {
    const { container } = render(<RulesInWords event={base} onChanged={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders the box when features.aiRules is true", () => {
    render(<RulesInWords event={{ ...base, features: { aiRules: true } }} onChanged={() => {}} />);
    expect(screen.getByLabelText("Describe rules in your words")).toBeInTheDocument();
  });

  async function fakeFeatures(): Promise<EventView["features"]> {
    const fake = createFakeClient(() => {});
    const created = await fake.createEvent({
      name: "E",
      tables: [{ label: "T1", capacity: 4, warmth: "neutral", accessible: false }],
    });
    return (await fake.getEvent(created.eventId)).features;
  }

  it("fake API shows the rules box by default and hides it when VITE_FAKE_AI_RULES=0", async () => {
    expect((await fakeFeatures())?.aiRules).toBe(true);
    vi.stubEnv("VITE_FAKE_AI_RULES", "1");
    expect((await fakeFeatures())?.aiRules).toBe(true);
    vi.stubEnv("VITE_FAKE_AI_RULES", "0");
    expect((await fakeFeatures())?.aiRules).toBe(false);
  });
});
