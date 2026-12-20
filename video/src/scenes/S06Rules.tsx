// S6 Rules (1860-2280, 420f). Card: interaction/hashtag-to-pill-materialize.
// Footage s6-rules.mp4 (31 s) is cut into two segments (Apart, Together), each sped up.
// When "Add rule" is clicked, the rule materialises as a hero sentence with guest pills
// ("Keep [Ramesh Mama] and [Suresh Mama] apart", coral; "... together", mint), holds,
// then shrinks and slides into its real row in the rules list (lands, embeds, ring).
// Timing kept from the card: hard-cut materialise, ~0.6 s hold, ~0.5 s ease-in-out move.
import React from 'react';
import { Sequence, useCurrentFrame } from 'remotion';
import { camAt, focusAt, footToWorld, safeKeys, toScreen, type CamKey } from '../components/BrowserFrame';
import { AwsChip } from '../components/AwsChip';
import { HighlightRing } from '../components/Cursor';
import { Shot, byFile, clipFrame } from '../components/Shot';
import { C, FONT } from '../theme';
import { EASE, mix, ramp } from '../lib/motion';
import type { FootageEntry, Manifest } from '../footage';
import type { SceneDef } from '../timeline';
import { ProductScene } from './ProductScene';
import { S6T, centre, tapOn } from '../targets';

const A = { from: 0, dur: 185, trim: 3.6, rate: 1.4 };
const B = { from: 185, dur: 235, trim: 16.2, rate: 1.5 };
const atA = (t: number) => A.from + clipFrame(t, A.trim, A.rate);
const atB = (t: number) => B.from + clipFrame(t, B.trim, B.rate);

const Pill: React.FC<{ name: string; dot: string; outline: string }> = ({ name, dot, outline }) => (
  <span
    style={{
      display: 'inline-flex', alignItems: 'center', gap: 16, padding: '12px 26px', borderRadius: 999, background: C.chip,
      border: `4px solid ${outline}`, fontFamily: FONT.family, fontWeight: 700, fontSize: 50, color: C.text, whiteSpace: 'nowrap', lineHeight: 1,
    }}
  >
    <span style={{ width: 22, height: 22, borderRadius: 11, background: dot }} />
    {name}
  </span>
);

/** Rule sentence: hero (hard-cut in) -> hold -> shrink + slide into the rule row (page point). */
const RuleSentence: React.FC<{
  start: number; hold: number; move: number;
  a: string; b: string; kind: 'apart' | 'together';
  target: (frame: number) => { x: number; y: number };
}> = ({ start, hold, move, a, b, kind, target }) => {
  const frame = useCurrentFrame();
  if (frame < start || frame > start + hold + move + 2) return null;
  const color = kind === 'apart' ? C.coral : C.mint;
  const pop = ramp(frame, start, 6, EASE.out);
  const m = ramp(frame, start + hold, move, EASE.smooth);
  const tg = target(frame);
  const x = mix(960, tg.x, m);
  const y = mix(330, tg.y, m);
  const s = mix(mix(0.97, 1, pop), 0.3, m);
  const o = 1 - ramp(frame, start + hold + move * 0.6, move * 0.4, EASE.linear);
  const word = (w: string, c: string = C.text) => (
    <span style={{ fontFamily: FONT.family, fontWeight: 900, fontSize: 60, textTransform: 'uppercase', color: c, letterSpacing: '-0.01em' }}>{w}</span>
  );
  return (
    <div style={{ position: 'absolute', left: x, top: y, opacity: o, transform: `translate(-50%, -50%) scale(${s.toFixed(4)})`, transformOrigin: '50% 50%' }}>
      <div
        style={{
          display: 'flex', alignItems: 'center', gap: 24, padding: '30px 40px', borderRadius: 24, background: C.card, whiteSpace: 'nowrap',
          border: `3px solid ${color}`, boxShadow: `0 ${mix(40, 4, m)}px ${mix(100, 10, m)}px rgba(0,0,0,0.75)`,
        }}
      >
        {word('Keep')}
        <Pill name={a} dot={C.group[0]} outline={color} />
        {word('and')}
        <Pill name={b} dot={kind === 'apart' ? C.group[0] : C.group[5]} outline={color} />
        {word(kind === 'apart' ? 'apart' : 'together', color)}
      </div>
    </div>
  );
};

