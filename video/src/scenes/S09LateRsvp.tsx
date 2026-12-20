// S9 Late RSVP (3120-3600, 480f). Card: rhythm/speed-ramp-freeze (freeze-annotate).
// Footage s9-late-rsvp.mp4 (42 s) is cut into four segments: add the Mehta family,
// add to guest list, "Recalculate (keep most seats)", the re-seated plan. On the result
// the clip freezes (hard stop, 3 f shutter flash, viewfinder corners, PAUSED tag), a
// marker loop is drawn round the four NEW chips (one stroke, 10 f, open end), an arrow
// and the app's own result line "No one moved, 4 added" annotate it. Numbers are the
// app's actual result (the VO says "only a few guests move").
import React from 'react';
import { AbsoluteFill, Sequence, useCurrentFrame } from 'remotion';
import { focusAt, safeKeys, speedRamp } from '../components/BrowserFrame';
import { HighlightRing } from '../components/Cursor';
import { PageTag, Shot, byFile, clipFrame, type ShotHelpers } from '../components/Shot';
import { C, FONT, alpha } from '../theme';
import { EASE, mulberry32, ramp } from '../lib/motion';
import type { Manifest } from '../footage';
import type { SceneDef } from '../timeline';
import { ProductScene } from './ProductScene';
import { S9T, centre, tapOn } from '../targets';

// Typing the Mehta family, the add click and the recalculate popup run faster (1.5x / 1.25x /
// 1.5x); the saved 39 frames go to the payoffs: the "No one moved, 4 added" banner is held for
// a second and the freeze on the four NEW chips lasts longer.
const A1 = { from: 0, dur: 83, trim: 2.1, rate: 1.5 };
const A2 = { from: 83, dur: 56, trim: 25.4, rate: 1.25 };
const B = { from: 139, dur: 107, trim: 29.6, rate: 1.5 }; // step tracker: back to "Seat them" here (abs 3259)
const R = { from: 246, dur: 204 }; // v2: tail cut 30 f (annotations finish at local ~180)
const R_REMAP = speedRamp(36.4, [
  [38.4, 1.0], // re-seated plan + banner appear
  [30, 0], // hold 30 f on the banner
  [40.13, 1.0], // then on to the NEW chips; the clip holds here (freeze)
]);
const FREEZE = R_REMAP.frame(40.13); // local to R: clip 40.13 s, NEW chips on screen

const NEW = S9T.newChips; // measured rect of the four NEW chips in T10, footage px
const NEW_C = centre(NEW);
// Screen px from the chip stack to the loop stroke centre. Collision budget (footage px, x1.44
// on screen): the T10 header divider is 9 px above the stack and the Smita Grover chip 5 px
// below it, while the columns either side are 40+ px away, so the loop is wide but flat.
const LOOP_PAD = { x: 22, y: 7 };
const SE_N = 8; // superellipse exponent: 8 = a hand-drawn rounded rectangle

/** Point on a superellipse |x/rx|^n + |y/ry|^n = 1 at parameter a (boxy, so it hugs a rect). */
const sePoint = (cx: number, cy: number, rx: number, ry: number, a: number) => {
  const c = Math.cos(a), s = Math.sin(a), e = 2 / SE_N;
  return { x: cx + rx * Math.sign(c) * Math.pow(Math.abs(c), e), y: cy + ry * Math.sign(s) * Math.pow(Math.abs(s), e) };
};

/**
 * Marker loop round a rect: superellipse (SE_N), centred on the rect, 1.08 turns with an open
 * end; only the overlapping last 8 % drifts outward (so the loop stays centred), plus a
 * deterministic hand jitter of +-2 px.
 */
