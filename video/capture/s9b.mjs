// S9b Chaos Cap capture: tight hall (T1 7, T2 5), Asha/Bunty/Chetan seated by hand, late Dimple
// family of 4 added via the API, then in the UI: cap 0 -> proof it can't be done, cap 10 -> preview
// -> Accept. Records press times + element rects (footage px). Deletes the event afterwards.
import fs from "node:fs";
import * as L from "./lib.mjs";
import { sleep } from "./lib.mjs";
const st = L.loadState();
const API = st.api.replace(/\/$/, "");
async function req(method, path, body, tok) {
  const r = await L.retry(() => fetch(API + path, { method, headers: { "content-type": "application/json", ...(tok ? { "x-edit-token": tok } : {}) }, body: body ? JSON.stringify(body) : undefined }));
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  if (r.status >= 300) throw new Error(`${method} ${path} -> ${r.status}`);
  return j;
}
const end = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
const ev = await req("POST", "/events", { name: "Kapoor-Malhotra sangeet", endDate: end, tables: [
  { label: "T1", capacity: 7, warmth: "neutral", accessible: true },
  { label: "T2", capacity: 5, warmth: "neutral", accessible: true }] });
const eid = ev.eventId, tok = ev.editToken;
fs.appendFileSync(L.RAW + "/s9b-events.txt", eid + "\n");
const [t1, t2] = ev.event.tables.map((t) => t.id);
try {
  const rows = ["name,household,group,tags",
    ...["Rao", "Iyer", "Nair"].map((s) => `Asha ${s},Asha family,,`),
    ...["Gill", "Sodhi", "Bedi"].map((s) => `Bunty ${s},Bunty family,,`),
    ...["Shah", "Modi"].map((s) => `Chetan ${s},Chetan family,,`)];
  const g = await req("POST", `/events/${eid}/guests`, { csv: rows.join("\n") }, tok);
  const seat = Object.fromEntries(g.guests.map((x) => [x.id, x.name.startsWith("Bunty") ? t2 : t1]));
  const sv = await req("POST", `/events/${eid}/solves`, { manualAssignment: seat }, tok); const runId = sv.solve?.runId ?? sv.runId;
  await sleep(1500);
  await req("POST", `/events/${eid}/guests/rsvp`, { add: ["Kaur", "Rana", "Sethi", "Bhatt"].map((s) => ({ name: `Dimple ${s}`, household: "Dimple family" })) }, tok);

  const b = await L.launch();
  const c = await L.ctx(b, { video: true, fresh: true });
  await c.addInitScript(({ eid, tok, end, runId }) => {
    localStorage.setItem("shaadi.token." + eid, tok);
    localStorage.setItem("shaadi.events", JSON.stringify([{ eventId: eid, name: "Kapoor-Malhotra sangeet", createdAt: new Date().toISOString(), endDate: end }]));
    localStorage.setItem("shaadi.stale." + eid, runId);
  }, { eid, tok, end, runId });
  const page = await c.newPage();
  const rec = new L.Rec(page);
  const rects = {};
  const rect = async (name, loc) => { const r = await loc.evaluate((el) => { const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; }); rects[name] = { t: +rec.t().toFixed(2), ...r }; };
  await L.retry(() => page.goto(L.BASE + `/#/e/${eid}/plan`, { waitUntil: "networkidle", timeout: 90000 }));
  const cap = page.getByTestId("chaos-cap").first();
  await sleep(1000); await page.screenshot({ path: L.RAW + "/s9b-dbg.png" }); fs.writeFileSync(L.RAW + "/s9b-dbg.txt", await page.locator("main").innerText().catch(()=>"")); await cap.waitFor({ timeout: 30000 }); await sleep(1500);
  await page.getByRole("button", { name: "Dismiss" }).first().click().catch(() => {}); await sleep(1200);
  await page.screenshot({ path: L.RAW + "/s9b-0.png" });
  rec.start(); await sleep(1500);
  const sel = cap.locator("select"), prev = cap.getByRole("button", { name: "Preview re-seat" });
  await rect("capBox", cap); await rect("select", sel);
  await rec.move(sel); await rec.mark("select-0", sel); await sel.selectOption("0"); await sleep(1200);
  await rect("preview", prev);
  await rec.click(prev, "preview-0");
  const inf = page.getByTestId("reseat-infeasible");
  await inf.waitFor({ timeout: 90000 }); await rec.mark("infeasible", inf); await rect("infeasible", inf);
  console.log("INF:", await inf.innerText());
  await page.screenshot({ path: L.RAW + "/s9b-1.png" });
  await sleep(3500);
  // discard / back to picker
  const disc = inf.getByRole("button").first(); await rect("discard", disc); await rec.click(disc, "discard"); await sleep(800);
  const cap2 = page.getByTestId("chaos-cap").first(); const sel2 = cap2.locator("select"); const prev2 = cap2.getByRole("button", { name: "Preview re-seat" });
  await rect("select10", sel2);
  await rec.move(sel2); await rec.mark("select-10", sel2); await sel2.selectOption("10"); await sleep(1200);
  await rect("preview10", prev2);
  await rec.click(prev2, "preview-10");
  const pv = page.getByTestId("reseat-preview");
  await pv.waitFor({ timeout: 90000 }); await rec.mark("preview-card", pv); await rect("previewCard", pv);
  console.log("PV:", await pv.innerText());
  await page.screenshot({ path: L.RAW + "/s9b-2.png" });
  await sleep(4000);
  const acc = pv.getByRole("button", { name: "Accept this plan" }); await rect("accept", acc);
  await rec.click(acc, "accept");
  const res = page.getByTestId("reseat-result"); await res.waitFor({ timeout: 60000 }); await rec.mark("result", res); await rect("result", res);
  await sleep(600);
  for (const n of ["Chetan Modi", "Chetan Shah", "Dimple Bhatt"]) await rect(n, page.getByText(n, { exact: true }).first().locator(".."));
  await sleep(3000);
  await page.screenshot({ path: L.RAW + "/s9b-3.png" });
  rec.moments.push({ t: 0, label: "rects", rects });
  const entry = await L.finish(page, c, rec, "s9b-chaos-cap", "S9b");
  console.log(JSON.stringify(entry.moments, null, 0));
  await b.close();
} finally {
  await L.retry(() => fetch(API + `/events/${eid}`, { method: "DELETE", headers: { "x-edit-token": tok } })).then((r) => console.log("deleted", r.status));
}
