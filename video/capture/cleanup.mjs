import * as L from "./lib.mjs";
const b = await L.launch(); const c = await L.ctx(b); const p = await c.newPage(); const st = L.loadState();
await L.retry(() => p.goto(L.BASE + "/#/events", { waitUntil: "networkidle", timeout: 90000 }));
const r = await p.evaluate(async ({ api, ids }) => {
  const out = [];
  for (const id of ids) {
    const tok = localStorage.getItem("shaadi.token." + id);
    if (!tok) { out.push([id.slice(0,4), "no-token"]); continue; }
    const d = await fetch(api + "/events/" + id, { method: "DELETE", headers: { "x-edit-token": tok } });
    out.push([id.slice(0,4), d.status]);
  }
  return out;
}, { api: st.api, ids: [...new Set(st.created)] });
console.log(JSON.stringify(r)); await b.close();
