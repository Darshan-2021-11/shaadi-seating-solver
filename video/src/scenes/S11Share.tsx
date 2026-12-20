// S11 Share and print (3900-4260, 360f). Card: transition/card-flip-reveal.
// Real export bar first (Download CSV click), then three dark cards named after the
// app's buttons flip one by one (12 f stagger; 4 f anticipation to -10 deg, 16 f flip to
// 194 deg, spring back to 180) to reveal what each produces: a printed table card
// (still-print), CSV rows in the app's export format, and the share popover (still-share).
// Then the read-only view page (s11-view.mp4) full frame, "Read-only view" ringed.
import React from 'react';
import { AbsoluteFill, Sequence, useCurrentFrame } from 'remotion';
import { focusAt, safeKeys, wideKey } from '../components/BrowserFrame';
import { AwsChip } from '../components/AwsChip';
import { HighlightRing } from '../components/Cursor';
import { Shot, byFile } from '../components/Shot';
import { C, FONT, alpha } from '../theme';
import { EASE, bezier, mix, ramp } from '../lib/motion';
import type { Manifest } from '../footage';
import type { SceneDef } from '../timeline';
import { ProductScene } from './ProductScene';
import { S11T } from '../targets';

const A = { from: 0, dur: 212, trim: 5.6, rate: 1 };
const V = { from: 212, dur: 118 }; // v2: tail cut 30 f

const CW = 570, CH = 560, GAP = 40, CY = 196; // review: bigger cards, centred above the caption
const X0 = (1920 - (3 * CW + 2 * GAP)) / 2;
const STAGGER = 12, PRE = 4, FLIP = 16, PEAK = 194;
const flipEase = bezier(0.55, 0, 0.3, 1);

/** Flip angle (deg) for a card whose flip starts at s. */
const angleAt = (f: number, s: number) => {
  if (f < s) return 0;
  if (f < s + PRE) return -10 * ramp(f, s, PRE, EASE.out);
  if (f < s + PRE + FLIP) return mix(-10, PEAK, flipEase((f - s - PRE) / FLIP));
  const t = f - s - PRE - FLIP;
  return 180 + (PEAK - 180) * Math.exp(-t * 0.28) * Math.cos(t * 0.55);
};

const CsvBack: React.FC = () => {
  const rows = [
    // header and row format from frontend/src/lib/exportData.ts (buildCsv); T1 guests from the plan footage
    'Table,Guest,Household,Group,Elder,Wheelchair',
    'T1,Anita Joshi,Joshi family,Bride family,no,no',
    'T1,Ishaan Bhardwaj,Bhardwaj family,Bride family,no,no',
    'T1,Kiran Dubey,Dubey family,Bride family,no,no',
  ];
  return (
    <div style={{ position: 'relative', width: '100%', height: 250, overflow: 'hidden', borderRadius: 12, background: C.bg, border: `2px solid ${C.border}`, padding: '22px 22px', boxSizing: 'border-box' }}>
      {rows.map((r, i) => (
        <div key={i} style={{ fontFamily: FONT.mono, fontSize: 28, lineHeight: '52px', whiteSpace: 'nowrap', color: i === 0 ? C.yellow : C.text, fontWeight: i === 0 ? 700 : 500 }}>{r}</div>
      ))}
      <div style={{ position: 'absolute', top: 0, right: 0, bottom: 0, width: 90, background: `linear-gradient(90deg, ${alpha(C.bg, 0)}, ${C.bg})` }} />
    </div>
  );
};

/** The app's printed table card (still-print.png), retyped at a readable size: same layout,
 *  black on white, TABLE / T9 / STANDARD TABLE then one ruled row per guest. */
const PrintCard: React.FC = () => {
  const rows = ['Allen Fernandes', 'Anjali Nair', 'Harini Reddy'];
  return (
    <div style={{ height: 250, borderRadius: 12, background: '#ffffff', border: `2px solid ${C.border}`, padding: '14px 22px 0', boxSizing: 'border-box', color: '#0a0a0a', overflow: 'hidden' }}>
      <div style={{ textAlign: 'center', fontFamily: FONT.family, fontWeight: 700, fontSize: 16, letterSpacing: '0.3em' }}>TABLE</div>
      <div style={{ textAlign: 'center', fontFamily: FONT.family, fontWeight: 900, fontSize: 52, lineHeight: 1 }}>T9</div>
      <div style={{ textAlign: 'center', fontFamily: FONT.family, fontWeight: 700, fontSize: 15, letterSpacing: '0.2em', paddingBottom: 6, borderBottom: '2px solid #0a0a0a' }}>STANDARD TABLE</div>
      {rows.map((r) => (
        <div key={r} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '7px 0 5px', borderBottom: '1px solid #b5b5b5' }}>
          <span style={{ fontFamily: FONT.family, fontWeight: 700, fontSize: 28 }}>{r}</span>
          <span style={{ fontFamily: FONT.family, fontWeight: 500, fontSize: 18, color: '#555' }}>Bride college friends</span>
        </div>
      ))}
    </div>
  );
};

