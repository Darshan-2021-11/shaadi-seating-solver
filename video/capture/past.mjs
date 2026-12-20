import * as L from "./lib.mjs";
const b = await L.launch(); const c = await L.ctx(b); const p = await c.newPage();
const st = L.loadState();
await L.retry(() => p.goto(L.BASE + "/#/events", { waitUntil: "networkidle", timeout: 90000 }));
const r = await p.evaluate(async ({ api, id, d }) => {
  const tok = localStorage.getItem("shaadi.token." + id);
  const res = await fetch(api + "/events/" + id, { method: "PATCH", headers: { "content-type": "application/json", "x-edit-token": tok }, body: JSON.stringify({ endDate: d }) });
  return res.status + " " + (await res.text()).slice(0, 300);
}, { api: st.api, id: st.pastId, d: "2026-12-10" });
console.log(r); await b.close();