const loopPath = (cx: number, cy: number, rx: number, ry: number) => {
  const rnd = mulberry32(7);
  const pts: string[] = [];
  const N = 90;
  const turns = 1.08;
  for (let i = 0; i <= N; i++) {
    const u = (i / N) * turns;
    const a = -2.3 + u * Math.PI * 2;
    const d = (rnd() - 0.5) * 4 + Math.max(0, u - 1) * 100; // px: jitter, + up to 8 px out on the overlap
    const p = sePoint(cx, cy, rx + d, ry + d, a);
    pts.push(`${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`);
  }
  return pts.join(' ');
};

const FreezeAnnotate: React.FC<{ h: ShotHelpers }> = ({ h }) => {
  const { frame, box } = h;
  if (frame < FREEZE) return null;
  const f = frame - FREEZE;
  const flash = f < 3 ? 0.22 * (1 - f / 3) : 0;
  const corners = ramp(f, 0, 8, EASE.overshoot);
  // measured rect -> screen through the shared camera mapping; the pill-rounded chip corners
  // stay inside the n=8 corner curve
  const b = box(NEW);
  const c = { x: b.cx, y: b.cy };
  const rx = b.w / 2 + LOOP_PAD.x, ry = b.h / 2 + LOOP_PAD.y;
  const draw = ramp(f, 10, 10, EASE.swift);
  const shaft = ramp(f, 20, 6, EASE.out);
  const head = ramp(f, 26, 3, EASE.out);
  // arrow from the label (upper right) to the loop
  const ax0 = c.x + rx + 150, ay0 = c.y - ry - 70;
  // tip lands just outside the loop's upper-right shoulder, never on the chips
  const tip = sePoint(c.x, c.y, rx + 14, ry + 14, -0.6);
  const ax1 = tip.x, ay1 = tip.y;
  const mx = (ax0 + ax1) / 2 + 40, my = (ay0 + ay1) / 2 - 30;
  const arrowD = `M ${ax0} ${ay0} Q ${mx} ${my} ${ax1} ${ay1}`;
  const ang = Math.atan2(ay1 - my, ax1 - mx);
  const hl = 22;
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <AbsoluteFill style={{ background: '#fff', opacity: flash }} />
      {/* viewfinder corners */}
      {[
        [40, 124, 1, 1], [1880, 124, -1, 1], // top pair clears the step tracker pill (y 54-110) [40, 1040, 1, -1], [1880, 1040, -1, -1],
      ].map(([x, y, sx, sy], i) => (
        <div key={i} style={{ position: 'absolute', left: x, top: y, transform: `scale(${sx * corners}, ${sy * corners})`, transformOrigin: '0 0' }}>
          <div style={{ position: 'absolute', width: 64, height: 6, background: C.yellow, borderRadius: 3 }} />
          <div style={{ position: 'absolute', width: 6, height: 64, background: C.yellow, borderRadius: 3 }} />
        </div>
      ))}
      <div
        style={{
          position: 'absolute', right: 132, top: 84, display: 'flex', alignItems: 'center', gap: 12, opacity: corners,
          fontFamily: FONT.mono, fontWeight: 700, fontSize: 30, color: C.yellow, letterSpacing: '0.12em',
          background: C.bg, border: `2px solid ${C.yellow}`, borderRadius: 10, padding: '10px 18px 9px 16px',
          boxShadow: '0 12px 30px rgba(0,0,0,0.7)',
        }}
      >
        <span style={{ display: 'inline-flex', gap: 5 }}>
          <span style={{ width: 8, height: 26, background: C.yellow }} />
          <span style={{ width: 8, height: 26, background: C.yellow }} />
        </span>
        PAUSED
      </div>
      <svg width={1920} height={1080} style={{ position: 'absolute', left: 0, top: 0 }}>
        <path d={loopPath(c.x, c.y, rx, ry)} fill="none" stroke={C.mint} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round"
          pathLength={1} strokeDasharray={1} strokeDashoffset={1 - draw} style={{ filter: `drop-shadow(0 2px 6px ${alpha('#000', 0.7)})` }} />
        <path d={arrowD} fill="none" stroke={C.mint} strokeWidth={6} strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - shaft} />
        {head > 0 && (
          <path
            d={`M ${ax1 - hl * Math.cos(ang - 0.5)} ${ay1 - hl * Math.sin(ang - 0.5)} L ${ax1} ${ay1} L ${ax1 - hl * Math.cos(ang + 0.5)} ${ay1 - hl * Math.sin(ang + 0.5)}`}
            fill="none" stroke={C.mint} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" opacity={head}
          />
        )}
      </svg>
      <PageTag x={ax0 + 10} y={ay0} text="4 added" start={FREEZE + 24} side="right" tone="mint" size={44} gap={14} />
      <PageTag x={ax0 + 10} y={ay0 + 86} text="No one moved" start={FREEZE + 38} side="right" tone="dark" size={36} gap={14} />
    </AbsoluteFill>
  );
};