const screenPoint = (keys: CamKey[], entry: FootageEntry | undefined, localFrame: number, x: number, y: number) => {
  const cam = camAt(keys, localFrame);
  const w = footToWorld(entry, x, y);
  return toScreen(cam, w.x, w.y);
};

export const S06Rules: React.FC<{ def: SceneDef; manifest: Manifest; debug?: boolean }> = ({ def, manifest, debug }) => {
  const e = byFile(manifest, 's6-rules.mp4');
  const panel = (f: number) => focusAt(f, e, 1110, 330, 1.08, 960, 400);
  const keysA = safeKeys([panel(0), panel(A.dur)], e);
  // hold the panel through the ADD RULE press (local 156) so the button stays in frame, then push to the rules list
  const keysB = safeKeys([panel(0), panel(162), focusAt(192, e, 640, 488, 1.45, 820, 440), focusAt(B.dur, e, 640, 488, 1.45, 820, 440)], e);
  const apartLand = atA(S6T.addRuleApart.press) + 4;
  const togetherLand = atB(S6T.addRuleTogether.press) + 4;
  const apartRow = centre(S6T.ruleApart);
  const togetherRow = centre(S6T.ruleTogether);
  return (
    <ProductScene def={def} debug={debug} captionFrom={40} captionTo={412}>
      <Sequence from={A.from} durationInFrames={A.dur}>
        <Shot
          entry={e}
          trim={A.trim}
          rate={A.rate}
          keys={keysA}
          taps={[
            { t: 4.18, x: 685, y: 322 },
            tapOn(S6T.optRamesh), // option pressed before the dropdown closes (manifest 6.21 s is after)
            { t: 7.93, x: 1334, y: 322 },
            tapOn(S6T.optSuresh),
            tapOn(S6T.addRuleApart),
          ]}
        />
      </Sequence>
      <Sequence from={B.from} durationInFrames={B.dur}>
        <Shot
          entry={e}
          trim={B.trim}
          rate={B.rate}
          keys={keysB}
          taps={[
            { t: 16.64, x: 685, y: 322 },
            tapOn(S6T.optPinky),
            { t: 20.27, x: 1334, y: 322 },
            tapOn(S6T.optRiya),
            tapOn(S6T.addRuleTogether),
          ]}
          cursorOut={clipFrame(24.6, B.trim, B.rate)}
          page={
            <>
              <HighlightRing rect={S6T.ruleApart} start={apartLand + 34 - B.from} end={clipFrame(26.0, B.trim, B.rate)} color={C.coral} radius={8} />
              <HighlightRing rect={S6T.ruleTogether} start={togetherLand + 34 - B.from} color={C.mint} radius={8} />
            </>
          }
        />
      </Sequence>
      <AwsChip text="API Gateway + Lambda" start={apartLand - 6} end={apartLand + 110} top={16} /* the page's DELETE EVENT button sits under the default slot here */ />
      <RuleSentence
        start={apartLand} hold={18} move={16} a="Ramesh Mama" b="Suresh Mama" kind="apart"
        target={(f) => (f < B.from ? screenPoint(keysB, e, 0, apartRow.x, apartRow.y) : screenPoint(keysB, e, f - B.from, apartRow.x, apartRow.y))}
      />
      <RuleSentence
        start={togetherLand} hold={18} move={16} a="Pinky Sharma" b="Riya Verma" kind="together"
        target={(f) => screenPoint(keysB, e, f - B.from, togetherRow.x, togetherRow.y)}
      />
    </ProductScene>
  );
};
