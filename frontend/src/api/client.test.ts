import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, createHttpClient } from "./client";
import type { ActivityEntry } from "./types";

const BASE = "https://abc123.execute-api.ap-south-1.amazonaws.com";

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createHttpClient", () => {
  it("turns a 422 error envelope into an ApiError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse(422, { error: { code: "NOT_ENOUGH_SEATS", message: "130 guests for 120 seats" } }),
      ),
    );
    const activity: ActivityEntry[] = [];
    const client = createHttpClient(BASE, () => "tok", (e) => activity.push(e));
    const err = await client.importGuests("ev1", "name\nA").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe("NOT_ENOUGH_SEATS");
    expect((err as ApiError).status).toBe(422);
    expect(activity).toHaveLength(1);
    expect(activity[0].status).toBe(422);
  });

  it("records activity with the apigw-requestid header on a 201", async () => {
    const event = { eventId: "ev1" };
    const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
      void url;
      void init;
      return jsonResponse(201, { eventId: "ev1", editToken: "secret", event }, { "apigw-requestid": "Abc123=" });
    });
    vi.stubGlobal("fetch", fetchMock);
    const activity: ActivityEntry[] = [];
    const client = createHttpClient(BASE, () => null, (e) => activity.push(e));
    const res = await client.createEvent({ name: "X", tables: [] });
    expect(res.eventId).toBe("ev1");
    expect(fetchMock).toHaveBeenCalledWith(`${BASE}/events`, expect.objectContaining({ method: "POST" }));
    expect(activity).toHaveLength(1);
    expect(activity[0]).toMatchObject({ method: "POST", path: "/events", status: 201, requestId: "Abc123=" });
    expect(typeof activity[0].ms).toBe("number");
  });

  it("sends the edit token and unwraps getEvent", async () => {
    const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
      void url;
      void init;
      return jsonResponse(200, { event: { eventId: "a b" } });
    });
    vi.stubGlobal("fetch", fetchMock);
    const client = createHttpClient(BASE, (id) => (id === "a b" ? "tok" : null), () => {});
    const ev = await client.getEvent("a b");
    expect(ev.eventId).toBe("a b");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${BASE}/events/a%20b`);
    expect((init.headers as Record<string, string>)["x-edit-token"]).toBe("tok");
  });

  it("gives code NETWORK when fetch rejects", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );
    const client = createHttpClient(BASE, () => null, () => {});
    const err = await client.getEvent("ev1").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe("NETWORK");
    expect((err as ApiError).status).toBe(0);
  });

  it("uses HTTP_<status> when the envelope is missing", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("oops", { status: 502 })));
    const client = createHttpClient(BASE, () => null, () => {});
    const err = await client.getEvent("ev1").catch((e: unknown) => e);
    expect((err as ApiError).code).toBe("HTTP_502");
  });
});
