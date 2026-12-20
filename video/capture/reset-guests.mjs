import * as L from "./lib.mjs";
const b = await L.launch(); const c = await L.ctx(b); const p = await c.newPage(); p.setDefaultTimeout(90000); const st = L.loadState();
p.on("dialog", (d) => d.accept());
await L.retry(() => p.goto(L.BASE + `/#/e/${st.weddingId}/guests`, { waitUntil: "networkidle", timeout: 90000 }));
await p.getByRole("checkbox", { name: "Select all shown guests" }).check();
await p.getByRole("button", { name: /Remove selected/ }).click();
await p.waitForTimeout(4000); await p.screenshot({path:L.RAW+"/dbg.png"}); console.log("reset ok");
await L.save(c); await b.close();
