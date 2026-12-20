// S10 Edit by hand (3600-3900, 300f). Card: ui-entrance/element-body-moves (contact-shadow-lift).
// The dragged chip (Pinky Sharma, with the app's mint "together" outline) physically
// lifts off the page: it rises along the page normal, its contact shadow stays on the
// page and grows larger, softer, fainter and offset away from the light; it travels with
// the cursor from T12 to T11 and lands with one small overshoot. Then the scoreboard:
// "Rules broken 1" turns red live (real footage), outlined with a coral pulse.
import React from 'react';
import { Sequence, useCurrentFrame } from 'remotion';
import { focusAt, safeKeys } from '../components/BrowserFrame';
import { Shot, PulseOutline, byFile, clipFrame } from '../components/Shot';
import { C, FONT, alpha } from '../theme';
import { EASE, mix, ramp } from '../lib/motion';
import type { Manifest } from '../footage';
import type { SceneDef } from '../timeline';
import { ProductScene } from './ProductScene';
import { S10T, centre } from '../targets';

// Review fix: cut on the drop (local 98). The app's "Pin Pinky Sharma here?" prompt
// pops up right after the drop and covers T11, so segment B (scoreboard) starts there.
const A = { from: 0, dur: 98, trim: 5.2, rate: 0.9 };
const B = { from: 98, dur: 202, trim: 12.0, rate: 1 };
const atA = (t: number) => clipFrame(t, A.trim, A.rate);

// Measured chip boxes (src/targets.ts): the real chip is 146 x 28 and the app draws no drag
// ghost, so the replica sits exactly on the real chip, an empty-slot patch hides the real one
// while it is lifted (until the drop re-lays out T12), and it lands on the real T11 chip.
const FROM = centre(S10T.chipFrom);
const TO = centre(S10T.chipTo);
const CW = S10T.chipFrom.w, CH = S10T.chipFrom.h;

const PRESS = atA(7.22);
const DROP = atA(S10T.chipFrom.until);

/** Pose of the lifted chip at frame f: ground point under its centre (footage px), rise z, lift 0-1, scale. */
const chipPose = (frame: number) => {
  const lift = ramp(frame, PRESS - 10, 10, EASE.out) * (1 - ramp(frame, DROP, 8, EASE.exit));
  const travel = ramp(frame, PRESS, DROP - PRESS, EASE.swift);
  const land = frame > DROP ? Math.sin(Math.min(1, (frame - DROP) / 8) * Math.PI) * 0.03 : 0;
  const z = lift * 16; // page-px rise
  return {
    x: mix(FROM.x, TO.x, travel),
    y: mix(FROM.y, TO.y, travel) - Math.sin(travel * Math.PI) * 10, // ground point under the chip
    z,
    lift,
    s: 1 + lift * 0.08 - land,
  };
};
/** Where the cursor tip holds the chip: its raised centre (the chip scales about its centre). */
const grabPoint = (frame: number) => {
  const p = chipPose(frame);
  return { x: p.x, y: p.y - p.z };
};

/** Page-px replica of the dragged chip with a contact shadow on the page plane. */
const LiftedChip: React.FC = () => {
  const frame = useCurrentFrame();
  const press = PRESS;
  const drop = DROP;
  if (frame < press - 10 || frame > drop + 12) return null;
  const { x, y, z, lift, s } = chipPose(frame);
  const fade = 1 - ramp(frame, drop + 6, 6, EASE.out);
  const r = S10T.chipFrom;
  return (
    <>
      {/* empty slot left behind in T12 (covers the real chip, which only moves on the drop) */}
      {frame < drop && (
        <div
          style={{
            position: 'absolute', left: r.x - 1, top: r.y - 1, width: r.w + 2, height: r.h + 2, borderRadius: (r.h + 2) / 2, boxSizing: 'border-box',
            background: '#242424', border: `1.5px dashed ${alpha(C.mint, 0.45 * ramp(frame, press - 10, 10, EASE.out))}`,
            opacity: ramp(frame, press - 10, 4, EASE.out),
          }}
        />
      )}
      <div style={{ position: 'absolute', left: x, top: y, opacity: fade }}>
        {/* contact shadow: on the page plane, grows / softens / drifts down-right with height */}
        <div
          style={{
            position: 'absolute', left: -CW / 2 + z * 0.6, top: -CH / 2 + z * 0.9, width: CW, height: CH, borderRadius: CH / 2,
            background: alpha('#000', mix(0.7, 0.45, lift)), filter: `blur(${mix(1, 8, lift).toFixed(2)}px)`, transform: `scale(${mix(1, 1.18, lift)})`,
          }}
        />
        <div
          style={{
            position: 'absolute', left: -CW / 2, top: -CH / 2 - z, width: CW, height: CH, borderRadius: CH / 2, boxSizing: 'border-box',
            background: '#262626', border: `2px solid ${C.mint}`, transform: `scale(${s.toFixed(4)})`,
            display: 'flex', alignItems: 'center', gap: 7, padding: '0 0 0 9px', whiteSpace: 'nowrap',
            fontFamily: FONT.family, fontWeight: 600, fontSize: 13.5, color: C.text,
            boxShadow: `0 0 0 ${(lift * 2).toFixed(2)}px ${alpha(C.yellow, 0.9)}`,
          }}
        >
          <span style={{ width: 9, height: 9, borderRadius: 5, background: '#cd8289', flex: 'none' }} />
          Pinky Sharma
        </div>
      </div>
    </>
  );
};

export const S10Edit: React.FC<{ def: SceneDef; manifest: Manifest; debug?: boolean }> = ({ def, manifest, debug }) => {
  const e = byFile(manifest, 's10-edit.mp4');
  return (
    <ProductScene def={def} debug={debug} captionFrom={30} captionTo={292}>
      <Sequence from={A.from} durationInFrames={A.dur}>
        <Shot
          entry={e} trim={A.trim} rate={A.rate}
          keys={safeKeys([focusAt(0, e, 1560, 330, 1.25, 1000, 430), focusAt(40, e, 1540, 345, 1.45, 1000, 430), focusAt(A.dur, e, 1540, 345, 1.45, 1000, 430)], e)}
          taps={[{ t: 7.22, x: FROM.x, y: FROM.y }, { t: S10T.chipFrom.until, x: TO.x, y: TO.y }]}
          cursorOut={atA(8.9)}
          cursorFollow={{ from: PRESS - 10, to: DROP + 10, at: grabPoint }}
          page={<LiftedChip />}
        />
      </Sequence>
      <Sequence from={B.from} durationInFrames={B.dur}>
        <Shot
          entry={e} trim={B.trim} rate={B.rate} freezeAt={108}
          keys={safeKeys([focusAt(0, e, 800, 110, 1.3, 900, 360), focusAt(B.dur, e, 800, 110, 1.38, 900, 360)], e, 1)}
          spots={[
            { rect: S10T.rulesBroken, from: clipFrame(13.78, B.trim, B.rate) - 30, to: B.dur + 8, pad: 10, radius: 18 },
            { rect: S10T.rulesKept, from: clipFrame(13.78, B.trim, B.rate) - 18, to: B.dur + 8, pad: 10, radius: 18 },
          ]}
          page={
            <>
              <PulseOutline rect={S10T.rulesBroken} start={clipFrame(13.78, B.trim, B.rate) - 30} end={1e9} />
              <PulseOutline rect={S10T.rulesKept} start={clipFrame(13.78, B.trim, B.rate) - 18} end={1e9} />
            </>
          }
        />
      </Sequence>
    </ProductScene>
  );
};
