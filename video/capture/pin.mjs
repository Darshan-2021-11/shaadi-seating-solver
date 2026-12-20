import * as L from "./lib.mjs";
const mode = process.argv[2];
const b = await L.launch(); const c = await L.ctx(b); const p = await c.newPage(); p.setDefaultTimeout(90000); const st = L.loadState();
await L.retry(() => p.goto(L.BASE + "/#/events", { waitUntil: "networkidle", timeout: 90000 }));
const r = await p.evaluate(async ({ api, id, mode }) => {
  const tok = localStorage.getItem("shaadi.token." + id);
  const H = { "content-type": "application/json", "x-edit-token": tok };
  const ev = (await (await fetch(api + "/events/" + id, { headers: H })).json()).event;
  const g = ev.guests.find((x) => x.name === "Omprakash Bhardwaj");
  const t1 = ev.tables.find((x) => x.label === "T1");
  if (mode === "pin") {
    const res = await fetch(api + "/events/" + id + "/constraints", { method: "POST", headers: H, body: JSON.stringify({ kind: "PIN", guestIds: [g.id], tableId: t1.id }) });
    return "pin " + res.status;
  }
  const pins = ev.constraints.filter((c) => c.kind === "PIN");
  const out = [];
  for (const cn of pins) { const res = await fetch(api + "/events/" + id + "/constraints/" + cn.id, { method: "DELETE", headers: H }); out.push(res.status); }
  return "unpin " + out.join(",");
}, { api: st.api, id: st.weddingId, mode });
console.log(r); await b.close();
