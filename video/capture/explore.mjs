import * as L from "./lib.mjs";
const b = await L.launch(); const c = await L.ctx(b); const p = await c.newPage();
p.setDefaultTimeout(60000);
await L.retry(() => p.goto(L.BASE + "/#/new", { waitUntil: "networkidle", timeout: 90000 }));
await p.waitForTimeout(1500);
await p.screenshot({ path: L.RAW + "/x-new.png" });
console.log(await p.locator("body").ariaSnapshot());
await b.close();
