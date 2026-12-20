// S9b Chaos Cap (450 f, after S9). Real footage of the live app:
//   E  s9b-events.mp4: "Your events" with the showcase events on the live stack, then the biggest
//      one's plan (mixed table sizes 8-14).
//   C  s9b-chaos-cap.mp4: tight hall (T1 7, T2 5) + late Dimple family of 4. Chaos Cap 0 ->
//      "No plan fits with at most 0 people moving. Try 10." (CP-SAT proof); cap 10 -> preview
//      "2 people would change tables, 4 added" -> Accept -> "2 guests moved, 4 added" with the
//      moved (yellow) and NEW (mint) chips on the chart.
import React from 'react';
import { Sequence } from 'remotion';
import { focusAt, safeKeys, speedRamp, wideKey } from '../components/BrowserFrame';
import { HighlightRing } from '../components/Cursor';
import { PageTag, Shot, byFile } from '../components/Shot';
import { AwsChip } from '../components/AwsChip';
import { C } from '../theme';
import type { Manifest } from '../footage';
import type { SceneDef } from '../timeline';
import { ProductScene } from './ProductScene';
import { S9BT, centre, tapOn } from '../targets';

const E1 = { from: 0, dur: 60, trim: 0.6, rate: 1.5 }; // events list, cursor over the cards
const E2 = { from: 60, dur: 60, trim: 7.6, rate: 2 }; // big event's plan, scroll to the tables
const CC = { from: 120, dur: 330 };
// clip s -> scene frames: fast through cursor travel, 1x on each result
export const S9B_REMAP = speedRamp(2.0, [
  [5.6, 2], // cap 0, Preview re-seat, proof appears (5.43 s)
  [6.6, 1], // hold on the proof
  [12.1, 5], // dismiss, back to the picker
  [15.4, 2], // cap 10, Preview, card (15.28 s)
  [16.4, 1],
  [20.4, 4], // cursor to ACCEPT, press (20.27 s)
  [24.0, 1], // result banner + moved / NEW chips
]);
const at = (t: number) => S9B_REMAP.frame(t);
export const S9B_BEATS = {
  sel0: CC.from + at(2.52), prev0: CC.from + at(4.58), proof: CC.from + at(5.43),
  sel10: CC.from + at(12.42), prev10: CC.from + at(14.43), card: CC.from + at(15.28),
  accept: CC.from + at(20.27), result: CC.from + at(21.11),
};

export const S09bChaosCap: React.FC<{ def: SceneDef; manifest: Manifest; debug?: boolean }> = ({ def, manifest, debug }) => {
  const ev = byFile(manifest, 's9b-events.mp4');
  const e = byFile(manifest, 's9b-chaos-cap.mp4');
  const top = (f: number, z = 1.0) => focusAt(f, e, 1100, 290, z, 960, 470);
  const R = at(21.11);
  return (
    <ProductScene def={def} debug={debug} captionFrom={150} captionTo={CC.from + at(21.11) - 4} captionRight={96}>
      <Sequence from={E1.from} durationInFrames={E1.dur}>
        <Shot entry={ev} trim={E1.trim} rate={E1.rate}
          keys={safeKeys([focusAt(0, ev, 780, 300, 1.2, 900, 520), focusAt(E1.dur, ev, 700, 320, 1.3, 900, 520)], ev)} />
        <PageTag x={640} y={215} text="Real events, live on AWS" start={8} end={E1.dur + 4} side="right" tone="yellow" size={40} />
      </Sequence>
      <Sequence from={E2.from} durationInFrames={E2.dur}>
        <Shot entry={ev} trim={E2.trim} rate={E2.rate}
          keys={safeKeys([wideKey(0, ev, 0.86), wideKey(E2.dur, ev, 0.9)], ev)} />
      </Sequence>
      <Sequence from={CC.from} durationInFrames={CC.dur}>
        <Shot
          entry={e} remap={S9B_REMAP}
          keys={safeKeys([
            top(0, 0.96), top(24), top(at(15.4)), top(at(20.6)),
            top(R + 4), top(R + 30), focusAt(R + 54, e, 600, 1000, 1.45, 760, 700), focusAt(CC.dur, e, 600, 1000, 1.5, 760, 700),
          ], e)}
          taps={[tapOn(S9BT.select, { t: 2.52 }), tapOn(S9BT.preview, { t: 4.58 }), tapOn(S9BT.select, { t: 12.42 }), tapOn(S9BT.preview, { t: 14.43 }), tapOn(S9BT.accept)]}
          cursorOut={R}
          spots={[
            { rect: S9BT.infeasible, from: at(5.5), to: at(6.6) + 6, pad: 14, radius: 16 },
            { rect: S9BT.previewCard, from: at(15.35), to: at(16.4) + 6, pad: 14, radius: 16 },
          ]}
          page={
            <>
              <HighlightRing rect={S9BT.capBox} start={2} end={at(2.9)} radius={12} pad={6} />
              <HighlightRing rect={S9BT.infeasible} start={at(5.5)} end={at(6.6)} radius={14} color={C.coral} />
              <HighlightRing rect={S9BT.previewCard} start={at(15.35)} end={at(16.6)} radius={14} color={C.mint} />
              <HighlightRing rect={S9BT.result} start={R + 4} end={R + 40} radius={12} color={C.mint} />
              <HighlightRing rect={S9BT.movedChips} start={R + 50} end={CC.dur} radius={16} />
              <HighlightRing rect={S9BT.newChip} start={R + 56} end={CC.dur} radius={16} color={C.mint} />
            </>
          }
          screen={(h) => {
            const p = h.box(S9BT.infeasible), q = h.box(S9BT.previewCard), m = h.box(S9BT.movedChips);
            return (
              <>
                <PageTag x={p.x + 760} y={p.y + p.h} text="Proof: cap 0 can't be done" start={at(5.7)} end={at(6.6) + 4} side="below" tone="coral" size={36} gap={22} />
                <PageTag x={m.x + m.w} y={m.cy} text="2 moved, 4 added" start={R + 60} side="right" tone="mint" size={40} gap={26} />
                <PageTag x={q.x + 760} y={q.y + q.h} text="Fewest moves: 2" start={at(15.5)} end={at(16.4) + 4} side="below" tone="mint" size={36} gap={22} />
              </>
            );
          }}
        />
      </Sequence>
      <AwsChip text="Lambda + OR-Tools CP-SAT" start={CC.from + 10} end={def.duration + 2} />
    </ProductScene>
  );
};
void centre;
