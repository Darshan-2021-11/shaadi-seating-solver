// S4 Hall (1020-1440, 420f). Card: interaction/segmented-thumb-hero.
// The app's own Warm / Normal / Draughty segmented control is the hero: while the real
// footage clicks T5 -> Warm and T10 -> Draughty, a large screen-space replica of that
// control mirrors each click (thumb slides 8f ease-out, leading edge first, ~1.5%
// overshoot, label colours follow the thumb). Then the Accessible toggle, the seat
// stepper and the live total "14 tables, 140 seats".
import React from 'react';
import { Sequence, useCurrentFrame } from 'remotion';
import { focusAt, safeKeys, speedRamp, wideKey } from '../components/BrowserFrame';
import { HighlightRing } from '../components/Cursor';
import { Shot, byFile } from '../components/Shot';
import { AwsChip } from '../components/AwsChip';
import { C, FONT, alpha, hardShadow } from '../theme';
import { EASE, mix, ramp } from '../lib/motion';
import type { Manifest } from '../footage';
import type { SceneDef } from '../timeline';
import { ProductScene } from './ProductScene';
import { S4T, tapOn } from '../targets';

// Speed ramp (clip seconds): the cursor's travel runs at 1.5x, the stepper clicks at 1.25x;
// the three tile clicks and the live total "14 tables, 140 seats" play at 1x and hold longer.
export const S4_REMAP = speedRamp(0.5, [
  [2.3, 1.5], // cursor travels to T5
  [6.4, 1.0], // T5 Warm, T10 Draughty, T6 Accessible (mirrored by the segmented hero)
  [7.3, 1.5], // cursor travels to the seat stepper
  [9.4, 1.25], // + then - on the seat stepper
  [12.6, 1.0], // payoff: live total back to "14 tables, 140 seats"
  [15.5, 1.5], // SAVE HALL
  [16.8, 1.0],
]);
const at = (t: number) => S4_REMAP.frame(t);

const SEGS = ['Warm', 'Normal', 'Draughty'] as const;
const SEG_W = 250;
const SEG_H = 92;

/** Thumb geometry for a move from segment a to b starting at frame f0 (8f, rubber band). */
const thumbAt = (frame: number, f0: number, a: number, b: number) => {
  const lead = ramp(frame, f0, 8, EASE.out);
  const trail = ramp(frame, f0 + 2, 8, EASE.out);
  const settle = frame > f0 + 10 ? Math.sin(Math.min(1, (frame - f0 - 10) / 6) * Math.PI) * 0.015 : 0;
  const dir = Math.sign(b - a) || 1;
  const front = mix(a, b, dir > 0 ? lead : trail) + dir * settle;
  const back = mix(a, b, dir > 0 ? trail : lead) + dir * settle;
  return { left: Math.min(front, back) * SEG_W, right: (Math.max(front, back) + 1) * SEG_W };
};

