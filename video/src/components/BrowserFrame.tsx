// Browser window + 2.5D camera over real app footage.
// Camera math ported from video-shotcraft assets/lib/PageCam.tsx (Apache-2.0):
// (cx, cy) is the WORLD point placed at screen centre, zoom is world->screen scale.
// World space = the browser window at native footage scale: 1920 px wide content,
// with the chrome bar on top (CHROME_H). Overlays (cursor, rings) are positioned in
// world/footage px so they stay glued to the UI while the camera moves.
import React from 'react';
import { AbsoluteFill, Freeze, Img, OffthreadVideo, staticFile, useCurrentFrame } from 'remotion';
import { C, FONT, LIVE_URL, alpha } from '../theme';
import { EASE, mix } from '../lib/motion';
import type { FootageEntry } from '../footage';

export const WORLD_W = 1920;
export const CHROME_H = 72;

export type CamKey = {
  frame: number; // scene-local frame
  cx: number; // world px
  cy: number;
  zoom: number;
  rotX?: number; // deg, top leans away (tilt-reveal)
  y?: number; // extra screen-space y offset (slide up from below)
  ease?: (t: number) => number; // easing of the move that ARRIVES at this key
  /** window height (world px). When both keys of a move carry it, the camera is clamped every
   *  frame so the window either covers the frame (no edge inside it) or sits wholly inside it. */
  safe?: number;
};

export type Cam = { cx: number; cy: number; zoom: number; rotX: number; y: number };

/** Piecewise camera between keys; each segment eased with `ease` (decisive start, soft landing). */
export const camAt = (keys: CamKey[], f: number, ease: (t: number) => number = EASE.cam): Cam => {
  if (keys.length === 0) return { cx: WORLD_W / 2, cy: (CHROME_H + 1080) / 2, zoom: 0.8, rotX: 0, y: 0 };
  let a = keys[0], b = keys[keys.length - 1];
  if (f <= keys[0].frame) b = a;
  else if (f >= b.frame) a = b;
  else
    for (let i = 0; i < keys.length - 1; i++) {
      if (f >= keys[i].frame && f <= keys[i + 1].frame) { a = keys[i]; b = keys[i + 1]; break; }
    }
  const t = a === b ? 1 : (b.ease ?? ease)((f - a.frame) / Math.max(1e-6, b.frame - a.frame));
  const cam = {
    cx: mix(a.cx, b.cx, t),
    cy: mix(a.cy, b.cy, t),
    zoom: Math.exp(mix(Math.log(a.zoom), Math.log(b.zoom), t)), // log-space: perceptually even push-in
    rotX: mix(a.rotX ?? 0, b.rotX ?? 0, t),
    y: mix(a.y ?? 0, b.y ?? 0, t),
  };
  if (a.safe !== undefined && b.safe !== undefined) return clampCam(cam, Math.max(a.safe, b.safe));
  return cam;
};

const SAFE_INSET = 4; // px of window border kept out of the frame when the window covers it

/** Clamp a camera so the window (WORLD_W x winH) either covers the whole frame (zoomed in: no
 *  window edge or rounded corner inside the frame) or lies wholly inside it (wide). The bound is
 *  continuous in zoom, so pushes between the two states never jump. */
export const clampCam = <T extends { cx: number; cy: number; zoom: number }>(cam: T, winH: number): T => {
  const z = cam.zoom;
  const ax = SAFE_INSET + 960 / z, bx = WORLD_W - SAFE_INSET - 960 / z;
  const ay = SAFE_INSET + 540 / z, by = winH - SAFE_INSET - 540 / z;
  const cx = Math.min(Math.max(cam.cx, Math.min(ax, bx)), Math.max(ax, bx));
  const cy = Math.min(Math.max(cam.cy, Math.min(ay, by)), Math.max(ay, by));
  return { ...cam, cx, cy };
};

/** One camera style for the product scenes: every key is clamped (see clampCam) and tagged so the
 *  moves between keys stay clamped too. Drift: a hold (two keys with the same framing) gets a slow
 *  push of `drift` so static holds never sit dead still. */
