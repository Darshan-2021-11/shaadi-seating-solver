import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyDemoParam, isDemoMode, setDemoMode } from "./demoMode";

beforeEach(() => {
  window.localStorage.clear();
  setDemoMode(false);
  window.history.replaceState(null, "", "/");
});
afterEach(() => window.history.replaceState(null, "", "/"));

describe("demoMode", () => {
  it("is off by default and persists the toggle", () => {
    expect(isDemoMode()).toBe(false);
    setDemoMode(true);
    expect(isDemoMode()).toBe(true);
    expect(window.localStorage.getItem("shaadi.demo")).toBe("1");
  });

  it("?demo=1 turns it on and ?demo=0 turns it off", () => {
    window.history.replaceState(null, "", "/?demo=1");
    applyDemoParam();
    expect(isDemoMode()).toBe(true);
    window.history.replaceState(null, "", "/?demo=0");
    applyDemoParam();
    expect(isDemoMode()).toBe(false);
  });

  it("?demo=0 turns off a previously stored demo mode", () => {
    setDemoMode(true);
    window.history.replaceState(null, "", "/?demo=0");
    applyDemoParam();
    expect(isDemoMode()).toBe(false);
  });

  it("reads demo=1 from the hash query", () => {
    window.history.replaceState(null, "", "/#/events?demo=1");
    applyDemoParam();
    expect(isDemoMode()).toBe(true);
  });
});
