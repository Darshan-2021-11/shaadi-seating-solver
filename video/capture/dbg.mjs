import * as L from "./lib.mjs";
const b = await L.launch(); const c = await L.ctx(b); const p = await c.newPage(); const st = L.loadState();
await p.goto(L.BASE + "/#/events");
console.log(await p.evaluate(async ({ api, id }) => {
  const tok = localStorage.getItem("shaadi.token." + id); const H = { "content-type": "application/json", "x-edit-token": tok };
  const ev = (await (await fetch(api + "/events/" + id, { headers: H })).json()).event;
  const gid = (n) => ev.guests.find((g) => g.name === n)?.id;
  const r = await fetch(api + "/events/" + id + "/constraints", { method: "POST", headers: H, body: JSON.stringify({ kind: "APART", guestIds: [gid("Ramesh Mama"), gid("Suresh Mama")] }) });
  return r.status + " " + (await r.text()).slice(0, 300) + " " + ev.guests.length;
}, { api: st.api, id: st.stillsId }));
await b.close();
