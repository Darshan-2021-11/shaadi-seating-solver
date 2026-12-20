// S7 Solve (2280-2820, 540f).
// Cards: ui-entrance/bezier-source-converge-merge (inset: Step Functions Map runs 4
// searches on Lambda; four bezier lanes converge into one "best plan" node, the winning
// lane turns yellow) + camera/crash-zoom-punch (6 f strong ease-in push onto the
// scoreboard, one visible rebound). Then the camera walks the table cards: warm tables,
// accessible tables, the "apart" rule holding.
// Footage: s7-solve.mp4 (click Find seating plan), then the same clip frozen at 4.6 s; the
// scoreboard tiles pop back in one by one with a count-up (S07Parts.tsx, S7Score rects).
import React from 'react';
import { Sequence, useCurrentFrame } from 'remotion';
import { focusAt, wideKey, type CamKey } from '../components/BrowserFrame';
import { HighlightRing } from '../components/Cursor';
import { Shot, byFile } from '../components/Shot';
import { S7T } from '../targets';
import { C } from '../theme';
import { EASE, bezier, ramp } from '../lib/motion';
import { ScoreboardHide, ScoreboardPop, SolveInset } from './S07Parts';
import { AwsChip } from '../components/AwsChip';
import type { Manifest } from '../footage';
import type { SceneDef } from '../timeline';
import { ProductScene } from './ProductScene';

const A = { from: 0, dur: 240, trim: 1.5, rate: 1 };
const B = { from: 240, dur: 225 }; // v2: tail cut 75 f
const HANDOFF = 164; // seg-B frame the warm-table rings hand off to the accessible ones
const HEAD_PAD = { x: 8, y: 4 };

// Scene-local beats (SFX sheet): solve click 38 (clip 2.78 s), winner flash `decide`,
// inset out 226-240, tile pops (left to right: 0 rules broken, 13/14, 99%, 2/2), mint pulse on 0.
export const S7_BEATS = { click: 38, insetIn: 58, decide: 170, insetOut: 226, pops: [266, 276, 286, 296], pulse: 314, chip: 40, chipEnd: 300 };
const BEAT = S7_BEATS;
const dimA = (f: number) => 0.62 * ramp(f, 56, 16, EASE.smooth);
// seg A: the scoreboard fades in over clip frames 123-136 (local 78-91) and the page scrolls away at
// clip frame 199 (local 154); keep the tiles hidden (dimmed card fill) in between so they can pop in seg B
const DimmedHide: React.FC = () => {
  const f = useCurrentFrame();
  return <ScoreboardHide from={78} to={154} fadeIn={12} dim={dimA(f)} />;
};

// crash-zoom-punch: hold -> 6f anticipation pull -> 6f strong ease-in push -> one damped rebound
const PUSH = 16; // local frame the push starts
const HIT = PUSH + 6;
const easeIn = bezier(0.7, 0, 0.95, 0.6);

export const S07Solve: React.FC<{ def: SceneDef; manifest: Manifest; debug?: boolean }> = ({ def, manifest, debug }) => {
  const v = byFile(manifest, 's7-solve.mp4');
  // seg B: the same clip held at 4.6 s (plan + scoreboard on screen, same solve state as seg A)
  const still = v;
  const keysA: CamKey[] = [
    focusAt(0, v, 454, 178, 1.32, 760, 400),
    focusAt(48, v, 454, 178, 1.32, 760, 400),
    wideKey(84, v, 0.86),
    wideKey(A.dur, v, 0.86),
  ];
  const score = (f: number, z: number, ease?: (t: number) => number) => ({ ...focusAt(f, still, 880, 470, z, 960, 380), ease });
  const keysB: CamKey[] = [
    wideKey(0, still, 0.86),
    wideKey(PUSH - 6, still, 0.86),
    { ...wideKey(PUSH, still, 0.83), ease: EASE.smooth }, // anticipation
    score(HIT, 1.5, easeIn), // 6f punch, speed peaks at the hit
    score(HIT + 6, 1.41, EASE.out), // rebound
    score(HIT + 12, 1.44, EASE.smooth),
    score(96, 1.44),
    focusAt(124, still, 760, 900, 1.28, 900, 460), // walk the table cards
    focusAt(214, still, 900, 900, 1.3, 900, 460),
    wideKey(250, still, 0.86),
  ];
  return (
    <ProductScene def={def} debug={debug} captionFrom={66} captionTo={457}>
      <Sequence from={A.from} durationInFrames={A.dur}>
        <Shot
          entry={v}
          trim={A.trim}
          rate={A.rate}
          keys={keysA}
          taps={[{ t: 2.78, x: 454, y: 178 }]}
          cursorOut={60}
          dim={dimA}
          page={<DimmedHide />}
        />
        <SolveInset start={58} decide={BEAT.decide} outAt={A.dur - 14} end={A.dur} />
      </Sequence>
      <Sequence from={B.from} durationInFrames={B.dur}>
        <Shot
          entry={still}
          trim={4.6}
          freezeAt={0}
          keys={keysB}
          page={
            <>
              {/* Warm tables, then accessible tables (VO order), as a hand-off: the T3 header
                  holds both badges 6 px apart, so the two sets never share the screen. Rings go
                  round the measured header group (label + badges); pad 8 x / 4 y keeps the
                  stroke 3-5 px clear of the card top (y 762) and the header divider (y 809). */}
              {[S7T.headT1, S7T.headT2, S7T.headT3, S7T.headT5].map((r, i) => (
                <HighlightRing key={r.x} rect={r} start={134 + i * 5} end={HANDOFF} radius={13} pad={HEAD_PAD} stroke={3.5} />
              ))}
              {[S7T.headT3, S7T.headT4].map((r, i) => (
                <HighlightRing key={r.x} rect={r} start={HANDOFF + 8 + i * 4} end={218} radius={13} pad={HEAD_PAD} stroke={3.5} color={C.mint} />
              ))}
              {/* the app already outlines Ramesh in coral and its neighbours sit 5 px above/below:
                  trace that outline (pad 0, chip radius) instead of drawing a second ring round it */}
              <ScoreboardPop pops={BEAT.pops.map((p) => p - B.from)} pulseAt={BEAT.pulse - B.from} pulseEnd={BEAT.pulse - B.from + 48} />
              <HighlightRing rect={S7T.rameshChip} start={196} end={218} radius={S7T.rameshChip.h / 2} pad={0} stroke={3} color={C.coral} />
            </>
          }
        />
      </Sequence>
      <AwsChip text="Lambda + Step Functions" start={BEAT.chip} end={BEAT.chipEnd} />
    </ProductScene>
  );
};
