// S2 Title (420-660, 240f).
// Cards: typography scale-snap (crisp, after lead-word-zoom-assemble) -> camera/
// overhead-camera-moves tilt-reveal.
//  - "SHAADI SEATING" then "SOLVER" (yellow) scale-snap 1.55x -> 1x; blur resolves in 6 f.
//  - one yellow underline sweep under the title block, then the subline, then a strip of
//    the five AWS services (text labels, no logos). Hold >= 1 s (R1).
//  - Title clears by f168; the browser window then rises tilted 38 deg back and
//    straightens into the exact S3 opening framing (hard cut at 660 on a matched frame).
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { Backdrop } from '../components/Backdrop';
import { BrowserStage, CamKey, wideKey } from '../components/BrowserFrame';
import { YellowSquare } from '../components/Brand';
import { C, FONT, RADIUS } from '../theme';
import { EASE, dampedSettle, mix, ramp } from '../lib/motion';
import { type Manifest } from '../footage';
import { byFile } from '../components/Shot';
import type { SceneDef } from '../timeline';

const FS = 150; // final title size
// scene-local beats. The S1->S2 slash covers local 0-8, so the first snap starts at 8.
export const S2_BEATS = {
  snap1: 8, // "SHAADI SEATING" scale-snap starts (lands +6)
  snap2: 13, // "SOLVER" scale-snap starts (lands +6)
  underline: 24, // one yellow underline sweep, 12 f
  sub: 32, // subline
  strip: 44, // AWS service strip, one label every 4 f
  exit: 140, frameIn: 160, landed: 226,
};
const SNAP = 6; // blur fully resolves in 6 f
const SERVICES = ['Amplify', 'API Gateway', 'Lambda', 'Step Functions', 'DynamoDB'];

/** Crisp scale-snap: 1.55x -> 1x in 6 f, blur 10 -> 0 in the same 6 f, tiny damped settle. */
const snapStyle = (frame: number, t0: number): React.CSSProperties => {
  const p = ramp(frame, t0, SNAP, EASE.out);
  const settle = frame >= t0 + SNAP ? dampedSettle(frame - (t0 + SNAP), 0.11, 0.3) * 0.025 : 0;
  const blur = (1 - ramp(frame, t0, SNAP, EASE.linear)) * 10;
  return {
    opacity: ramp(frame, t0, 2, EASE.linear),
    transform: `scale(${(mix(1.55, 1, p) + settle).toFixed(4)})`,
    filter: blur > 0.25 ? `blur(${blur.toFixed(2)}px)` : undefined,
  };
};

export const S02Title: React.FC<{ def: SceneDef; manifest: Manifest }> = ({ def, manifest }) => {
  const frame = useCurrentFrame();
  const B = S2_BEATS;

  // the S3 clip's own first frame (frozen), so the cut at 660 lands on a matched frame
  const entry = byFile(manifest, 's3-events.mp4') ?? byFile(manifest, 'still-events.png');
  const lineP = ramp(frame, B.underline, 12, EASE.snappy);
  const subP = ramp(frame, B.sub, 14, EASE.snappy);
  const exitP = ramp(frame, B.exit, 26, EASE.cam);
  const exitO = 1 - ramp(frame, B.exit + 8, 18, EASE.exit);

  const w = wideKey(0, entry, 0.8);
  const keys: CamKey[] = [
    { ...w, frame: B.frameIn, y: 900, rotX: 38, zoom: 0.7 },
    { ...w, frame: B.landed, y: 0, rotX: 0, zoom: 0.8 },
    { ...w, frame: 240, y: 0, rotX: 0, zoom: 0.8 },
  ];
  const titleType: React.CSSProperties = {
    fontFamily: FONT.family, fontWeight: 900, fontSize: FS, lineHeight: 1.05, letterSpacing: '-0.03em', wordSpacing: '0.08em',
    textTransform: 'uppercase', whiteSpace: 'nowrap', transformOrigin: '50% 60%',
  };
  return (
    <AbsoluteFill>
      <Backdrop light={{ x: 0.5, y: 0.4 }} />
      {frame >= B.frameIn && <BrowserStage entry={entry} keys={keys} trimBefore={9} freezeAt={0} placeholder="Events page" />}
      {exitO > 0 && (
        <div
          style={{
            position: 'absolute', left: 0, right: 0, top: 236, display: 'flex', flexDirection: 'column', alignItems: 'center',
            transform: `translateY(${-220 * exitP}px) scale(${mix(1, 0.7, exitP)})`, opacity: exitO, transformOrigin: '50% 0%',
          }}
        >
          <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{ ...titleType, color: C.text, ...snapStyle(frame, B.snap1) }}>Shaadi Seating</div>
            <div style={{ ...titleType, color: C.yellow, ...snapStyle(frame, B.snap2) }}>Solver</div>
            {/* one yellow underline sweep */}
            <div style={{ alignSelf: 'stretch', height: 14, marginTop: 14, overflow: 'hidden' }}>
              <div style={{ width: '100%', height: '100%', background: C.yellow, transform: `scaleX(${lineP.toFixed(4)})`, transformOrigin: '0% 50%' }} />
            </div>
          </div>
          <div
            style={{
              marginTop: 40, display: 'flex', alignItems: 'center', gap: 16, opacity: subP, transform: `translateY(${(1 - subP) * 16}px)`,
              fontFamily: FONT.family, fontWeight: 700, fontSize: 44, color: C.text,
            }}
          >
            <YellowSquare size={22} />
            {def.caption[1]}
          </div>
          {/* AWS service strip: text labels only, no logos */}
          <div style={{ marginTop: 34, display: 'flex', alignItems: 'center', gap: 14 }}>
            {SERVICES.map((name, k) => {
              const p = ramp(frame, B.strip + k * 4, 10, EASE.overshoot);
              const o = ramp(frame, B.strip + k * 4, 3, EASE.linear);
              return (
                <div
                  key={name}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 12, padding: '10px 20px', borderRadius: RADIUS.pill,
                    background: C.card, border: `2px solid ${C.border}`, opacity: o, transform: `translateY(${((1 - p) * 18).toFixed(1)}px)`,
                    fontFamily: FONT.family, fontWeight: 700, fontSize: 32, lineHeight: 1, color: C.text, textTransform: 'uppercase', whiteSpace: 'nowrap',
                  }}
                >
                  <span style={{ width: 12, height: 12, borderRadius: 3, background: C.blueEdge, flex: 'none' }} />
                  {name}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};
