// Cursor + click ring + highlight ring.
// Ported from video-shotcraft demos/camera/cursor-flyover/CursorFlyover.tsx (Apache-2.0):
// "the cursor is the hand, the camera is the eye" -- the cursor leaves first on a
// slight arc (swift 16f), aims for a beat, presses (3f down to 0.84, overshoot back),
// and every click drops an 80px ring (18f, scale 0.3 -> 1.5, fading). Recoloured to
// the app's yellow. The cursor is drawn in SCREEN space at a constant 44px.
import React from 'react';
import { useCurrentFrame } from 'remotion';
import { C, alpha } from '../theme';
import { EASE, mix, ramp } from '../lib/motion';
import { Cam, camAt, CamKey, footToWorld, toScreen } from './BrowserFrame';
import type { FootageEntry, Moment } from '../footage';
import type { Rect } from '../targets';

export const CursorArrow: React.FC<{ press: number; size?: number }> = ({ press, size = 44 }) => (
  <svg
    viewBox="0 0 24 24" width={size} height={size}
    style={{
      position: 'absolute', left: -3, top: -2, overflow: 'visible',
      filter: 'drop-shadow(0 2px 2px rgba(0,0,0,0.6)) drop-shadow(0 8px 14px rgba(0,0,0,0.45))',
      transform: `scale(${(1 - 0.16 * press).toFixed(3)})`, transformOrigin: '3px 2px',
    }}
  >
    <path d="M4.5 2.5 L4.5 19.2 L8.9 15 L11.9 21.6 L14.9 20.3 L11.9 13.8 L18.2 13.4 Z" fill="#ffffff" stroke="#0a0a0a" strokeWidth={1.6} strokeLinejoin="round" />
  </svg>
);

/** Expanding ring at a click. p in [0,1]. Screen-space centre. */
export const ClickRing: React.FC<{ x: number; y: number; p: number; color?: string; size?: number; fade?: number }> = ({ x, y, p, color = C.yellow, size = 88, fade = 1 }) => (
  <div
    style={{
      position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, borderRadius: size / 2,
      border: `4px solid ${alpha(color, (1 - p) * 0.95)}`, background: alpha(color, (1 - p) * 0.16),
      transform: `scale(${(0.3 + EASE.out(p) * 1.2).toFixed(3)})`, pointerEvents: 'none', opacity: fade,
    }}
  />
);

/**
 * Persistent highlight box around a UI element, drawn in FOOTAGE px (put it inside
 * BrowserStage children, so it rides the same content offset + camera transform as the
 * footage). Prefer `rect` (measured element box, top-left, from src/targets.ts); the legacy
 * x, y (centre) + w, h form is kept for rings that were already tight. A rounded rectangle
 * `pad` px outside the element draws on clockwise in `dur` frames from `start`, then holds;
 * the exit fade runs over the 8 frames AFTER `end`.
 */
export const HighlightRing: React.FC<{
  rect?: Rect;
  x?: number; y?: number; w?: number; h?: number; start: number; end?: number;
  radius?: number; color?: string; stroke?: number; dur?: number;
  /** px between the element edge and the stroke centre; {x, y} when the neighbours are closer on one axis */
  pad?: number | { x: number; y: number };
}> = ({ rect, start, end = 1e9, radius = 10, color = C.yellow, stroke = 5, dur = 14, pad = 8, ...c }) => {
  const frame = useCurrentFrame();
  const w = rect ? rect.w : c.w ?? 0;
  const h = rect ? rect.h : c.h ?? 0;
  const x = rect ? rect.x + rect.w / 2 : c.x ?? 0;
  const y = rect ? rect.y + rect.h / 2 : c.y ?? 0;
  const p = ramp(frame, start, dur, EASE.snappy);
  const out = ramp(frame, end, 8, EASE.exit);
  if (p <= 0 || out >= 1) return null;
  const px = typeof pad === 'number' ? pad : pad.x;
  const py = typeof pad === 'number' ? pad : pad.y;
  const W = w + px * 2, H = h + py * 2;
  const r = Math.min(radius + Math.min(px, py), W / 2, H / 2);
  const perim = 2 * (W + H - 4 * r) + 2 * Math.PI * r;
  return (
    <svg
      width={W + stroke * 2} height={H + stroke * 2}
      style={{ position: 'absolute', left: x - W / 2 - stroke, top: y - H / 2 - stroke, overflow: 'visible', opacity: 1 - out, pointerEvents: 'none' }}
    >
      <rect
        x={stroke} y={stroke} width={W} height={H} rx={r} ry={r} fill="none" stroke={color} strokeWidth={stroke}
        strokeDasharray={perim} strokeDashoffset={perim * (1 - p)} strokeLinecap="round"
        style={{ filter: `drop-shadow(0 0 10px ${alpha(color, 0.45)})` }}
      />
    </svg>
  );
};

export type CursorPlan = {
  /** scene-local frame at which each moment happens */
  at: number;
  x: number; // footage px
  y: number;
  click?: boolean;
  /** scene-local frame the clicked element leaves (dropdown closes, page changes): the click ring fades out over 5 f from here */
  ringUntil?: number;
};

