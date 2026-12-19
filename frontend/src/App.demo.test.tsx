import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.resetModules();
  window.localStorage.clear();
});

async function renderApp(demo: boolean) {
  vi.stubEnv("VITE_USE_FAKE_API", "1");
  window.location.hash = "#/new";
  const mod = await import("./lib/demoMode");
  mod.setDemoMode(demo);
  const { default: App } = await import("./App");
  render(<App />);
  return mod;
}

describe("App demo mode", () => {
  it("hides the AWS activity panel and the badge by default", async () => {
    await renderApp(false);
    expect(screen.queryByText("AWS activity")).toBeNull();
    expect(screen.queryByText("Demo mode")).toBeNull();
    expect(screen.getByLabelText("Show how it works (for judges)")).not.toBeChecked();
  });

  it("shows the panel and the badge when demo mode is on, and turning it off hides them", async () => {
    const mod = await renderApp(true);
    expect(screen.getByText("AWS activity")).toBeInTheDocument();
    expect(screen.getByText("Demo mode")).toBeInTheDocument();
    act(() => mod.setDemoMode(false));
    expect(screen.queryByText("AWS activity")).toBeNull();
  });
});
