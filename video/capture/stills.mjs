// Retina (dsf 2) stills of key states. Builds a second throwaway wedding event, no video.
import * as L from "./lib.mjs";
import { sleep, smoothScroll } from "./lib.mjs";
import fs from "node:fs";
import path from "node:path";
const b = await L.launch(); const st = L.loadState();
const c = await L.ctx(b, { dsf: 2 }); const page = await c.newPage(); page.setDefaultTimeout(90000);
await c.route(new RegExp(`/events/${st.pastId}$`), async (route) => {
  if (route.request().method() !== "GET") return route.continue();
  const res = await route.fetch(); const j = await res.json();
  if (j.event) { j.event.endDate = "2026-12-10"; if (j.event.expiresAt) j.event.expiresAt = j.event.expiresAt - 31 * 86400 * (j.event.expiresAt > 1e12 ? 1000 : 1); }
  await route.fulfill({ response: res, json: j });
});
const shot = async (name, scene, moments = [], opts = {}) => {
  await page.evaluate(() => document.fonts.ready); await sleep(900);
  const p = path.join(L.FOOT, name + ".png");
  await page.screenshot({ path: p, ...opts });
  const dim = opts.fullPage ? await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]) : [1920, 1080];
  fs.writeFileSync(path.join(L.RAW, name + ".json"), JSON.stringify({ file: `footage/${name}.png`, scene, kind: "still", width: 1920, height: dim[1], pixelWidth: 3840, pixelHeight: dim[1] * 2, durationSec: 0, moments }, null, 1));
  console.log("still", name);
};
const go = async (hash, waitFor) => { await L.retry(async () => { await page.goto(L.BASE + hash, { waitUntil: "networkidle", timeout: 90000 }); await page.reload({ waitUntil: "networkidle" }); }); await waitFor.waitFor(); await sleep(1500); };
const mom = async (label, loc) => { const bb = await loc.boundingBox(); return { t: 0, label, x: Math.round(bb.x + bb.width / 2), y: Math.round(bb.y + bb.height / 2) }; };

// clean any previous throwaway event
if (st.stillsId) { await page.goto(L.BASE + "/#/events"); await page.evaluate(async ({ api, id }) => { const tok = localStorage.getItem("shaadi.token." + id); await fetch(api + "/events/" + id, { method: "DELETE", headers: { "x-edit-token": tok } }); const l = JSON.parse(localStorage.getItem("shaadi.events") || "[]").filter((e) => e.eventId !== id); localStorage.setItem("shaadi.events", JSON.stringify(l)); localStorage.removeItem("shaadi.token." + id); }, { api: st.api, id: st.stillsId }); }
// events page
await go("/#/events", page.getByTestId("events-past")); await page.getByText(/guests ·/).first().waitFor();
await shot("still-events", "S2,S3", [await mom("active", page.getByTestId("events-active")), await mom("past", page.getByTestId("events-past"))]);

// new throwaway wedding via API with hall fixture
const hall = JSON.parse(fs.readFileSync(L.FIX + "/hall-demo.json", "utf8"));
hall.tables.find((t) => t.label === "T5").warmth = "warm"; hall.tables.find((t) => t.label === "T10").warmth = "draughty";
await page.goto(L.BASE + "/#/events");
const id = await page.evaluate(async ({ api, hall }) => {
  const r = await fetch(api + "/events", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: hall.name, tables: hall.tables, endDate: "2027-01-23" }) });
  const j = await r.json(); localStorage.setItem("shaadi.token." + j.eventId, j.editToken);
  const list = JSON.parse(localStorage.getItem("shaadi.events") || "[]"); list.unshift({ eventId: j.eventId, name: hall.name, createdAt: new Date().toISOString(), endDate: "2027-01-23" });
  localStorage.setItem("shaadi.events", JSON.stringify(list)); return j.eventId;
}, { api: st.api, hall });
st.created.push(id); st.stillsId = id; L.saveState(st);
await L.save(c);

