// Seam overlays. They straddle a cut (start = cut - dur/2) and never shift scene
// timing, so the scene windows stay exact.
//  - slash: the app's yellow dash row blown up into four skewed bars that sweep the
//           frame; adapted from video-shotcraft wipe-transitions (blinds-slice) + the
//           brand dash motif. Used only on chapter seams (3x).
//  - whip:  a black panel with a yellow leading edge pushes across with directional
//           blur, after shot-transitions B (whip) -- peak speed mid-move, eased tail.
//  - dip:   short dip through black.
import React from 'react';
import { AbsoluteFill, Sequence, useCurrentFrame } from 'remotion';
import { C } from '../theme';
import { EASE, ramp } from '../lib/motion';
import { SEAMS, Seam } from '../timeline';

const SlashWipe: React.FC<{ dur: number }> = ({ dur }) => {
  const frame = useCurrentFrame();
  const bars = 4;
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', overflow: 'hidden' }}>
      {Array.from({ length: bars }).map((_, i) => {
        const d0 = i * 1.5;
        const inP = ramp(frame, d0, dur / 2 - 1, EASE.exit);
        const outP = ramp(frame, dur / 2 + d0, dur / 2 - 1, EASE.snappy);
        const h = 1080 / bars + 4;
        // bar covers from the left while entering, uncovers to the right while leaving
        const left = -300 + outP * 2520;
        const right = -300 + inP * 2520;
        const w = Math.max(0, right - left);
        return (
          <div
            key={i}
            style={{
              position: 'absolute', top: i * (1080 / bars) - 2, height: h, left, width: w,
              background: i % 2 === 0 ? C.yellow : C.yellow,
              transform: 'skewX(-14deg)', transformOrigin: '50% 50%',
              boxShadow: `14px 0 0 0 ${C.blue}`,
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
};

const WhipPanel: React.FC<{ dur: number }> = ({ dur }) => {
  const frame = useCurrentFrame();
  const inP = ramp(frame, 0, dur / 2, EASE.exit);
  const outP = ramp(frame, dur / 2, dur / 2, EASE.snappy);
  // panel slides in from the right, then off to the left
  const x = frame < dur / 2 ? (1 - inP) * 2100 : -outP * 2100;
  const speed = Math.abs(frame < dur / 2 ? 2100 / (dur / 2) * (1 - inP + 0.2) : 2100 / (dur / 2) * (1 - outP + 0.1));
  const blur = Math.min(18, speed * 0.08);
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', top: -40, bottom: -40, left: x - 60, width: 2040, background: C.bg, filter: `blur(${blur.toFixed(1)}px)` }}>
        <div style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: 26, background: C.yellow }} />
        <div style={{ position: 'absolute', top: 0, bottom: 0, right: 0, width: 26, background: C.yellow }} />
      </div>
    </AbsoluteFill>
  );
};

const Dip: React.FC<{ dur: number }> = ({ dur }) => {
  const frame = useCurrentFrame();
  const o = frame < dur / 2 ? ramp(frame, 0, dur / 2, EASE.smooth) : 1 - ramp(frame, dur / 2, dur / 2, EASE.smooth);
  return <AbsoluteFill style={{ background: C.bg, opacity: o, pointerEvents: 'none' }} />;
};

export const SeamOverlay: React.FC<{ seam: Seam }> = ({ seam }) => {
  if (seam.kind === 'slash') return <SlashWipe dur={seam.dur} />;
  if (seam.kind === 'whip') return <WhipPanel dur={seam.dur} />;
  if (seam.kind === 'dip') return <Dip dur={seam.dur} />;
  return null;
};

/** All seam overlays, positioned on the composition timeline. */
export const Seams: React.FC = () => (
  <>
    {SEAMS.filter((s) => s.kind !== 'cut').map((s) => (
      <Sequence key={s.at} name={`Seam ${s.kind} @${s.at}`} from={s.at - Math.floor(s.dur / 2)} durationInFrames={s.dur} layout="none">
        <SeamOverlay seam={s} />
      </Sequence>
    ))}
  </>
);
