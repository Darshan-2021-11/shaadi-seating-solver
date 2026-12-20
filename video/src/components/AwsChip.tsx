// Small AWS service tag used in the product scenes: one size, one place (top right inside the
// 5 % title-safe area, level with the step tracker), so it reads as a consistent annotation.
import React from 'react';
import { useCurrentFrame } from 'remotion';
import { C, FONT, alpha } from '../theme';
import { EASE, ramp } from '../lib/motion';

export const AwsChip: React.FC<{ text: string; start: number; end: number; right?: number; top?: number }> = ({ text, start, end, right = 96, top = 60 }) => {
  const frame = useCurrentFrame();
  if (frame < start || frame > end) return null;
  const inP = ramp(frame, start, 12, EASE.snappy);
  const outP = ramp(frame, end - 10, 10, EASE.exit);
  return (
    <div
      style={{
        position: 'absolute', right, top, opacity: inP * (1 - outP), transform: `translateX(${(1 - inP) * 24}px)`, pointerEvents: 'none',
        display: 'flex', alignItems: 'center', gap: 10, padding: '8px 14px 7px 10px', borderRadius: 10,
        background: alpha(C.bg, 0.92), border: `2px solid ${C.blueEdge}`, boxShadow: '0 12px 30px rgba(0,0,0,0.55)',
        fontFamily: FONT.family, fontWeight: 800, fontSize: 26, lineHeight: 1, letterSpacing: '0.04em', textTransform: 'uppercase', color: C.text, whiteSpace: 'nowrap',
      }}
    >
      <span style={{ fontFamily: FONT.family, fontWeight: 900, fontSize: 18, color: C.onYellow, background: C.yellow, borderRadius: 5, padding: '4px 6px 3px' }}>AWS</span>
      {text}
    </div>
  );
};
