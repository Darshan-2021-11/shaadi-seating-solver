// Spotlight: dims the whole frame to ~35 % brightness except a soft-edged cut-out round one or
// more measured targets (src/targets.ts rects, mapped through the shot's camera with the same
// rectToScreen as rings and taps, so the hole tracks every camera move). Fades in / out over
// 8 frames. Render it between the footage and the cursor / screen overlays.
import React from 'react';
import { useCurrentFrame } from 'remotion';
import { EASE, ramp } from '../lib/motion';
import type { Rect } from '../targets';

/** One spotlight window: target rect (footage px), scene-local [from, to) frames. */
export type Spot = { rect: Rect; from: number; to: number; pad?: number; radius?: number };

export const SPOT_DIM = 0.65; // black over the rest of the frame: footage shows at ~35 %
export const SPOT_FADE = 8;

/** Progress 0..1 of a spot at frame f (8 f fade in from `from`, 8 f fade out ending at `to`). */
export const spotP = (s: Spot, f: number) => ramp(f, s.from, SPOT_FADE, EASE.smooth) * (1 - ramp(f, s.to - SPOT_FADE, SPOT_FADE, EASE.smooth));

type ScreenRect = { x: number; y: number; w: number; h: number };

export const Spotlight: React.FC<{ spots: Spot[]; box: (r: Rect) => ScreenRect; dim?: number }> = ({ spots, box, dim = SPOT_DIM }) => {
  const frame = useCurrentFrame();
  const live = spots.map((s) => ({ s, p: spotP(s, frame) })).filter((x) => x.p > 0.001);
  if (live.length === 0) return null;
  const level = Math.max(...live.map((x) => x.p));
  const id = `spot-${frame}`;
  return (
    <svg width={1920} height={1080} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}>
      <defs>
        <filter id={`${id}-f`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation={14} />
        </filter>
        <mask id={`${id}-m`} maskUnits="userSpaceOnUse" x={0} y={0} width={1920} height={1080}>
          <rect x={0} y={0} width={1920} height={1080} fill="#fff" />
          <g filter={`url(#${id}-f)`}>
            {live.map(({ s, p }, i) => {
              const b = box(s.rect);
              const pad = s.pad ?? 26;
              const r = s.radius ?? 18;
              return <rect key={i} x={b.x - pad} y={b.y - pad} width={b.w + pad * 2} height={b.h + pad * 2} rx={r + pad / 2} fill="#000" fillOpacity={Math.min(1, p / Math.max(level, 1e-3))} />;
            })}
          </g>
        </mask>
      </defs>
      <rect x={0} y={0} width={1920} height={1080} fill="#000" opacity={dim * level} mask={`url(#${id}-m)`} />
    </svg>
  );
};
