import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
export const BASE = "https://main.d173emqz87pvbh.amplifyapp.com";
export const ROOT = path.resolve(new URL("..", import.meta.url).pathname);
export const FOOT = path.join(ROOT, "public/footage");
export const RAW = path.join(ROOT, "capture/raw");
export const STATE = path.join(ROOT, "capture/state.json");
export const FIX = path.resolve(ROOT, "../demo/fixtures");
fs.mkdirSync(FOOT, { recursive: true }); fs.mkdirSync(RAW, { recursive: true });
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function launch() {
  return chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--force-device-scale-factor=1"] });
}
export function loadState() { try { return JSON.parse(fs.readFileSync(STATE, "utf8")); } catch { return {}; } }
export function saveState(s) { fs.writeFileSync(STATE, JSON.stringify(s, null, 1)); }
// context with storage persisted in STATE-file (localStorage kept via storageState)
export const SS = path.join(ROOT, "capture/storage.json");
export async function ctx(browser, { video = false, dsf = 1, fresh = false } = {}) {
  const opts = { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: dsf, acceptDownloads: true };
  if (!fresh && fs.existsSync(SS)) opts.storageState = SS;
  if (video) opts.recordVideo = { dir: RAW, size: { width: 1920, height: 1080 } };
  return browser.newContext(opts);
}
export async function save(c) { await c.storageState({ path: SS }); }
export async function retry(fn, n = 5) { let e; for (let i = 0; i < n; i++) { try { return await fn(); } catch (x) { e = x; await sleep(2000); } } throw e; }
// visible cursor overlay is added in Remotion; we only track coordinates
export class Rec {
  constructor(page) { this.page = page; this.created = Date.now(); this.t0 = Date.now(); this.moments = []; this.mx = 960; this.my = 540; }
  start() { this.t0 = Date.now(); }
  t() { return (Date.now() - this.t0) / 1000; }
  async mark(label, loc) {
    let x = this.mx, y = this.my;
    if (loc) { const b = await loc.boundingBox(); if (b) { x = Math.round(b.x + b.width / 2); y = Math.round(b.y + b.height / 2); } }
    this.moments.push({ t: +this.t().toFixed(2), label, x, y });
  }
  async move(loc, steps = 30) {
    await loc.scrollIntoViewIfNeeded();
    const b = await loc.boundingBox();
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    await this.page.mouse.move(x, y, { steps }); this.mx = Math.round(x); this.my = Math.round(y);
    await sleep(250);
  }
  async click(loc, label) { await this.move(loc); await this.mark(label || "click", loc); await loc.click(); await sleep(800); }
  async type(loc, text, label) { await this.move(loc); await loc.click(); await this.mark(label || "type", loc); await loc.pressSequentially(text, { delay: 60 }); await sleep(700); }
}
export async function finish(page, c, rec, name, scene) {
  const v = page.video(); await page.close(); const p = await v.path(); await c.close();
  const out = path.join(FOOT, name + ".mp4");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", String(Math.max(0, (rec.t0 - rec.created) / 1000 - 0.15)), "-i", p, "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p", "-r", "30", "-movflags", "+faststart", out]);
  const dur = +execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out]).toString().trim();
  rec.moments.forEach((m) => (m.t = +(m.t + 0.15).toFixed(2)));
  const entry = { file: `footage/${name}.mp4`, scene, kind: "video", width: 1920, height: 1080, durationSec: +dur.toFixed(2), moments: rec.moments };
  fs.writeFileSync(path.join(RAW, name + ".json"), JSON.stringify(entry, null, 1));
  console.log("video", name, dur);
  return entry;
}
export async function still(page, name, scene, moments = []) {
  await page.evaluate(() => document.fonts.ready); await sleep(700);
  const p = path.join(FOOT, name + ".png");
  await page.screenshot({ path: p });
  fs.writeFileSync(path.join(RAW, name + ".json"), JSON.stringify({ file: `footage/${name}.png`, scene, kind: "still", width: 1920, height: 1080, durationSec: 0, dsf: 1, moments }, null, 1));
}
export async function smoothScroll(page, dy, steps = 20) { for (let i = 0; i < steps; i++) { await page.mouse.wheel(0, dy / steps); await sleep(30); } await sleep(500); }
