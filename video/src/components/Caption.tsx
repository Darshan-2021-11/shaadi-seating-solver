// Kinetic lower-third. Structure borrowed from video-shotcraft assets/lib/Caption.tsx
// (Apache-2.0) but rebuilt to pass aesthetic rule Q11 (>= 56px narration captions):
//   eyebrow row: yellow square + scene label (32px, 800, tracked caps, muted)
//   slab: the app's primary button look -- yellow block, #0a0a0a text, hard blue
//         offset shadow -- wipes in from the left (14f snappy), words rise inside it.
//   exit: slab wipes out to the right over the last 10 frames.
import React from 'react';
import { useCurrentFrame } from 'remotion';
import { C, FONT, TYPE, hardShadow } from '../theme';
import { EASE, ramp } from '../lib/motion';
import { RiseText } from './Type';
import { YellowSquare } from './Brand';

export const Caption: React.FC<{
  text: string;
  start: number; // scene-local frame
  end: number; // scene-local frame the caption is gone
  eyebrow?: string;
  tone?: 'yellow' | 'dark';
  x?: number;
  bottom?: number;
  top?: number; // place the caption block from the top instead (scenes whose action sits low)
  right?: number; // anchor to the right edge instead of `x` (scenes whose action sits lower-left)
  size?: number;
}> = ({ text, start, end, eyebrow, tone = 'yellow', x = 96, bottom = 72, top, right, size = TYPE.caption }) => {
  const frame = useCurrentFrame();
  if (frame < start - 1 || frame > end + 1) return null;
  const inP = ramp(frame, start, 14, EASE.snappy);
  const outP = ramp(frame, end - 10, 10, EASE.exit);
  const yellow = tone === 'yellow';
  const eyeP = ramp(frame, start - 4, 12, EASE.out) * (1 - outP);
  return (
    <div style={{ position: 'absolute', ...(right !== undefined ? { right } : { left: x }), ...(top !== undefined ? { top } : { bottom }), maxWidth: 1150, display: 'flex', flexDirection: 'column', alignItems: right !== undefined ? 'flex-end' : 'flex-start', gap: 12, pointerEvents: 'none' }}>
      {eyebrow && (
        <div
          style={{
            display: 'flex', alignItems: 'center', gap: 14, opacity: eyeP, transform: `translateY(${(1 - eyeP) * 10}px)`,
            fontFamily: FONT.family, fontWeight: 800, fontSize: 26, letterSpacing: '0.1em', textTransform: 'uppercase',
            color: C.text, background: C.bg, border: `2px solid ${C.border}`, borderRadius: 10, padding: '8px 16px 7px 12px',
          }}
        >
          <YellowSquare size={18} />
          {eyebrow}
        </div>
      )}
      <div
        style={{
          position: 'relative', padding: '14px 26px 12px', borderRadius: 14,
          // right inset reaches -12px at rest so the hard offset shadow is not clipped
          clipPath: `inset(-20px calc(${((1 - inP) * 100).toFixed(2)}% + ${((1 - inP) * 12 - 12).toFixed(2)}px) -20px ${(outP * 100).toFixed(2)}%)`,
        }}
      >
        <div
          style={{
            position: 'absolute', inset: 0, borderRadius: 14,
            background: yellow ? C.yellow : C.bg,
            border: yellow ? 'none' : `2px solid ${C.border}`,
            boxShadow: yellow ? hardShadow(8, 8) : '0 20px 60px rgba(0,0,0,0.6)',
          }}
        />
        <RiseText text={text} start={start + 4} by="word" stagger={3} size={size} weight={800} uppercase={false} tracking="-0.01em" color={yellow ? C.onYellow : C.text} style={{ position: 'relative' }} />
      </div>
    </div>
  );
};
