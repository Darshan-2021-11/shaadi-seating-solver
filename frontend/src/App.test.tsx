import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("App", () => {
  it("renders the title, the FAKE banner and the Create event button in fake mode", async () => {
    vi.stubEnv("VITE_USE_FAKE_API", "1");
    window.location.hash = "#/new";
    const { default: App } = await import("./App");
    render(<App />);
    expect(screen.getByRole("heading", { name: "Shaadi Seating Solver" })).toBeInTheDocument();
    expect(screen.getByText("FAKE API: local development only")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create event" })).toBeInTheDocument();
  });
});