/** Convert manifest moments into scene-local cursor stops. clipStart = scene frame the clip starts playing; trim = seconds trimmed from the clip head. */
export const stopsFromMoments = (moments: Moment[], clipStart: number, trim = 0, fps = 30, filter?: (m: Moment) => boolean): CursorPlan[] =>
  moments
    .filter((m) => (filter ? filter(m) : true))
    .map((m) => ({ at: Math.round(clipStart + (m.t - trim) * fps), x: m.x, y: m.y, click: isClick(m.label) }));

/** Labels that mean "the cursor pressed here". Capture convention: prefix "click:" to force, "show:" to suppress. */
export const CLICK_RE = /^click|(^|[-_: ])(new|create|save|solve|find|pin|add|upload|drag|drop|share|print|download|toggle|press|button|submit|open|recalc|keep|apply|confirm|warm|draughty|accessible|stepper|plus|minus)([-_: ]|$)/i;
export const isClick = (label: string) => !/^(show|type|hover|move|scroll)/i.test(label) && CLICK_RE.test(label);

const TRAVEL = 16; // cursor travel frames
const LEAD = 6; // arrive this many frames before the press

/** Cursor position (world px) at scene frame f. */
const cursorWorld = (stops: CursorPlan[], entry: FootageEntry | undefined, f: number) => {
  const first = footToWorld(entry, stops[0].x, stops[0].y);
  let x = first.x + 220, y = first.y + 160; // enters from lower right of the first target
  for (const s of stops) {
    const to = footToWorld(entry, s.x, s.y);
    const u = ramp(f, s.at - LEAD - TRAVEL, TRAVEL, EASE.swift);
    if (u <= 0) break;
    const dx = to.x - x, dy = to.y - y;
    const len = Math.max(1, Math.hypot(dx, dy));
    const bow = Math.sin(Math.PI * u) * Math.min(90, len * 0.12);
    const nx = mix(x, to.x, u) + (-dy / len) * bow;
    const ny = mix(y, to.y, u) + (dx / len) * bow;
    x = nx; y = ny;
  }
  return { x, y };
};

/**
 * Cursor hand-off to an overlay that moves on its own path (e.g. a dragged chip): between
 * `from` and `to` (scene frames) the cursor tip blends onto `at(frame)` (footage px, the same
 * point the overlay draws its grab point at), easing in/out over `blend` frames, so the tip
 * stays glued to the thing it carries instead of interpolating between taps.
 */
export type CursorFollow = { from: number; to: number; at: (f: number) => { x: number; y: number }; blend?: number };

/** Screen-space cursor that follows `stops` under camera `keys`. Render as a sibling ABOVE BrowserStage. */
export const CursorTrack: React.FC<{
  stops: CursorPlan[];
  keys: CamKey[];
  entry?: FootageEntry;
  appear?: number; // frame the cursor fades in
  disappear?: number;
  follow?: CursorFollow;
}> = ({ stops, keys, entry, appear, disappear = 1e9, follow }) => {
  const frame = useCurrentFrame();
  if (stops.length === 0) return null;
  const cam: Cam = camAt(keys, frame);
  // blend a world point onto the followed overlay's point at frame f
  const onFollow = (p: { x: number; y: number }, f: number) => {
    if (!follow) return p;
    const b = follow.blend ?? 6;
    const k = ramp(f, follow.from, b, EASE.smooth) * (1 - ramp(f, follow.to - b, b, EASE.smooth));
    if (k <= 0) return p;
    const fp = follow.at(f);
    const fw = footToWorld(entry, fp.x, fp.y);
    return { x: mix(p.x, fw.x, k), y: mix(p.y, fw.y, k) };
  };
  const w = onFollow(cursorWorld(stops, entry, frame), frame);
  const p = toScreen(cam, w.x, w.y);
  const a0 = appear ?? stops[0].at - LEAD - TRAVEL - 8;
  const vis = ramp(frame, a0, 8, EASE.out) * (1 - ramp(frame, disappear, 8, EASE.out));
  let press = 0;
  let ring = -1;
  let ringAt = p;
  let ringCut = 1;
  for (const s of stops) {
    if (!s.click) continue;
    const pf = frame - s.at;
    if (pf > -2 && pf < 8) press = Math.max(press, pf < 1 ? ramp(pf, -2, 3, EASE.swift) : 1 - ramp(pf, 1, 6, EASE.overshoot));
    const cut = s.ringUntil !== undefined ? 1 - ramp(frame, s.ringUntil, 5, EASE.out) : 1;
    if (pf >= 0 && pf < 18 && cut > 0) {
      ring = pf / 18;
      ringCut = cut;
      const ws = onFollow(footToWorld(entry, s.x, s.y), s.at); // a grab rings where the tip pressed
      ringAt = toScreen(cam, ws.x, ws.y);
    }
  }
  if (vis <= 0) return null;
  return (
    <>
      {ring >= 0 && <ClickRing x={ringAt.x} y={ringAt.y} p={ring} fade={ringCut} />}
      <div style={{ position: 'absolute', left: p.x, top: p.y, opacity: vis, pointerEvents: 'none' }}>
        <CursorArrow press={press} />
      </div>
    </>
  );
};
