import * as L from "./lib.mjs";
const b = await L.launch(); const c = await L.ctx(b, { fresh: true }); const p = await c.newPage();
p.setDefaultTimeout(60000);
let api = null;
p.on("request", (r) => { if (/\/events/.test(r.url()) && !api) api = r.url().replace(/\/events.*/, ""); });
const st = L.loadState(); st.created = st.created || [];
async function mk(name, endDate) {
  await L.retry(() => p.goto(L.BASE + "/#/new", { waitUntil: "networkidle", timeout: 90000 }));
  await p.getByRole("textbox", { name: "Event name" }).fill(name);
  if (endDate) await p.locator('input[type=date]').fill(endDate);
  await p.getByRole("button", { name: "Create event" }).click();
  await p.waitForURL(/#\/e\//, { timeout: 90000 });
  const id = decodeURIComponent(p.url().split("#/e/")[1].split("/")[0]);
  st.created.push(id); L.saveState(st); return id;
}
const a = await mk("Mehendi Lunch", "2027-01-10");
const pastId = await mk("Haldi Brunch", "2027-01-10");
st.api = api; st.pastId = pastId; L.saveState(st);
const r = await p.evaluate(async ({ api, id }) => {
  const tok = Object.entries(localStorage).map(([k, v]) => [k, v]);
  return tok.map(([k, v]) => k + "=" + String(v).slice(0, 80).replace(/[A-Za-z0-9_-]{24,}/g, "<tok>"));
}, { api, id: pastId });
console.log(api, r);
await L.save(c); await b.close();
