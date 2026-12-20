import * as L from "./lib.mjs";
import { sleep, smoothScroll } from "./lib.mjs";
import { which, b, st, begin } from "./base.mjs";
const evUrl = (sec) => L.BASE + `/#/e/${st.weddingId}/${sec}`;
async function open(page, sec, wait) {
  await L.retry(() => page.goto(evUrl(sec), { waitUntil: "networkidle", timeout: 90000 }));
  await wait.waitFor(); await sleep(1200);
}
if (which.includes("s5")) {
  const { c, page, rec } = await begin("s5");
  await open(page, "guests", page.getByText("Upload guest CSV"));
  rec.start();
  await rec.mark("upload", page.getByText("Upload guest CSV")); await sleep(1500);
  await rec.move(page.getByText("Upload guest CSV"));
  const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.getByText("Upload guest CSV").click()]);
  await rec.mark("upload-click", page.getByText("Upload guest CSV"));
  await fc.setFiles(L.FIX + "/sharma-verma-wedding.csv");
  await page.getByRole("tablist", { name: "Guest summary" }).waitFor(); await sleep(2000);
  await rec.mark("chips-appear", page.getByRole("tablist", { name: "Guest summary" })); await sleep(2200);
  await rec.mark("summary-tabs", page.getByRole("tab", { name: "40 households" }));
  await rec.click(page.getByRole("tab", { name: "40 households" }), "households-tab"); await sleep(900);
  await rec.click(page.getByRole("tab", { name: "14 elders" }), "elders-tab"); await sleep(1800);
  await page.screenshot({ path: L.RAW + "/s5-elders.png" });
  await rec.click(page.getByRole("tab", { name: "All guests" }), "all-tab");
  await rec.type(page.getByRole("textbox", { name: "Search by name, household or group" }), "Kapoor", "search-kapoor"); await sleep(1800);
  await page.screenshot({ path: L.RAW + "/s5-search.png" });
  await L.save(c);
  await L.finish(page, c, rec, "s5-guests", "S5");
}

async function pick(page, rec, label, query, name) {
  const box = page.getByRole("combobox").nth(label === "A" ? 0 : 1);
  await rec.move(box); await box.click(); await rec.mark("picker-" + label, box);
  await box.pressSequentially(query, { delay: 60 }); await sleep(800);
  const opt = page.getByRole("option", { name: new RegExp(name) }).first();
  await rec.click(opt, "pick-" + name);
}
if (which.includes("s6")) {
  const { c, page, rec } = await begin("s6");
  await open(page, "rules", page.getByTestId("constraints-panel"));
  rec.start(); await sleep(1500);
  await rec.mark("rules-panel", page.getByTestId("constraints-panel"));
  await rec.click(page.getByText("Keep apart"), "kind-apart");
  await pick(page, rec, "A", "Ramesh", "Ramesh Mama");
  await pick(page, rec, "B", "Suresh", "Suresh Mama");
  await page.screenshot({ path: L.RAW + "/s6-apart-ready.png" });
  await rec.click(page.getByRole("button", { name: "Add rule" }), "add-apart"); await sleep(1500);
  await rec.click(page.getByText("Keep together"), "kind-together");
  await pick(page, rec, "A", "Pinky", "Pinky Sharma");
  await pick(page, rec, "B", "Riya", "Riya Verma");
  await page.screenshot({ path: L.RAW + "/s6-together-ready.png" });
  await rec.click(page.getByRole("button", { name: "Add rule" }), "add-together"); await sleep(1500);
  await rec.mark("rules-list", page.getByRole("list", { name: "Rules" })); await sleep(2500);
  await page.screenshot({ path: L.RAW + "/s6-list.png" });
  await L.save(c);
  await L.finish(page, c, rec, "s6-rules", "S6");
}

if (which.includes("s7")) {
  const { c, page, rec } = await begin("s7");
  await open(page, "plan", page.getByTestId("solve-panel"));
  rec.start(); await sleep(1800);
  await rec.click(page.getByRole("button", { name: "Find seating plan" }), "solve");
  const t0 = Date.now();
  await page.locator(".sp-done").waitFor({ timeout: 120000 });
  await rec.mark("plan-done", page.locator(".sp-done"));
  console.log("solve secs", (Date.now() - t0) / 1000);
  await sleep(2500);
  await page.screenshot({ path: L.RAW + "/s7-plan-top.png" });
  await rec.mark("score", page.locator("main").first());
  await page.mouse.wheel(0, 500); await sleep(2500);
  await page.screenshot({ path: L.RAW + "/s7-plan-mid.png" });
  await page.mouse.wheel(0, 700); await sleep(2500);
  await L.save(c);
  await L.finish(page, c, rec, "s7-solve", "S7");
}