export const S09LateRsvp: React.FC<{ def: SceneDef; manifest: Manifest; debug?: boolean }> = ({ def, manifest, debug }) => {
  const e = byFile(manifest, 's9-late-rsvp.mp4');
  const frame = useCurrentFrame();
  void frame;
  return (
    <ProductScene def={def} debug={debug} captionFrom={36} captionTo={442}>
      <Sequence from={A1.from} durationInFrames={A1.dur}>
        <Shot
          entry={e} trim={A1.trim} rate={A1.rate}
          keys={safeKeys([focusAt(0, e, 520, 260, 1.32, 760, 420), focusAt(A1.dur, e, 560, 300, 1.4, 760, 420)], e)}
          taps={[tapOn(S9T.addGuests), { t: 4.28, x: 546, y: 348 }]}
        />
      </Sequence>
      <Sequence from={A2.from} durationInFrames={A2.dur}>
        <Shot
          entry={e} trim={A2.trim} rate={A2.rate}
          keys={safeKeys([focusAt(0, e, 560, 640, 1.12, 860, 470), focusAt(A2.dur, e, 560, 640, 1.16, 860, 470)], e)}
          taps={[{ t: 26.79, x: 453, y: 884 }]}
        />
      </Sequence>
      <Sequence from={B.from} durationInFrames={B.dur}>
        <Shot
          entry={e} trim={B.trim} rate={B.rate}
          keys={safeKeys([focusAt(0, e, 900, 110, 1.35, 960, 330), focusAt(64, e, 900, 110, 1.35, 960, 330), { frame: 92, cx: 960, cy: 576, zoom: 1.06 }], e)}
          taps={[tapOn(S9T.recalc, { t: 30.95 }), { t: 34.74, x: 140, y: 559 }]}
          page={<HighlightRing rect={S9T.recalc} start={8} end={46} radius={12} color={C.mint} /* 8 f fade ends at local 54; the banner leaves the footage at local 55 (abs 3314) */ />}
        />
      </Sequence>
      <Sequence from={R.from} durationInFrames={R.dur}>
        <Shot
          entry={e} remap={R_REMAP}
          keys={safeKeys([
            { frame: 0, cx: 960, cy: 576, zoom: 1.06 },
            focusAt(16, e, 1000, 119, 1.06, 960, 330), // whole result banner inside the frame
            focusAt(FREEZE - 40, e, 1000, 119, 1.06, 960, 330),
            focusAt(FREEZE - 8, e, NEW_C.x, NEW_C.y, 1.4, 1000, 540),
            focusAt(R.dur, e, NEW_C.x, NEW_C.y, 1.44, 1000, 540),
          ], e)}
          spots={[
            { rect: S9T.resultBanner, from: 22, to: FREEZE - 36, pad: 20, radius: 16 },
            { rect: NEW, from: FREEZE, to: R.dur + 8, pad: 40, radius: 26 }, // replaces the old page dim
          ]}
          page={<HighlightRing rect={S9T.resultBanner} start={24} end={FREEZE - 44} radius={10} pad={4} color={C.mint} />}
          screen={(h) => <FreezeAnnotate h={h} />}
        />
      </Sequence>
    </ProductScene>
  );
};
