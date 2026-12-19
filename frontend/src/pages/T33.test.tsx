import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { addStoredEvent, setToken } from "../lib/storage";
import type { EventView } from "../api/types";

const { getEvent, getSolve } = vi.hoisted(() => ({ getEvent: vi.fn(), getSolve: vi.fn() }));
vi.mock("../api", async () => {
  const { ApiError: AE } = await import("../api/client");
  return { api: { getEvent, getSolve, createEvent: vi.fn(), startSolve: vi.fn() }, ApiError: AE, API_MODE: "http" };
});

function ev(id: string, name: string, latestSolve: EventView["latestSolve"] = null): EventView {
  return { eventId: id, name, createdAt: "2026-12-19T10:00:00Z", tables: [], guests: [], guestSummary: null, constraints: [], latestSolve };
}
function seed(id: string, name: string, withToken = true) {
  addStoredEvent({ eventId: id, name, createdAt: "2026-12-19T10:00:00Z" });
  if (withToken) setToken(id, "tok-" + id);
}
const go = async (hash: string) => {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
};

beforeEach(() => {
  window.localStorage.clear();
  window.location.hash = "";
  getEvent.mockReset();
  getSolve.mockReset();
  getEvent.mockImplementation((id: string) => Promise.resolve(ev(id, id === "A" ? "Sharma wedding" : "Mehta wedding")));
});
afterEach(() => cleanup());