if (which.includes("s8")) {
  const { c, page, rec } = await begin("s8");
  await open(page, "plan", page.getByTestId("seating-chart"));
  await page.getByRole("region", { name: /T1/ }).first().scrollIntoViewIfNeeded().catch(() => {});
  rec.start(); await sleep(1500);
  const chip = page.locator("li", { hasText: "Omprakash Bhardwaj" }).first();
  await chip.scrollIntoViewIfNeeded(); await sleep(800);
  await rec.mark("chip", chip);
  await rec.move(chip); await sleep(900);
  const pinBtn = page.getByRole("button", { name: "Pin Omprakash Bhardwaj to table T1" });
  await page.screenshot({ path: L.RAW + "/s8-hover.png" });
  await rec.click(pinBtn, "pin-click");
  await rec.mark("pinned", chip); await sleep(2000);
  await page.screenshot({ path: L.RAW + "/s8-pinned.png" });
  await page.getByText("Pinned guests in place").scrollIntoViewIfNeeded(); await sleep(500);
  await rec.mark("pinned-score", page.getByText("Pinned guests in place")); await sleep(2500);
  await page.screenshot({ path: L.RAW + "/s8-score.png" });
  await L.save(c);
  await L.finish(page, c, rec, "s8-pin", "S8");
}

if (which.includes("s9")) {
  const { c, page, rec } = await begin("s9");
  await open(page, "guests", page.getByRole("button", { name: "Add guests" }));
  rec.start(); await sleep(1500);
  await rec.click(page.getByRole("button", { name: "Add guests" }), "add-guests");
  const people = ["Aarav Mehta", "Isha Mehta", "Dev Mehta", "Naina Mehta"];
  for (let i = 0; i < 4; i++) {
    if (i > 0) await rec.click(page.getByRole("button", { name: "Add another guest" }), "add-another");
    const row = page.locator("fieldset.lr-row").nth(i);
    await rec.type(row.getByLabel("Name"), people[i], "name-" + people[i]);
    const hh = row.getByPlaceholder("Pick or type a family");
    const gr = row.getByPlaceholder("Pick or type a group");
    if (i === 0) {
      await rec.type(hh, "Mehta family", "household");
      await page.keyboard.press("Escape").catch(() => {}); await sleep(400);
      await rec.type(gr, "Groom family", "group");
      await page.keyboard.press("Escape").catch(() => {}); await sleep(400);
    } else {
      await hh.fill("Mehta family"); await gr.fill("Groom family"); await sleep(500);
    }
  }
  await page.screenshot({ path: L.RAW + "/s9-form.png" });
  await rec.click(page.getByRole("button", { name: "Add to guest list" }), "add-to-list");
  await page.getByTestId("reseat-banner").waitFor(); await sleep(1500);
  await page.screenshot({ path: L.RAW + "/s9-banner.png" });
  const keep = page.getByRole("button", { name: "Recalculate (keep most seats)" }).first();
  await rec.click(keep, "recalculate-keep");
  await page.getByTestId("reseat-banner").waitFor({ state: "detached", timeout: 120000 }).catch(() => {});
  await sleep(1200);
  await rec.click(page.getByRole("link", { name: /Plan/ }).first(), "go-plan");
  await page.getByTestId("reseat-result").waitFor(); await sleep(1500);
  await rec.mark("moved-added", page.getByTestId("reseat-result"));
  await page.screenshot({ path: L.RAW + "/s9-result.png" });
  await sleep(2500);
  console.log(await page.getByTestId("reseat-result").innerText());
  await page.mouse.wheel(0, 650); await sleep(2500);
  await page.screenshot({ path: L.RAW + "/s9-chips.png" });
  await L.save(c);
  await L.finish(page, c, rec, "s9-late-rsvp", "S9");
}

