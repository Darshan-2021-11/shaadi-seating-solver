// One continuous product shot: real footage in the browser frame, a keyed 2.5D camera,
// cursor + click rings on manifest moments, page-space overlays (glued to the UI) and
// screen-space overlays (reticles, tags) that follow page points through the camera.
// Built on PageCam semantics from video-shotcraft (Apache-2.0, see ATTRIBUTION.md).
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { BrowserStage, Cam, CamKey, camAt, footToWorld, rectToScreen, toScreen, type Remap } from './BrowserFrame';
import { Spotlight, type Spot } from './Spotlight';
import type { Rect } from '../targets';
import { CursorTrack, CursorPlan, type CursorFollow } from './Cursor';
import { C, FONT, alpha, hardShadow } from '../theme';
import { EASE, ramp } from '../lib/motion';
import type { FootageEntry, Manifest } from '../footage';

/** A cursor stop at clip time t (seconds), footage px. `until`: clip second the clicked element leaves. */
export type Tap = { t: number; x: number; y: number; click?: boolean; until?: number };

/** Scene-local frame for clip second t when the clip starts at `trim` s and plays at `rate`. */
export const clipFrame = (t: number, trim: number, rate: number, fps = 30) => Math.round(((t - trim) * fps) / rate);

export const byFile = (manifest: Manifest, name: string): FootageEntry | undefined => manifest.find((e) => e.file.endsWith(name));

export type ShotHelpers = {
  frame: number;
  cam: Cam;
  /** footage point -> screen point */
  pt: (x: number, y: number) => { x: number; y: number };
  /** footage rect (top-left x, y, w, h; e.g. from src/targets.ts) -> screen rect, via the shared rectToScreen */
  box: (r: Rect) => ReturnType<typeof rectToScreen>;
};

export const useShotCam = (keys: CamKey[], entry?: FootageEntry): ShotHelpers => {
  const frame = useCurrentFrame();
  const cam = camAt(keys, frame);
  const pt = (x: number, y: number) => {
    const w = footToWorld(entry, x, y);
    return toScreen(cam, w.x, w.y);
  };
  return { frame, cam, pt, box: (r: Rect) => rectToScreen(cam, entry, r) };
};

export const Shot: React.FC<{
  entry?: FootageEntry;
  trim?: number; // seconds cut from the clip head
  rate?: number;
  keys: CamKey[];
  taps?: Tap[];
  cursorOut?: number; // local frame the cursor fades out
  cursorFollow?: CursorFollow; // cursor rides an overlay's path (drag)
  freezeAt?: number; // local frame to hold
  remap?: Remap; // time remap (speed ramps / holds); replaces trim + rate for the footage and taps
  spots?: Spot[]; // spotlight windows (dim the rest of the frame round measured targets)
  dim?: (frame: number) => number;
  page?: React.ReactNode; // footage-px overlays
  screen?: (h: ShotHelpers) => React.ReactNode;
  placeholder?: string;
}> = ({ entry, trim = 0, rate = 1, keys, taps = [], cursorOut, cursorFollow, freezeAt, remap, spots, dim, page, screen, placeholder }) => {
  const frame = useCurrentFrame();
  const helpers = useShotCam(keys, entry);
  const toF = (t: number) => (remap ? remap.frame(t) : clipFrame(t, trim, rate));
  const stops: CursorPlan[] = taps.map((tp) => ({
    at: toF(tp.t), x: tp.x, y: tp.y, click: tp.click ?? true,
    ringUntil: tp.until !== undefined ? toF(tp.until) : undefined,
  }));
  return (
    <AbsoluteFill>
      <BrowserStage
        entry={entry}
        keys={keys}
        trimBefore={Math.max(0, Math.round(trim * 30))}
        playbackRate={rate}
        freezeAt={freezeAt}
        remap={remap}
        dim={dim ? dim(frame) : 0}
        placeholder={placeholder}
      >
        {page}
      </BrowserStage>
      {spots && spots.length > 0 && <Spotlight spots={spots} box={helpers.box} />}
      {stops.length > 0 && <CursorTrack stops={stops} keys={keys} entry={entry} disappear={cursorOut} follow={cursorFollow} />}
      {screen?.(helpers)}
    </AbsoluteFill>
  );
};