/** The app's share popover copy (from still-share.png), set at a readable size. */
const SharePopover: React.FC = () => (
  <div style={{ height: 250, borderRadius: 12, background: C.bg, border: `2px solid ${C.yellow}`, padding: '20px 22px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
    <div style={{ fontFamily: FONT.family, fontWeight: 600, fontSize: 30, lineHeight: 1.2, color: C.text }}>Anyone with this link can view the seating plan, not edit it.</div>
    <div style={{ alignSelf: 'flex-start', padding: '12px 20px', borderRadius: 10, background: C.yellow, boxShadow: `5px 5px 0 0 ${C.blue}`, fontFamily: FONT.family, fontWeight: 900, fontSize: 24, color: C.onYellow, textTransform: 'uppercase' }}>
      Create a new link
    </div>
  </div>
);

const CARDS = [
  { front: 'Print table cards', back: 'Print', sub: 'One card per table', body: <PrintCard /> },
  { front: 'Download CSV', back: 'CSV', sub: 'Every seat, one row each', body: <CsvBack /> },
  { front: 'Share link', back: 'Read-only', sub: 'Family can view, not edit', body: <SharePopover /> },
];

const FlipCards: React.FC<{ start: number; end: number }> = ({ start, end }) => {
  const frame = useCurrentFrame();
  if (frame < start || frame > end) return null;
  const inP = ramp(frame, start, 14, EASE.snappy);
  const outP = ramp(frame, end - 10, 10, EASE.exit);
  return (
    <AbsoluteFill style={{ perspective: 2400, perspectiveOrigin: '960px 430px', opacity: 1 - outP }}>
      {CARDS.map((c, i) => {
        const s = start + 14 + i * STAGGER;
        const ang = angleAt(frame, s);
        const liftK = Math.sin((Math.min(180, Math.max(0, ang)) / 180) * Math.PI);
        const shade = Math.abs(Math.cos((ang * Math.PI) / 180));
        const showBack = ang > 90;
        const enter = ramp(frame, start + i * 4, 16, EASE.overshoot);
        return (
          <div
            key={i}
            style={{
              position: 'absolute', left: X0 + i * (CW + GAP), top: CY, width: CW, height: CH,
              transform: `translateY(${(1 - enter) * 80 - outP * 30}px) scale(${(1 + liftK * 0.06).toFixed(4)}) rotateY(${ang.toFixed(2)}deg)`,
              transformStyle: 'preserve-3d', opacity: enter,
            }}
          >
            {/* front */}
            <div
              style={{
                position: 'absolute', inset: 0, borderRadius: 24, background: C.card, border: `3px solid ${C.border}`, backfaceVisibility: 'hidden',
                display: showBack ? 'none' : 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 40, boxSizing: 'border-box',
                filter: `brightness(${mix(0.55, 1, shade).toFixed(3)})`, boxShadow: '0 40px 100px rgba(0,0,0,0.7)',
              }}
            >
              <div style={{ fontFamily: FONT.mono, fontSize: 30, fontWeight: 700, color: C.muted }}>0{i + 1}</div>
              <div>
                <div style={{ width: 64, height: 10, background: C.yellow, marginBottom: 26 }} />
                <div style={{ fontFamily: FONT.family, fontWeight: 900, fontSize: 56, lineHeight: 1.02, textTransform: 'uppercase', color: C.text }}>{c.front}</div>
              </div>
            </div>
            {/* back */}
            <div
              style={{
                position: 'absolute', inset: 0, borderRadius: 24, background: C.surface, border: `3px solid ${C.yellow}`, backfaceVisibility: 'hidden',
                transform: 'rotateY(180deg)', display: showBack ? 'flex' : 'none', flexDirection: 'column', gap: 26, padding: 30, boxSizing: 'border-box',
                filter: `brightness(${mix(0.6, 1, shade).toFixed(3)})`, boxShadow: `10px 10px 0 0 ${C.blue}, 0 40px 100px rgba(0,0,0,0.7)`,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <span style={{ width: 22, height: 22, borderRadius: 4, background: C.yellow }} />
                <span style={{ fontFamily: FONT.family, fontWeight: 900, fontSize: 56, lineHeight: 1, textTransform: 'uppercase', color: C.yellow, transform: `scale(${mix(1.08, 1, ramp(frame, s + PRE + FLIP, 10, EASE.out))})`, transformOrigin: '0 50%' }}>{c.back}</span>
              </div>
              {c.body}
              <div style={{ fontFamily: FONT.family, fontWeight: 700, fontSize: 34, color: C.text, opacity: ramp(frame, s + PRE + FLIP + 4, 10, EASE.out) }}>{c.sub}</div>
            </div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

export const S11Share: React.FC<{ def: SceneDef; manifest: Manifest; debug?: boolean }> = ({ def, manifest, debug }) => {
  const ex = byFile(manifest, 's11-export-share.mp4');
  const view = byFile(manifest, 's11-view.mp4');
  return (
    <ProductScene def={def} debug={debug} captionFrom={72} captionTo={322}>
      <Sequence from={A.from} durationInFrames={A.dur}>
        <Shot
          entry={ex} trim={A.trim} rate={A.rate}
          keys={safeKeys([focusAt(0, ex, 640, 958, 1.32, 900, 560), focusAt(60, ex, 640, 958, 1.36, 900, 560), wideKey(110, ex, 0.86)], ex)}
          taps={[{ t: 6.85, x: 437, y: 958 }]}
          cursorOut={50}
          dim={(f) => 0.78 * ramp(f, 42, 16, EASE.smooth)}
          page={<HighlightRing rect={S11T.exportBar} start={6} end={46} radius={14} />}
        />
        <FlipCards start={44} end={A.dur} />
      </Sequence>
      <Sequence from={V.from} durationInFrames={V.dur}>
        <Shot
          entry={view} trim={0} rate={1} freezeAt={48}
          keys={safeKeys([wideKey(0, view, 0.84), { frame: 26, cx: 960, cy: 520, zoom: 0.88 }, { frame: V.dur, cx: 960, cy: 520, zoom: 0.88 }], view, 1.02)} // whole window in frame, sat low so the title clears the step tracker
          page={<HighlightRing rect={S11T.readOnly} start={30} radius={8} pad={7} />}
        />
        <AwsChip text="Amplify Hosting" start={10} end={V.dur + 2} />
      </Sequence>
    </ProductScene>
  );
};