if (which.includes("s10")) {
  const { c, page, rec } = await begin("s10");
  await open(page, "plan", page.getByTestId("seating-chart"));
  rec.start(); await sleep(1500);
  await rec.click(page.getByRole("button", { name: "Edit seating" }), "edit-seating");
  await sleep(1200);
  const chip = page.locator("li", { hasText: "Pinky Sharma" }).first();
  await chip.scrollIntoViewIfNeeded();
  await smoothScroll(page, 200, 10);
  await rec.mark("scoreboard-before", chip);
  const target = page.getByLabel("Table T11").first();
  await rec.move(chip); await sleep(500);
  const cb = await chip.boundingBox(), tb = await target.boundingBox();
  await rec.mark("drag-start", chip);
  await page.mouse.down(); await sleep(250);
  await page.mouse.move(cb.x + cb.width / 2 + 10, cb.y + cb.height / 2 + 10, { steps: 6 });
  await page.mouse.move(tb.x + tb.width / 2, tb.y + 140, { steps: 40 }); await sleep(500);
  await rec.mark("drop", target);
  await page.mouse.up(); await sleep(2000);
  await page.screenshot({ path: L.RAW + "/s10-dropped.png" });
  await smoothScroll(page, -900, 30); await sleep(1500);
  await rec.mark("live-score", page.getByText("Rules broken"));
  await page.screenshot({ path: L.RAW + "/s10-score.png" });
  await sleep(2000);
  await smoothScroll(page, 650, 30); await sleep(1500);
  await page.screenshot({ path: L.RAW + "/s10-red.png" });
  await L.save(c);
  await L.finish(page, c, rec, "s10-edit", "S10");
}

if (which.includes("s11")) {
  const { c, page, rec } = await begin("s11");
  await c.grantPermissions(["clipboard-read", "clipboard-write"], { origin: L.BASE });
  await open(page, "plan", page.getByTestId("seating-chart"));
  rec.start(); await sleep(1000);
  await smoothScroll(page, 5000, 40); await sleep(1200);
  await rec.mark("export-bar", page.getByTestId("export-bar")); await sleep(1500);
  const dl = page.getByRole("button", { name: "Download CSV" });
  await rec.move(dl); await rec.mark("download-csv", dl);
  const [d] = await Promise.all([page.waitForEvent("download"), dl.click()]); await sleep(1500);
  await rec.mark("print-btn", page.getByRole("button", { name: "Print table cards" })); await rec.move(page.getByRole("button", { name: "Print table cards" })); await sleep(1000);
  await rec.click(page.getByRole("button", { name: "Share link" }), "share-open");
  await rec.click(page.getByRole("button", { name: "Create share link" }), "share-create");
  await page.getByTestId("share-url").waitFor(); await sleep(1200);
  await rec.mark("share-url", page.getByTestId("share-url"));
  const url = (await page.getByTestId("share-url").innerText()).trim();
  st.shareUrl = url; L.saveState(st);
  await page.screenshot({ path: L.RAW + "/s11-share.png" });
  await rec.click(page.getByRole("button", { name: "Copy link" }), "copy-link"); await sleep(2000);
  await L.save(c);
  await L.finish(page, c, rec, "s11-export-share", "S11");
}
if (which.includes("s11print")) {
  const c = await L.ctx(b, { dsf: 1 }); const page = await c.newPage(); page.setDefaultTimeout(90000);
  await open(page, "plan", page.getByTestId("seating-chart"));
  await page.emulateMedia({ media: "print" }); await sleep(1500);
  await page.screenshot({ path: L.RAW + "/s11-print-view.png", fullPage: false });
  await page.pdf({ path: L.RAW + "/s11-print.pdf", width: "11.69in", height: "8.27in", printBackground: true });
  await c.close();
}
if (which.includes("s11view")) {
  const { c, page, rec } = await begin("s11v", { fresh: true });
  await L.retry(() => page.goto(st.shareUrl, { waitUntil: "networkidle", timeout: 90000 }));
  await page.getByText("Read-only view").waitFor(); await sleep(1500); rec.start();
  await rec.mark("read-only-tag", page.getByText("Read-only view")); await sleep(2500);
  await smoothScroll(page, 600, 30); await sleep(2500);
  await page.screenshot({ path: L.RAW + "/s11-view.png" });
  await smoothScroll(page, -600, 30); await sleep(1500);
  await L.finish(page, c, rec, "s11-view", "S11");
}
await b.close();
