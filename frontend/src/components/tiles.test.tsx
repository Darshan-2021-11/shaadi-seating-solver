import { cleanup, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import type { TableView } from "../api/types";
import HallPreview from "./HallPreview";

const rel = "../styles.css"; // a variable keeps Vite from rewriting the URL as an asset
const css = readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");

function token(name: string): string {
  const m = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css);
  if (!m) throw new Error(`missing token ${name}`);
  return m[1];
}

function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => {
    const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** The declaration block of the first rule whose selector list contains `selector` exactly. */
function rule(selector: string): string {
  const re = /([^{}]+)\{([^{}]*)\}/g;
  for (const m of css.matchAll(re)) {
    if (m[1].split(",").some((s) => s.trim() === selector)) return m[2];
  }
  throw new Error(`no rule for ${selector}`);
}

const tables: TableView[] = [
  { id: "t1", label: "T1", capacity: 10, warmth: "warm", accessible: false },
  { id: "t2", label: "T2", capacity: 10, warmth: "neutral", accessible: false },
  { id: "t3", label: "T3", capacity: 10, warmth: "draughty", accessible: false },
  { id: "t4", label: "T4", capacity: 10, warmth: "neutral", accessible: true },
];

describe("hall tiles keep readable text on hover and focus", () => {
  afterEach(() => cleanup());

  it("gives every tile variant a warmth class and the accessible tile its own class", () => {
    const { container } = render(<HallPreview tables={tables} onToggleWarmth={() => {}} />);
    const tiles = [...container.querySelectorAll(".table-tile")];
    expect(tiles.map((t) => t.className)).toEqual([
      "table-tile warmth-warm",
      "table-tile warmth-neutral",
      "table-tile warmth-draughty",
      "table-tile warmth-neutral tile-accessible",
    ]);
    // F8: heater buttons exist on every tile, including draughty (back to normal).
    expect(screen.getAllByRole("button")).toHaveLength(4);
    expect(screen.getAllByRole("button")[0]).toHaveClass("table-tile-btn");
  });

  it("the tile button resets the global yellow button:hover colour in every state", () => {
    for (const sel of [".table-tile-btn:hover:not(:disabled)", ".table-tile-btn:focus-visible", ".table-tile-btn:active:not(:disabled)"]) {
      expect(rule(sel)).toMatch(/color:\s*inherit/);
    }
  });

  it("text and background contrast is at least 4.5:1 for each variant, hovered or not", () => {
    const onYellow = token("on-yellow");
    const pairs: [string, string, string][] = [
      ["warm label", onYellow, token("warm-tint")],
      ["warm capacity", "#2b2b2b", token("warm-tint")],
      ["draughty label", "#ffffff", token("cool-tint")],
      ["draughty capacity", "#e6ecff", token("cool-tint")],
      ["neutral label", token("text"), token("surface-2")],
      ["neutral capacity", token("muted"), token("surface-2")],
    ];
    for (const [name, fg, bg] of pairs) expect(contrast(fg, bg), name).toBeGreaterThanOrEqual(4.5);
    // The hover rules use exactly these colours.
    expect(rule(".table-tile.warmth-warm:hover")).toMatch(/color:\s*var\(--on-yellow\)/);
    expect(rule(".table-tile.warmth-draughty:hover")).toMatch(/color:\s*#ffffff/);
    expect(rule(".table-tile.warmth-neutral:hover")).toMatch(/color:\s*var\(--text\)/);
  });
});