export const safeKeys = (keys: CamKey[], entry?: { width: number; height: number }, drift = 1.025): CamKey[] => {
  const winH = CHROME_H + Math.min(contentHeight(entry), 1080 * 3);
  return keys.map((k, i) => {
    const prev = keys[i - 1];
    const isHold = prev && prev.cx === k.cx && prev.cy === k.cy && prev.zoom === k.zoom && k.frame - prev.frame >= 20;
    const zoom = isHold ? k.zoom * drift : k.zoom;
    return clampCam({ ...k, zoom, safe: winH }, winH);
  });
};

/** World -> screen (valid when rotX is ~0, which is true whenever the cursor is visible). */
export const toScreen = (cam: Cam, wx: number, wy: number) => ({
  x: 960 + (wx - cam.cx) * cam.zoom,
  y: 540 + (wy - cam.cy) * cam.zoom + cam.y,
});

/**
 * Piecewise-linear time remap: scene-local frame <-> clip second. Built from a start second
 * and a list of [clip second reached, playback rate] runs; rate 0 is a hold of n frames
 * (pass [frames, 0]). Past the last run the clip holds its last frame.
 */
export type Remap = { clip: (frame: number) => number; frame: (t: number) => number; points: [number, number][] };
export const speedRamp = (start: number, runs: [number, number][]): Remap => {
  const pts: [number, number][] = [[0, start]];
  let f = 0, t = start;
  for (const [v, rate] of runs) {
    if (rate === 0) f += v; // hold v frames
    else { f += ((v - t) * 30) / rate; t = v; }
    pts.push([f, t]);
  }
  const clip = (fr: number) => {
    if (fr <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) {
      const [f1, t1] = pts[i], [f0, t0] = pts[i - 1];
      if (fr <= f1) return f1 === f0 ? t1 : t0 + ((fr - f0) / (f1 - f0)) * (t1 - t0);
    }
    return pts[pts.length - 1][1];
  };
  const frame = (tt: number) => {
    if (tt <= pts[0][1]) return Math.round(pts[0][0] - ((pts[0][1] - tt) * 30));
    for (let i = 1; i < pts.length; i++) {
      const [f1, t1] = pts[i], [f0, t0] = pts[i - 1];
      if (tt <= t1 && t1 > t0) return Math.round(f0 + ((tt - t0) / (t1 - t0)) * (f1 - f0));
    }
    const [fl, tl] = pts[pts.length - 1];
    return Math.round(fl + (tt - tl) * 30);
  };
  return { clip, frame, points: pts };
};

/** Footage px -> world px. */
export const footToWorld = (entry: { width: number } | undefined, x: number, y: number) => {
  const s = entry ? WORLD_W / entry.width : 1;
  return { x: x * s, y: CHROME_H + y * s };
};

/** Footage-px rect -> screen rect under camera `cam` (one mapping for rings, boxes, reticles). */
export const rectToScreen = (cam: Cam, entry: { width: number } | undefined, r: { x: number; y: number; w: number; h: number }) => {
  const a = footToWorld(entry, r.x, r.y);
  const b = footToWorld(entry, r.x + r.w, r.y + r.h);
  const p = toScreen(cam, a.x, a.y);
  const q = toScreen(cam, b.x, b.y);
  return { x: p.x, y: p.y, w: q.x - p.x, h: q.y - p.y, cx: (p.x + q.x) / 2, cy: (p.y + q.y) / 2 };
};

export const contentHeight = (entry?: { width: number; height: number }) => (entry ? (WORLD_W * entry.height) / entry.width : 1080);

/** Camera key that frames the whole window with a margin. */
export const wideKey = (frame: number, entry?: { width: number; height: number }, zoom = 0.84): CamKey => ({
  frame,
  cx: WORLD_W / 2,
  cy: (CHROME_H + Math.min(1080, contentHeight(entry))) / 2,
  zoom,
});

