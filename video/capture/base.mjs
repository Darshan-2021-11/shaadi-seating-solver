import * as L from "./lib.mjs";
import { sleep } from "./lib.mjs";
export const which = process.argv.slice(2);
export const b = await L.launch();
export const st = L.loadState();

export async function begin(name, opts = {}) {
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


export const hall = async (page) => {};
