import * as L from "./lib.mjs";
import fs from "node:fs";
const b = await L.launch(); const c = await L.ctx(b); const p = await c.newPage(); p.setDefaultTimeout(90000); const st = L.loadState();
await L.retry(() => p.goto(L.BASE + "/#/events", { waitUntil: "networkidle", timeout: 90000 }));
const hall = JSON.parse(fs.readFileSync(L.FIX + "/hall-demo.json", "utf8"));
hall.tables.find((t) => t.label === "T5").warmth = "warm"; hall.tables.find((t) => t.label === "T10").warmth = "draughty";
const r = await p.evaluate(async ({ api, old, hall }) => {
  const H = (tok) => ({ "content-type": "application/json", "x-edit-token": tok });
  const out = {};
  if (old) { const t = localStorage.getItem("shaadi.token." + old); const d = await fetch(api + "/events/" + old, { method: "DELETE", headers: H(t) }); out.del = d.status; }
  const cr = await fetch(api + "/events", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: hall.name, tables: hall.tables, endDate: "2027-01-23" }) });
  const j = await cr.json(); out.status = cr.status;
  const id = j.eventId, tok = j.editToken;
  localStorage.setItem("shaadi.token." + id, tok);
  const list = JSON.parse(localStorage.getItem("shaadi.events") || "[]").filter((e) => e.eventId !== old);
  list.unshift({ eventId: id, name: hall.name, createdAt: new Date().toISOString(), endDate: "2027-01-23" });
  localStorage.setItem("shaadi.events", JSON.stringify(list));
  if (old) localStorage.removeItem("shaadi.token." + old);
  out.id = id; out.body = JSON.stringify(j).slice(0, 200).replace(tok, "<tok>");
  return out;
}, { api: st.api, old: st.weddingId, hall });
console.log(r.status, r.del, r.body);
if (r.id) { st.created.push(r.id); st.weddingId = r.id; L.saveState(st); }
await L.save(c); await b.close();