/** Camera key that puts footage point (x, y) at screen point (sx, sy), clamped so the
 *  window edges stay outside the frame. */
export const focusAt = (frame: number, entry: { width: number; height: number } | undefined, x: number, y: number, zoom = 1.3, sx = 960, sy = 430): CamKey => {
  const w = footToWorld(entry, x, y);
  const halfW = 960 / zoom, halfH = 540 / zoom;
  const h = CHROME_H + Math.min(contentHeight(entry), 1080 * 3);
  let cx = w.x + (960 - sx) / zoom;
  let cy = w.y + (540 - sy) / zoom;
  if (halfW * 2 < WORLD_W + 80) cx = Math.min(Math.max(cx, halfW - 40), WORLD_W - halfW + 40);
  else cx = WORLD_W / 2;
  if (halfH * 2 < h + 60) cy = Math.min(Math.max(cy, halfH - 20), h - halfH + 40);
  return { frame, cx, cy, zoom };
};

/** Camera key centred on a footage point. */
export const focusKey = (frame: number, entry: FootageEntry | undefined, x: number, y: number, zoom = 1.35, screenY = 430): CamKey => {
  // screenY: where the target lands on screen; default sits above the lower-third caption
  const w0 = footToWorld(entry, x, y);
  const w = { x: w0.x, y: w0.y + (540 - screenY) / zoom };
  // keep the window edges from entering the frame when zoomed in
  const halfW = 960 / zoom, halfH = 540 / zoom;
  const h = CHROME_H + contentHeight(entry);
  const cx = Math.min(Math.max(w.x, halfW - 40), WORLD_W - halfW + 40);
  const cy = Math.min(Math.max(w.y, halfH - 20), h - halfH + 40);
  return { frame, cx, cy, zoom };
};

const Chrome: React.FC<{ url: string }> = ({ url }) => (
  <div
    style={{
      position: 'absolute', left: 0, top: 0, width: WORLD_W, height: CHROME_H,
      background: C.card, borderBottom: `2px solid ${C.border}`,
      display: 'flex', alignItems: 'center', padding: '0 28px', boxSizing: 'border-box', gap: 14,
    }}
  >
    {[0, 1, 2].map((i) => (
      <span key={i} style={{ width: 16, height: 16, borderRadius: 8, background: i === 0 ? C.borderStrong : C.border }} />
    ))}
    <div
      style={{
        marginLeft: 28, height: 44, flex: '0 1 980px', borderRadius: 22, background: C.bg, border: `2px solid ${C.border}`,
        display: 'flex', alignItems: 'center', gap: 14, padding: '0 22px', boxSizing: 'border-box',
        fontFamily: FONT.family, fontSize: 22, fontWeight: 600, color: C.muted, letterSpacing: '0.01em',
      }}
    >
      <span style={{ width: 12, height: 12, borderRadius: 2, background: C.yellow }} />
      {url}
    </div>
  </div>
);

/** Video or still from the manifest, scaled to WORLD_W wide.
 *  Video uses OffthreadVideo (frame-exact extraction): clip second = trimBefore/30 + frame*rate/30.
 *  `freezeAt` (sequence-local frame) holds that frame from then on (speed-ramp-freeze). */
export const FootageMedia: React.FC<{ entry: FootageEntry; trimBefore?: number; playbackRate?: number; freezeAt?: number; remap?: Remap }> = ({ entry, trimBefore = 0, playbackRate = 1, freezeAt, remap }) => {
  const frame = useCurrentFrame();
  const h = contentHeight(entry);
  const style: React.CSSProperties = { position: 'absolute', left: 0, top: 0, width: WORLD_W, height: h, display: 'block' };
  if (entry.kind === 'still') return <Img src={staticFile(entry.file)} style={style} />;
  if (remap) {
    // time-remapped clip: every output frame shows the clip frame remap.clip(frame) (speed ramps, holds)
    const cf = Math.max(0, Math.round(remap.clip(frame) * 30));
    return (
      <Freeze frame={cf}>
        <OffthreadVideo src={staticFile(entry.file)} muted style={style} />
      </Freeze>
    );
  }
  const video = <OffthreadVideo src={staticFile(entry.file)} muted trimBefore={trimBefore} playbackRate={playbackRate} style={style} />;
  if (freezeAt !== undefined && frame >= freezeAt) return <Freeze frame={freezeAt}>{video}</Freeze>;
  return video;
};

