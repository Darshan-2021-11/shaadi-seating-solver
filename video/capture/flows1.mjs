import * as L from "./lib.mjs";
import { sleep } from "./lib.mjs";
const which = process.argv.slice(2);
const b = await L.launch();
const st = L.loadState();

async function begin(name, opts = {}) {
  const c = await L.ctx(b, { video: true, ...opts });
  const page = await c.newPage(); page.setDefaultTimeout(90000);
  // Make the stored "Haldi Brunch" appear as a past event (API rejects past end dates)
  await c.route(new RegExp(`/events/${st.pastId}$`), async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const res = await route.fetch(); const j = await res.json();
    if (j.event) { j.event.endDate = "2026-12-10"; if (j.event.expiresAt) j.event.expiresAt = j.event.expiresAt - 31 * 86400 * (j.event.expiresAt > 1e12 ? 1000 : 1); }
    await route.fulfill({ response: res, json: j });
  });
  return { c, page, rec: new L.Rec(page) };
}

if (which.includes("s3")) {
  const { c, page, rec } = await begin("s3");
  // preload (not trimmed: recording starts at navigation; we trim head later via rec.t0 offset)
  await L.retry(() => page.goto(L.BASE + "/#/events", { waitUntil: "networkidle", timeout: 90000 }));
  await page.getByText(/guests ·/).first().waitFor();
  await sleep(1500); rec.start(); const head = 0;
  await page.screenshot({ path: L.RAW + "/s3-events.png" });
  await rec.mark("events-active-past", page.getByTestId("events-past"));
  await sleep(2500);
  await rec.move(page.getByTestId("event-card-end").first()); await rec.mark("end-date-shown", page.getByTestId("event-card-end").first());
  await sleep(1200);
  await rec.click(page.getByRole("link", { name: /New event/ }).first(), "new-event");
  await page.getByRole("textbox", { name: "Event name" }).waitFor();
  await rec.type(page.getByRole("textbox", { name: "Event name" }), "Sharma-Verma Wedding", "event-name");
  const date = page.locator('input[type=date]');
  await rec.move(date); await date.click(); await rec.mark("end-date-field", date);
  await date.fill("2027-01-23"); await sleep(1200);
  await rec.mark("end-date-help", page.getByText("All data is deleted 7 days after this date").first());
  await sleep(1200);
  await page.screenshot({ path: L.RAW + "/s3-create.png" });
  await rec.click(page.getByRole("button", { name: "Create event" }), "create");
  await page.waitForURL(/#\/e\//, { timeout: 90000 });
  const id = decodeURIComponent(page.url().split("#/e/")[1].split("/")[0]);
  st.created.push(id); st.weddingId = id; L.saveState(st);
  await page.getByTestId("deletes-on").waitFor(); await sleep(500);
  await rec.mark("deletes-on", page.getByTestId("deletes-on")); await sleep(2500);
  await L.save(c);
  const e = await L.finish(page, c, rec, "s3-events", "S3"); 
}
if (which.includes("s4")) {
  const { c, page, rec } = await begin("s4");
  await L.retry(() => page.goto(L.BASE + `/#/e/${st.weddingId}/hall`, { waitUntil: "networkidle", timeout: 90000 }));
  await page.getByTestId("hall-tile").first().waitFor(); await sleep(1500); rec.start();
  await rec.mark("hall-total", page.getByTestId("hall-total")); await sleep(1500);
  const warm = (t) => page.getByRole("radio", { name: `Warm at ${t}`, exact: true });
  const drau = (t) => page.getByRole("radio", { name: `Draughty at ${t}`, exact: true });
  await rec.click(warm("T5"), "warm-T5");
  await rec.click(drau("T10"), "draughty-T10");
  await rec.click(page.getByRole("checkbox", { name: "Accessible T6", exact: true }), "accessible-T6");
  await rec.click(page.getByRole("button", { name: "More seats at T1", exact: true }), "seats-plus");
  await rec.click(page.getByRole("button", { name: "Fewer seats at T1", exact: true }), "seats-minus");
  await rec.click(page.getByRole("checkbox", { name: "Accessible T6", exact: true }), "accessible-T6-off");
  await rec.mark("hall-total-final", page.getByTestId("hall-total")); await sleep(1500);
  await page.screenshot({ path: L.RAW + "/s4-edit.png" });
  await rec.click(page.getByRole("button", { name: "Save hall" }), "save-hall"); await sleep(2500);
  await L.save(c);
  await L.finish(page, c, rec, "s4-hall", "S4");
}
await b.close();
