// Kinetic type. RiseText is ported from video-shotcraft
// demos/typography/type-assembly-moves/SplitTextStagger.tsx (Apache-2.0):
// each unit sits in an overflow-hidden box and rises from 115% to a -10% overshoot
// (out-cubic, 14f) then settles to 0 (out-quad, 6f), with y-motion blur while fast.
// Re-skinned to Archivo 800/900 uppercase.
import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import { C, FONT } from '../theme';

const RISE = 14;
const SETTLE = 6;
const OVERSHOOT = -10;

const unitY = (f: number, t0: number) => {
  if (f < t0 + RISE)
    return interpolate(f, [t0, t0 + RISE], [115, OVERSHOOT], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  return interpolate(f, [t0 + RISE, t0 + RISE + SETTLE], [OVERSHOOT, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.quad) });
};

/** Exit: units drop out of their boxes (ease-in), staggered. */
const unitExitY = (f: number, t0: number) =>
  interpolate(f, [t0, t0 + 10], [0, -115], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.in(Easing.cubic) });

export type RiseTextProps = {
  text: string;
  start: number;
  size: number;
  weight?: number;
  color?: string;
  by?: 'char' | 'word';
  stagger?: number;
  exitAt?: number; // frame to start exiting (optional)
  exitStagger?: number;
  uppercase?: boolean;
  tracking?: string;
  style?: React.CSSProperties;
  /** per-unit colour override, by unit index */
  colorAt?: (i: number, unit: string) => string | undefined;
};

export const RiseText: React.FC<RiseTextProps> = ({
  text, start, size, weight = 900, color = C.text, by = 'char', stagger, exitAt, exitStagger = 1,
  uppercase = true, tracking = '-0.02em', style, colorAt,
}) => {
  const frame = useCurrentFrame();
  const units = by === 'char' ? text.split('') : text.split(/(\s+)/).filter((u) => u.length > 0);
  const st = stagger ?? (by === 'char' ? 2 : 4);
  const lineH = 1.02;
  let idx = 0;
  return (
    <div style={{ display: 'flex', flexWrap: 'nowrap', alignItems: 'flex-end', ...style }}>
      {units.map((u, i) => {
        const isSpace = /^\s+$/.test(u);
        if (isSpace) return <span key={i} style={{ display: 'inline-block', width: size * 0.26 }} />;
        const k = idx++;
        const t0 = start + k * st;
        let y = unitY(frame, t0);
        if (exitAt !== undefined && frame >= exitAt) y = unitExitY(frame, exitAt + k * exitStagger);
        const vy = Math.abs(unitY(frame + 0.5, t0) - unitY(frame - 0.5, t0)) * size * lineH * 0.01;
        const blur = exitAt !== undefined && frame >= exitAt ? 0 : Math.min(10, vy * 0.32);
        return (
          <div key={i} style={{ overflow: 'hidden', height: size * 1.22, display: 'flex', alignItems: 'flex-end', paddingRight: by === 'char' ? 0 : 0 }}>
            <span
              style={{
                display: 'inline-block', fontFamily: FONT.family, fontWeight: weight, fontSize: size, lineHeight: lineH,
                color: colorAt?.(k, u) ?? color, letterSpacing: tracking, whiteSpace: 'pre',
                textTransform: uppercase ? 'uppercase' : 'none',
                transform: `translateY(${y.toFixed(3)}%)`,
                filter: blur > 0.6 ? `blur(${(blur * 0.35).toFixed(2)}px)` : undefined,
              }}
            >
              {u}
            </span>
          </div>
        );
      })}
    </div>
  );
};

/** Number of animated units, for timing math. */
export const unitCount = (text: string, by: 'char' | 'word' = 'char') =>
  by === 'char' ? text.replace(/\s+/g, '').length : text.split(/\s+/).filter(Boolean).length;