const SegmentedHero: React.FC<{ x: number; y: number }> = ({ x, y }) => {
  const frame = useCurrentFrame();
  // beats (scene-local): enters W-18; T5 -> Warm at W; label swaps to T10 at D-14; T10 -> Draughty at D
  const W = at(2.53), D = at(4.23);
  const IN = W - 18, SWAP = D - 14, OUT = D + 70;
  const inP = ramp(frame, IN, 16, EASE.overshoot);
  const outP = ramp(frame, OUT, 12, EASE.exit);
  if (frame < IN || outP >= 1) return null;
  const second = frame >= SWAP;
  const th = second ? thumbAt(frame, D, 1, 2) : thumbAt(frame, W, 1, 0);
  const pos = second ? (frame >= D + 4 ? 2 : 1) : frame >= W + 4 ? 0 : 1;
  const thumbColor = pos === 0 ? C.yellow : pos === 2 ? C.blue : C.chip;
  const swap = second ? ramp(frame, SWAP, 10, EASE.snappy) : 1;
  const label = second ? 'T10 · by the entrance' : 'T5 · near the heaters';
  return (
    <div
      style={{
        position: 'absolute', left: x, top: y, opacity: 1 - outP, transform: `translateY(${(1 - inP) * 40}px) scale(${mix(0.9, 1, inP)})`, transformOrigin: '0 100%',
        padding: '26px 30px 30px', borderRadius: 28, background: alpha(C.bg, 0.94), border: `2px solid ${C.border}`, boxShadow: '0 40px 100px rgba(0,0,0,0.75)',
      }}
    >
      <div
        style={{
          display: 'flex', alignItems: 'center', gap: 14, marginBottom: 18, opacity: swap, transform: `translateY(${(1 - swap) * 10}px)`,
          fontFamily: FONT.family, fontWeight: 800, fontSize: 34, color: C.text, letterSpacing: '0.02em', textTransform: 'uppercase',
          textShadow: '0 2px 14px rgba(0,0,0,0.9)',
        }}
      >
        <span style={{ width: 20, height: 20, borderRadius: 4, background: C.yellow }} />
        {label}
      </div>
      <div
        style={{
          position: 'relative', width: SEG_W * 3 + 16, height: SEG_H + 16, borderRadius: 999, background: C.card,
          border: `3px solid ${C.border}`, boxShadow: '0 30px 80px rgba(0,0,0,0.7), inset 0 2px 8px rgba(0,0,0,0.6)', boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            position: 'absolute', top: 5, left: 5 + th.left, width: th.right - th.left, height: SEG_H, borderRadius: 999, background: thumbColor,
            boxShadow: pos === 0 ? hardShadow(5, 5) : pos === 2 ? hardShadow(5, 5, C.yellow) : `0 6px 16px ${alpha('#000', 0.5)}`,
          }}
        />
        {SEGS.map((s, i) => {
          const on = i === pos;
          return (
            <div
              key={s}
              style={{
                position: 'absolute', top: 5, left: 5 + i * SEG_W, width: SEG_W, height: SEG_H, display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontFamily: FONT.family, fontWeight: 900, fontSize: 38, textTransform: 'uppercase', letterSpacing: '0.01em',
                color: on ? (i === 0 ? C.onYellow : C.text) : C.muted,
              }}
            >
              {s}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const S04Hall: React.FC<{ def: SceneDef; manifest: Manifest; debug?: boolean }> = ({ def, manifest, debug }) => {
  const e = byFile(manifest, 's4-hall.mp4');
  // one framing holds all three tile clicks (T5, T10, T6), a deliberate pull-out, a push-in on the
  // stepper + live total, and a final pull-out to the whole hall
  const tiles = (f: number) => focusAt(f, e, 1470, 470, 1.3, 1230, 560);
  const total = (f: number) => focusAt(f, e, 440, 270, 1.42, 760, 420);
  const keys = safeKeys([
    wideKey(0, e, 0.84),
    tiles(at(2.3) + 4), tiles(at(6.4) + 6), // T5 Warm, T10 Draughty, T6 Accessible
    wideKey(at(7.3) + 8, e, 0.86), // pull out while the cursor travels
    total(at(9.24) - 2), total(at(12.6)), // stepper + "14 tables, 140 seats"
    wideKey(at(12.6) + 34, e, 0.86), wideKey(def.duration, e, 0.86), // the whole hall, SAVE HALL
  ], e);
  return (
    <ProductScene def={def} debug={debug} captionFrom={44} captionTo={410}>
      <Sequence durationInFrames={def.duration}>
        <Shot
          entry={e}
          remap={S4_REMAP}
          keys={keys}
          taps={[
            { t: 2.53, x: 1406, y: 366 },
            { t: 4.23, x: 1290, y: 580 },
            tapOn(S4T.accessibleT6Box, { t: 5.84 }),
            { t: 7.5, x: 448, y: 320 },
            { t: 9.24, x: 374, y: 320 },
          ]}
          cursorOut={at(10.2)}
          page={
            <>
              <HighlightRing rect={S4T.accessibleT6} start={at(5.9)} end={at(7.0)} color={C.mint} radius={6} />
              <HighlightRing rect={S4T.hallTotal} start={at(9.4)} end={at(12.6) - 2} radius={8} /> {/* ring only once the total is back to 140 (the + step shows 141) */}
            </>
          }
          screen={() => <SegmentedHero x={96} y={140} />}
        />
      </Sequence>
      <AwsChip text="API Gateway + Lambda" start={at(13.4)} end={def.duration + 2} />
    </ProductScene>
  );
};
