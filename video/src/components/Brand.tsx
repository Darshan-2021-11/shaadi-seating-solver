// Brand pieces lifted from the app itself: the yellow square bullet used before
// every section heading, the row of yellow dashes under the home-page title, and
// the uppercase Archivo 900 wordmark.
import React from 'react';
import { useCurrentFrame } from 'remotion';
import { C, FONT } from '../theme';
import { EASE, ramp } from '../lib/motion';

export const YellowSquare: React.FC<{ size?: number; color?: string; style?: React.CSSProperties }> = ({ size = 20, color = C.yellow, style }) => (
  <span style={{ display: 'inline-block', width: size, height: size, borderRadius: Math.max(2, size * 0.18), background: color, flex: 'none', ...style }} />
);

/** The four yellow dashes from the home page. `start` = frame the first dash begins growing. */
export const DashRow: React.FC<{
  start?: number;
  count?: number;
  w?: number;
  h?: number;
  gap?: number;
  color?: string;
  stagger?: number;
}> = ({ start = 0, count = 4, w = 48, h = 22, gap = 24, color = C.yellow, stagger = 3 }) => {
  const frame = useCurrentFrame();
  return (
    <div style={{ display: 'flex', gap }}>
      {Array.from({ length: count }).map((_, i) => {
        const p = ramp(frame, start + i * stagger, 12, EASE.snappy);
        return (
          <div key={i} style={{ width: w, height: h, overflow: 'hidden' }}>
            <div style={{ width: w, height: h, background: color, transform: `scaleX(${p})`, transformOrigin: '0 50%' }} />
          </div>
        );
      })}
    </div>
  );
};

/** Static wordmark lockup: yellow square + SHAADI SEATING SOLVER. */
export const Wordmark: React.FC<{ size?: number; color?: string }> = ({ size = 40, color = C.text }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: size * 0.4 }}>
    <YellowSquare size={size * 0.62} />
    <div style={{ fontFamily: FONT.family, fontWeight: 900, fontSize: size, letterSpacing: '-0.01em', lineHeight: 1, color, textTransform: 'uppercase' }}>
      Shaadi Seating Solver
    </div>
  </div>
);