/** A neutral stand-in so every scene renders before its footage exists. */
export const FootagePlaceholder: React.FC<{ label: string; note?: string }> = ({ label, note }) => (
  <div
    style={{
      position: 'absolute', left: 0, top: 0, width: WORLD_W, height: 1080, background: C.bg,
      backgroundImage: `repeating-linear-gradient(135deg, ${C.card} 0 28px, ${C.bg} 28px 56px)`,
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18,
      fontFamily: FONT.family, color: C.muted,
    }}
  >
    <div style={{ fontSize: 64, fontWeight: 900, color: C.text, textTransform: 'uppercase' }}>{label}</div>
    {note && <div style={{ fontSize: 32, fontWeight: 600 }}>{note}</div>}
  </div>
);

/**
 * The browser window in world space, filmed by the camera.
 * `children` render inside the content area in FOOTAGE px (same space as manifest moments).
 * `screen` renders in screen space above everything (cursor, captions are siblings instead).
 */
export const BrowserStage: React.FC<{
  entry?: FootageEntry;
  keys: CamKey[];
  url?: string;
  trimBefore?: number;
  playbackRate?: number;
  placeholder?: string;
  freezeAt?: number;
  remap?: Remap;
  dim?: number; // 0..1 darkens the page (focus on overlays)
  children?: React.ReactNode;
}> = ({ entry, keys, url = LIVE_URL, trimBefore, playbackRate = 1, placeholder = 'Awaiting footage', freezeAt, remap, dim = 0, children }) => {
  const frame = useCurrentFrame();
  const cam = camAt(keys, frame);
  const h = contentHeight(entry);
  const s = entry ? WORLD_W / entry.width : 1;
  const winH = CHROME_H + Math.min(h, 1080 * 3);
  return (
    <AbsoluteFill style={{ overflow: 'hidden', perspective: 2200, perspectiveOrigin: '960px 540px' }}>
      <div
        style={{
          position: 'absolute', left: 0, top: 0, width: WORLD_W, height: winH,
          transformOrigin: `${cam.cx}px ${cam.cy}px`,
          transform: `translate(${960 - cam.cx}px, ${540 - cam.cy + cam.y}px) scale(${cam.zoom}) rotateX(${cam.rotX}deg)`,
        }}
      >
        {/* contact shadow + window */}
        <div
          style={{
            position: 'absolute', inset: 0, borderRadius: 28, background: C.bg, overflow: 'hidden',
            border: `2px solid ${C.border}`,
            boxShadow: `0 40px 120px rgba(0,0,0,0.75), 0 0 0 1px ${alpha('#ffffff', 0.04)}`,
          }}
        >
          <Chrome url={url} />
          <div style={{ position: 'absolute', left: 0, top: CHROME_H, width: WORLD_W, height: winH - CHROME_H, overflow: 'hidden' }}>
            {entry ? <FootageMedia entry={entry} trimBefore={trimBefore} playbackRate={playbackRate} freezeAt={freezeAt} remap={remap} /> : <FootagePlaceholder label={placeholder} note="footage/manifest.json has no entry for this scene yet" />}
            {dim > 0 && <div style={{ position: 'absolute', inset: 0, background: `rgba(10,10,10,${dim.toFixed(3)})` }} />}
            {/* overlays in footage px */}
            <div style={{ position: 'absolute', left: 0, top: 0, width: entry?.width ?? WORLD_W, height: entry?.height ?? 1080, transform: `scale(${s})`, transformOrigin: '0 0' }}>
              {children}
            </div>
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
