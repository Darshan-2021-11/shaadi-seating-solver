// S9b opener: My events with the real showcase events on the live stack, then open the biggest one
// and show its plan (mixed table sizes). Tokens are read from a local JSON file (argv[2]) and only
// injected into the browser's localStorage, never printed.
import fs from "node:fs";
import * as L from "./lib.mjs";
import { sleep } from "./lib.mjs";
const toks = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const order = ["Haldi", "Mehendi", "Sangeet", "Reception"];
const evs = Object.entries(toks).map(([eventId, v]) => ({ eventId, name: v.name, editToken: v.editToken }))
  .sort((a, b) => order.findIndex((o) => b.name.includes(o)) - order.findIndex((o) => a.name.includes(o))); // newest first: Reception on top
const big = evs.find((e) => e.name.includes("Reception")) ?? evs.find((e) => e.name.includes("Sangeet")) ?? evs[0];
const b = await L.launch();
const c = await L.ctx(b, { video: true, fresh: true });
await c.addInitScript((evs) => {
  const now = Date.now();
  for (const e of evs) localStorage.setItem("shaadi.token." + e.eventId, e.editToken);
  localStorage.setItem("shaadi.events", JSON.stringify(evs.map((e, i) => ({ eventId: e.eventId, name: e.name, createdAt: new Date(now - (i + 1) * 3600e3).toISOString() }))));
}, evs);
const page = await c.newPage();
const rec = new L.Rec(page);
const rects = {};
const rect = async (name, loc) => { const r = await loc.evaluate((el) => { const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; }); rects[name] = { t: +(rec.t() + 0.15).toFixed(2), ...r }; };
await L.retry(() => page.goto(L.BASE + "/#/events", { waitUntil: "networkidle", timeout: 90000 }));
await page.getByTestId("events-page").waitFor(); await page.getByTestId("event-card-info").first().waitFor(); await sleep(2500);
await page.screenshot({ path: L.RAW + "/s9b-ev0.png" });
rec.start(); await sleep(600);
await rect("list", page.getByTestId("events-page"));
const rows = page.getByTestId("event-card");
const n = await rows.count();
for (let i = n - 1; i >= 0; i--) { await rec.move(rows.nth(i), 12); await sleep(150); }
const row = rows.filter({ hasText: big.name }).first();
await rect("bigRow", row);
const open = row.locator("a.ev-open");
await rect("open", open);
await rec.click(open, "open-big");
await page.getByRole("link", { name: /Plan/ }).first().waitFor(); await sleep(400);
const plan = page.getByRole("link", { name: /Plan/ }).first();
await rect("planNav", plan);
await rec.click(plan, "plan-nav");
await page.getByText("Seating plan", { exact: false }).first().waitFor(); await sleep(1200);
await page.screenshot({ path: L.RAW + "/s9b-ev1.png" });
await L.smoothScroll(page, 900, 30); await sleep(1500);
await rec.mark("tables");
await page.screenshot({ path: L.RAW + "/s9b-ev2.png" });
await sleep(1500);
rec.moments.push({ t: 0, label: "rects", rects, names: evs.map((e) => e.name), big: big.name });
const entry = await L.finish(page, c, rec, "s9b-events", "S9b");
console.log(JSON.stringify(entry.moments));
await b.close();