describe("T33 switching events", () => {
  it("sidebar select A -> B -> A", async () => {
    seed("A", "Sharma wedding");
    seed("B", "Mehta wedding");
    window.location.hash = "#/e/A";
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Sharma wedding" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Switch event"), { target: { value: "B" } });
    expect(await screen.findByRole("heading", { name: "Mehta wedding" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Switch event"), { target: { value: "A" } });
    expect(await screen.findByRole("heading", { name: "Sharma wedding" })).toBeInTheDocument();
    expect(screen.queryByText("Loading event…")).toBeNull();
  });

  it("events page Open link and browser back", async () => {
    seed("A", "Sharma wedding");
    seed("B", "Mehta wedding");
    window.location.hash = "#/events";
    render(<App />);
    const opens = await screen.findAllByRole("link", { name: "Open" });
    expect(opens).toHaveLength(2);
    await go("#/e/B");
    expect(await screen.findByRole("heading", { name: "Mehta wedding" })).toBeInTheDocument();
    await go("#/events");
    await go("#/e/A");
    expect(await screen.findByRole("heading", { name: "Sharma wedding" })).toBeInTheDocument();
    await go("#/e/B"); // forward
    await go("#/e/A"); // back button
    expect(await screen.findByRole("heading", { name: "Sharma wedding" })).toBeInTheDocument();
    expect(screen.queryByText("Loading event…")).toBeNull();
  });

  it("slow previous event does not block or overwrite the new one", async () => {
    seed("A", "Sharma wedding");
    seed("B", "Mehta wedding");
    let late: (e: EventView) => void = () => undefined;
    getEvent.mockImplementation((id: string) =>
      id === "A" ? new Promise<EventView>((r) => (late = r)) : Promise.resolve(ev(id, "Mehta wedding")),
    );
    window.location.hash = "#/e/A";
    render(<App />);
    await go("#/e/B");
    expect(await screen.findByRole("heading", { name: "Mehta wedding" })).toBeInTheDocument();
    await act(async () => late(ev("A", "Sharma wedding")));
    expect(screen.getByRole("heading", { name: "Mehta wedding" })).toBeInTheDocument();
  });

  it("missing edit key shows the message, not endless loading", async () => {
    seed("A", "Sharma wedding", false);
    window.location.hash = "#/e/A";
    render(<App />);
    expect(await screen.findByText(/does not hold the edit key/)).toBeInTheDocument();
    expect(screen.queryByText("Loading event…")).toBeNull();
    expect(getEvent).not.toHaveBeenCalled();
  });

  it("key stored after first render still loads (token appears later)", async () => {
    seed("A", "Sharma wedding", false);
    window.location.hash = "#/e/A";
    render(<App />);
    expect(await screen.findByText(/does not hold the edit key/)).toBeInTheDocument();
    setToken("A", "tok");
    await go("#/e/B");
    await go("#/e/A");
    expect(await screen.findByRole("heading", { name: "Sharma wedding" })).toBeInTheDocument();
  });

  it("running solve on A: polling stops when switching to B", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      seed("A", "Sharma wedding");
      seed("B", "Mehta wedding");
      const running = { runId: "r1", status: "RUNNING", startedAt: "2026-12-19T10:00:00Z", finishedAt: null, executionArn: null, consoleUrl: null, error: null, result: null } as unknown as EventView["latestSolve"];
      getEvent.mockImplementation((id: string) => Promise.resolve(ev(id, id === "A" ? "Sharma wedding" : "Mehta wedding", id === "A" ? running : null)));
      getSolve.mockResolvedValue(running);
      window.location.hash = "#/e/A/plan";
      render(<App />);
      expect(await screen.findByRole("heading", { name: "Sharma wedding" })).toBeInTheDocument();
      await go("#/e/B");
      expect(await screen.findByRole("heading", { name: "Mehta wedding" })).toBeInTheDocument();
      const n = getSolve.mock.calls.length;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000);
      });
      expect(getSolve.mock.calls.length).toBe(n);
      await go("#/e/A/plan");
      expect(await screen.findByRole("heading", { name: "Sharma wedding" })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("T33 request timeout", () => {
  function hung() {
    return vi.fn((_u: string, init?: RequestInit) =>
      new Promise((_r, rej) => init?.signal?.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError")))),
    );
  }
  const okRes = (status: number, body: unknown) =>
    ({ ok: status < 400, status, headers: new Headers(), json: () => Promise.resolve(body) }) as unknown as Response;

  it("GET: 8 s timeout per attempt, 3 attempts, then TIMEOUT", async () => {
    vi.useFakeTimers();
    const { createHttpClient, GET_TIMEOUT_MS } = await import("../api/client");
    const f = hung();
    vi.stubGlobal("fetch", f);
    try {
      const c = createHttpClient("http://x", () => "t", () => undefined);
      const p = c.getEvent("A").then(() => null, (e: unknown) => e);
      await vi.advanceTimersByTimeAsync(3 * GET_TIMEOUT_MS + 1500 + 50);
      const err = (await p) as { code: string; status: number };
      expect(err.code).toBe("TIMEOUT");
      expect(err.status).toBe(0);
      expect(f).toHaveBeenCalledTimes(3);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it("GET is retried after a stall and succeeds on the 2nd attempt", async () => {
    vi.useFakeTimers();
    const { createHttpClient, GET_TIMEOUT_MS } = await import("../api/client");
    const stalled = hung();
    const f = vi.fn((u: string, init?: RequestInit) =>
      f.mock.calls.length === 1 ? stalled(u, init) : Promise.resolve(okRes(200, { event: ev("A", "Sharma wedding") })),
    );
    vi.stubGlobal("fetch", f);
    try {
      const c = createHttpClient("http://x", () => "t", () => undefined);
      const p = c.getEvent("A");
      await vi.advanceTimersByTimeAsync(GET_TIMEOUT_MS + 600);
      expect((await p).name).toBe("Sharma wedding");
      expect(f).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it("GET is retried after a fetch TypeError", async () => {
    vi.useFakeTimers();
    const { createHttpClient } = await import("../api/client");
    const f = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(okRes(200, { event: ev("A", "Sharma wedding") }));
    vi.stubGlobal("fetch", f);
    try {
      const c = createHttpClient("http://x", () => "t", () => undefined);
      const p = c.getEvent("A");
      await vi.advanceTimersByTimeAsync(600);
      expect((await p).name).toBe("Sharma wedding");
      expect(f).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it("POST is not retried and keeps the 15 s timeout", async () => {
    vi.useFakeTimers();
    const { createHttpClient, REQUEST_TIMEOUT_MS } = await import("../api/client");
    const f = hung();
    vi.stubGlobal("fetch", f);
    try {
      const c = createHttpClient("http://x", () => "t", () => undefined);
      const p = c.createEvent({ name: "n", tables: [] }).then(() => null, (e: unknown) => e);
      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS - 100);
      expect(f).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(5000);
      expect(((await p) as { code: string }).code).toBe("TIMEOUT");
      expect(f).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it("GET HTTP 4xx and 5xx are not retried", async () => {
    const { createHttpClient } = await import("../api/client");
    for (const status of [404, 500]) {
      const f = vi.fn().mockResolvedValue(okRes(status, { error: { code: "X", message: "m" } }));
      vi.stubGlobal("fetch", f);
      const c = createHttpClient("http://x", () => "t", () => undefined);
      await expect(c.getEvent("A")).rejects.toMatchObject({ status });
      expect(f).toHaveBeenCalledTimes(1);
      vi.unstubAllGlobals();
    }
  });

  it("event page shows a timeout message with Retry that reloads", async () => {
    const { ApiError } = await import("../api/client");
    seed("A", "Sharma wedding");
    getEvent.mockRejectedValueOnce(new ApiError("TIMEOUT", "slow", 0));
    window.location.hash = "#/e/A";
    render(<App />);
    expect(await screen.findByText("The server took too long to respond.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("heading", { name: "Sharma wedding" })).toBeInTheDocument();
  });
});