/**
 * Screen-space tag pinned to a page point: a short yellow (or dark) slab with a hard blue
 * shadow (the app's primary-button look) and a leader tick. Text >= 32 px (Q11).
 */
export const PageTag: React.FC<{
  x: number; y: number; // screen px of the anchor
  text: string;
  start: number;
  end?: number;
  side?: 'above' | 'below' | 'left' | 'right';
  tone?: 'yellow' | 'mint' | 'coral' | 'blue' | 'dark';
  size?: number;
  gap?: number;
}> = ({ x, y, text, start, end = 1e9, side = 'above', tone = 'yellow', size = 34, gap = 28 }) => {
  const frame = useCurrentFrame();
  const p = ramp(frame, start, 12, EASE.overshoot);
  const out = ramp(frame, end - 8, 8, EASE.exit);
  if (frame < start || out >= 1) return null;
  const bg = tone === 'yellow' ? C.yellow : tone === 'mint' ? C.mint : tone === 'coral' ? C.coral : tone === 'blue' ? C.blue : C.bg;
  const fg = tone === 'dark' || tone === 'blue' ? C.text : C.onYellow;
  const shadow = tone === 'blue' ? hardShadow(6, 6, C.yellow) : tone === 'dark' ? 'none' : hardShadow(6, 6, tone === 'yellow' ? C.blue : C.bg);
  const tr: Record<string, string> = {
    above: `translate(-50%, calc(-100% - ${gap}px))`,
    below: `translate(-50%, ${gap}px)`,
    left: `translate(calc(-100% - ${gap}px), -50%)`,
    right: `translate(${gap}px, -50%)`,
  };
  const origin: Record<string, string> = { above: '50% 100%', below: '50% 0%', left: '100% 50%', right: '0% 50%' };
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: 0, height: 0, opacity: 1 - out, pointerEvents: 'none' }}>
      <div
        style={{
          position: 'absolute', left: 0, top: 0, transform: `${tr[side]} scale(${Math.max(0, p).toFixed(3)})`, transformOrigin: origin[side],
          background: bg, color: fg, padding: '10px 20px 9px', borderRadius: 12, whiteSpace: 'nowrap',
          border: tone === 'dark' ? `2px solid ${C.border}` : 'none', boxShadow: shadow,
          fontFamily: FONT.family, fontWeight: 900, fontSize: size, letterSpacing: '0.01em', textTransform: 'uppercase', lineHeight: 1.05,
        }}
      >
        {text}
      </div>
      <div style={{ position: 'absolute', left: -7, top: -7, width: 14, height: 14, borderRadius: 7, background: bg, boxShadow: `0 0 0 4px ${alpha(C.bg, 0.8)}`, transform: `scale(${Math.min(1, p * 1.4).toFixed(3)})` }} />
    </div>
  );
};

/**
 * Page-px rounded outline that pulses once and holds (e.g. a broken rule turning red).
 * Takes a measured element rect (footage px, top-left; src/targets.ts) and draws the stroke
 * centred `pad` px outside it on every side, like HighlightRing.
 */
export const PulseOutline: React.FC<{ rect: Rect; start: number; end?: number; color?: string; radius?: number; pad?: number; stroke?: number }> = ({ rect, start, end = 1e9, color = C.coral, radius = 14, pad = 8, stroke = 4 }) => {
  const frame = useCurrentFrame();
  if (frame < start || frame > end) return null;
  const p = ramp(frame, start, 10, EASE.snappy);
  const pulse = Math.max(0, Math.sin(((frame - start) / 30) * Math.PI * 2)) * 0.5;
  const out = ramp(frame, end - 8, 8, EASE.exit);
  const o = pad + stroke / 2; // outer edge of the stroke, from the element edge
  return (
    <div
      style={{
        position: 'absolute', left: rect.x - o, top: rect.y - o, width: rect.w + o * 2, height: rect.h + o * 2, boxSizing: 'border-box',
        borderRadius: radius + o, border: `${stroke}px solid ${color}`, opacity: p * (1 - out), pointerEvents: 'none',
        boxShadow: `0 0 ${(10 + pulse * 22).toFixed(1)}px ${alpha(color, 0.35 + pulse * 0.4)}`,
      }}
    />
  );
};