// create page (S3)
await go("/#/new", page.getByRole("textbox", { name: "Event name" }));
await page.getByRole("textbox", { name: "Event name" }).fill("Sharma-Verma Wedding"); await page.locator("input[type=date]").fill("2027-01-23"); await sleep(600);
await shot("still-create", "S3", [await mom("end-date", page.locator("input[type=date]"))]);
// hall
await go(`/#/e/${id}/hall`, page.getByTestId("hall-tile").first());
await shot("still-hall", "S4", [await mom("total", page.getByTestId("hall-total")), await mom("T5-warm", page.getByRole("radio", { name: "Warm at T5", exact: true })), await mom("T10-draughty", page.getByRole("radio", { name: "Draughty at T10", exact: true })), await mom("T3-accessible", page.getByRole("checkbox", { name: "Accessible T3", exact: true }))]);
// guests import
await go(`/#/e/${id}/guests`, page.getByText("Upload guest CSV"));
const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.getByText("Upload guest CSV").click()]);
await fc.setFiles(L.FIX + "/sharma-verma-wedding.csv");
await page.getByRole("tablist", { name: "Guest summary" }).waitFor(); await sleep(1500);
await shot("still-guests", "S5", [await mom("tabs", page.getByRole("tablist", { name: "Guest summary" }))]);
await page.getByRole("tab", { name: "14 elders" }).click(); await sleep(800);
await shot("still-guests-elders", "S5", [await mom("elders-tab", page.getByRole("tab", { name: "14 elders" }))]);
await page.getByRole("tab", { name: "All guests" }).click();
await page.getByRole("textbox", { name: "Search by name, household or group" }).fill("Kapoor"); await sleep(900);
await shot("still-guests-search", "S5", [await mom("search", page.getByRole("textbox", { name: "Search by name, household or group" }))]);
// rules + pin via API (fast), then show rules
await page.evaluate(async ({ api, id }) => {
  const tok = localStorage.getItem("shaadi.token." + id); const H = { "content-type": "application/json", "x-edit-token": tok };
  const ev = (await (await fetch(api + "/events/" + id, { headers: H })).json()).event;
  const gid = (n) => ev.guests.find((g) => g.name === n).id;
  const post = (body) => fetch(api + "/events/" + id + "/constraints", { method: "POST", headers: H, body: JSON.stringify(body) });
  await post({ kind: "APART", guestIds: [gid("Ramesh Mama"), gid("Suresh Mama")] });
  await post({ kind: "TOGETHER", guestIds: [gid("Pinky Sharma"), gid("Riya Verma")] });
}, { api: st.api, id });
await go(`/#/e/${id}/rules`, page.getByRole("list", { name: "Rules" }));
await shot("still-rules", "S6", [await mom("rules-list", page.getByRole("list", { name: "Rules" }))]);
// solve (demo mode on to show the AWS activity panel)
await go(`/#/e/${id}/plan`, page.getByTestId("solve-panel"));
await page.getByText("Show how it works (for judges)").click(); await sleep(800);
await page.getByRole("button", { name: "Find seating plan" }).click();
await page.getByText(/Running 4 solvers/).waitFor({ timeout: 15000 }).then(async () => { await sleep(300); await shot("still-solve-running", "S7", []); }).catch(() => console.log("no running state seen"));
await page.locator(".sp-done").waitFor({ timeout: 120000 }); await sleep(1500);
await shot("still-activity", "S12", [await mom("activity", page.getByRole("heading", { name: "AWS activity" }))].filter(Boolean)).catch(async () => { console.log("no activity panel"); });
await page.getByText("Show how it works (for judges)").click(); await sleep(800);
await page.evaluate(() => window.scrollTo(0, 0)); await sleep(500);
await shot("still-plan-top", "S7,S13", [await mom("scoreboard", page.getByText("Rules broken")), await mom("solve-done", page.locator(".sp-done"))]);
await shot("still-plan-full", "S13", [], { fullPage: true });
// pin Omprakash where he sits
const chip = page.locator("li", { hasText: "Omprakash Bhardwaj" }).first();
await chip.scrollIntoViewIfNeeded(); await chip.hover(); await sleep(500);
const tl = await page.getByRole("button", { name: /Pin Omprakash Bhardwaj to table/ }).getAttribute("aria-label");
console.log("pin label", tl);
await shot("still-pin-hover", "S8", [await mom("chip", chip)]);
await page.getByRole("button", { name: /Pin Omprakash Bhardwaj to table/ }).click(); await sleep(1800);
await shot("still-pinned", "S8", [await mom("chip", chip)]);
// late RSVP
await go(`/#/e/${id}/guests`, page.getByRole("button", { name: "Add guests" }));
await page.getByRole("button", { name: "Add guests" }).click(); await sleep(500);
const people = ["Aarav Mehta", "Isha Mehta", "Dev Mehta", "Naina Mehta"];
for (let i = 0; i < 4; i++) {
  if (i > 0) await page.getByRole("button", { name: "Add another guest" }).click();
  const row = page.locator("fieldset.lr-row").nth(i);
  await row.getByLabel("Name").fill(people[i]);
  await row.getByPlaceholder("Pick or type a family").fill("Mehta family"); await row.getByPlaceholder("Pick or type a group").fill("Groom family");
}
await page.keyboard.press("Escape"); await sleep(600);
await shot("still-late-form", "S9", [await mom("form", page.getByTestId("add-guests"))]);
await page.getByRole("button", { name: "Add to guest list" }).click();
await page.getByTestId("reseat-banner").waitFor(); await sleep(1200);
await shot("still-late-banner", "S9", [await mom("keep", page.getByRole("button", { name: "Recalculate (keep most seats)" }).first())]);
await page.getByRole("button", { name: "Recalculate (keep most seats)" }).first().click();
await page.getByTestId("reseat-banner").waitFor({ state: "detached", timeout: 120000 }).catch(() => {});
await page.getByRole("link", { name: /Plan/ }).first().click();
await page.getByTestId("reseat-result").waitFor(); await sleep(1500);
await shot("still-reseat-result", "S9", [await mom("result", page.getByTestId("reseat-result"))]);
const nw = page.getByText("NEW").first(); await nw.scrollIntoViewIfNeeded(); await sleep(900);
await shot("still-reseat-chips", "S9", [await mom("new-chip", nw)]);
// edit seating drag
await page.evaluate(() => window.scrollTo(0, 0)); await sleep(500);
await page.getByRole("button", { name: "Edit seating" }).click(); await sleep(800);
const pchip = page.locator("li", { hasText: "Pinky Sharma" }).first(); await pchip.scrollIntoViewIfNeeded(); await smoothScroll(page, 200, 5);
const target = page.getByLabel("Table T11").first();
const cb = await pchip.boundingBox(); const tb = await target.boundingBox();
await page.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2); await page.mouse.down(); await page.mouse.move(cb.x + 30, cb.y + 30, { steps: 5 });
await page.mouse.move(tb.x + tb.width / 2, tb.y + 140, { steps: 25 }); await page.mouse.up(); await sleep(2000);
await shot("still-edit-chart", "S10", [await mom("pinky", page.locator("li", { hasText: "Pinky Sharma" }).first())]);
await smoothScroll(page, -2000, 10); await sleep(1200);
await shot("still-edit-score", "S10", [await mom("rules-broken", page.getByText("Rules broken"))]);
await page.getByRole("button", { name: "Discard" }).click(); await sleep(800);
// share popover + print
await smoothScroll(page, 6000, 10); await sleep(800);
await page.getByRole("button", { name: "Share link" }).click(); await page.getByRole("button", { name: "Create share link" }).click();
await page.getByTestId("share-url").waitFor(); await sleep(1000);
await shot("still-share", "S11", [await mom("share-url", page.getByTestId("share-url"))]);
await page.keyboard.press("Escape");
await shot("still-export-bar", "S11", [await mom("export", page.getByTestId("export-bar"))]);
await page.emulateMedia({ media: "print" }); await sleep(1000);
await shot("still-print", "S11", []);
await L.save(c); await b.close();
