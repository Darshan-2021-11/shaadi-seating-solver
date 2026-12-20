// S1 Hook (0-420). Kinetic type over a LARGE field of 120 guest dots (20 x 6).
// Cards: type-assembly-moves/split-text-stagger (lines, re-done without a mask so no
// glyph is ever cropped) + chart-live-moves/unit-dot-swarm-regroup idea ("every number
// is a person"). The grid is on screen from frame 0; each VO line lights its own dots:
//   L1 cold-open hit: "SHAADI SEASON." slams, grid snaps from dim to full (f38)
//   L2 "120 guests": a brightness/scale pulse sweeps the whole grid
//   L3 Dadi: a blue draughty edge appears on the right, Dadi's dot moves away from it
//   L4 2 uncles: a coral pair pushes apart, slash between them
//   L5 4 cousins: four yellow dots drop late into the four empty slots
// A small pain kicker (text only) sits under the grid near the end.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { Backdrop } from '../components/Backdrop';
import { GuestChip } from '../components/GuestChip';
import { C, FONT, alpha } from '../theme';
import { EASE, dampedSettle, mix, mulberry32, ramp } from '../lib/motion';

// line beats (scene-local frames). VO at ~2.3 words/s: 4 / 5 / 7 / 4 / 6 words.
// `out` = exit start; each line holds >= 30 f after it is fully revealed.
export const S1_BEATS = {
  l1: { in: 6, b: 30, out: 78 },
  l2: { in: 84, b: 92, out: 150 },
  l3: { in: 156, b: 166, out: 242 },
  l4: { in: 248, b: 256, out: 312 },
  l5: { in: 318, b: 326, out: 400 },
  hit: 38, // cold-open hit: line-1 slam lands + grid snaps to full
  pulse: 98, // "120 guests" grid pulse start (wave runs ~22 f)
  door: 172, // draughty edge appears
  dadiMove: 190, // Dadi's dot starts moving away (lands ~+22)
  apart: 270, // uncles push apart (lands ~+16)
  drops: [338, 344, 350, 356], // late cousins land (start of each drop = -10)
  kicker: 352,
  collapse: 398,
};

// --- grid: 20 x 6 = 120 --------------------------------------------------------------
const COLS = 20, ROWS = 6, GX = 78, GY = 80;
const FX = 170, FY = 478; // centre of slot 0
const slot = (i: number) => ({ x: FX + (i % COLS) * GX, y: FY + Math.floor(i / COLS) * GY });
const N = COLS * ROWS;
const DOT = 34; // plain dot diameter (solid, group colour)
const DOOR_X = FX + (COLS - 1) * GX + 70; // blue draughty edge, right of the grid
const DADI = 2 * COLS + COLS - 1; // row 3, last column: right next to the door
const UNCLE_A = 3 * COLS + 9, UNCLE_B = 3 * COLS + 10; // centre pair, row 4
const LATE = [N - 4, N - 3, N - 2, N - 1]; // last four slots: the Mehta cousins of S9
const rng = mulberry32(7);
const COLORS = Array.from({ length: N }, () => C.group[Math.floor(rng() * 6)]);

// --- type ------------------------------------------------------------------------------
const SIZE = 108;
const TX = 130; // text left
const TY = 120; // line a top

/** Per-character rise with no mask: glyphs are always whole (never cropped). */
const RiseLine: React.FC<{ text: string; start: number; out: number; color: string; size?: number }> = ({ text, start, out, color, size = SIZE }) => {
  const frame = useCurrentFrame();
  const exitP = ramp(frame, out, 5, EASE.swift);
  return (
    <div style={{ display: 'flex', whiteSpace: 'pre', opacity: 1 - exitP, transform: `translateY(${(-0.22 * size * exitP).toFixed(1)}px)` }}>
      {text.split('').map((ch, k) => {
        if (ch === ' ') return <span key={k} style={{ display: 'inline-block', width: '0.32em' }} />;
        const t0 = start + k * 1.2;
        const p = ramp(frame, t0, 10, EASE.overshoot);
        const o = ramp(frame, t0, 4, EASE.linear);
        const b = (1 - ramp(frame, t0, 4, EASE.out)) * 4;
        return (
          <span
            key={k}
            style={{
              display: 'inline-block', opacity: o, transform: `translateY(${((1 - p) * 0.42 * size).toFixed(1)}px)`,
              filter: b > 0.3 ? `blur(${b.toFixed(2)}px)` : undefined,
            }}
          >
            {ch}
          </span>
        );
      })}
    </div>
  );
};

/** Whole-line scale snap (the hit word of each line). */
const SlamLine: React.FC<{ text: string; start: number; out: number; color: string }> = ({ text, start, out, color }) => {
  const frame = useCurrentFrame();
  const p = ramp(frame, start, 6, EASE.out);
  const settle = dampedSettle(frame - (start + 6), 0.12, 0.28) * 0.03;
  const scale = mix(1.45, 1, p) + settle;
  const blur = (1 - ramp(frame, start, 5, EASE.out)) * 7;
  const exitP = ramp(frame, out, 5, EASE.swift);
  return (
    <div
      style={{
        color, whiteSpace: 'pre', transformOrigin: '0% 60%',
        opacity: ramp(frame, start, 2, EASE.linear) * (1 - exitP),
        transform: `translateY(${(-0.22 * SIZE * exitP).toFixed(1)}px) scale(${scale.toFixed(4)})`,
        filter: blur > 0.3 ? `blur(${blur.toFixed(2)}px)` : undefined,
      }}
    >
      {text}
    </div>
  );
};

const Line: React.FC<{ a: string; b: string; aColor?: string; bColor: string; inF: number; bF: number; outF: number; slam: 'a' | 'b' }> = ({ a, b, aColor = C.text, bColor, inF, bF, outF, slam }) => {
  const frame = useCurrentFrame();
  if (frame < inF - 1 || frame > outF + 12) return null;
  return (
    <div
      style={{
        position: 'absolute', left: TX, top: TY, display: 'flex', flexDirection: 'column', gap: 6,
        fontFamily: FONT.family, fontWeight: 900, fontSize: SIZE, lineHeight: 1.02, letterSpacing: '-0.02em', wordSpacing: '0.12em', textTransform: 'uppercase',
      }}
    >
      <div style={{ color: aColor }}>{slam === 'a' ? <SlamLine text={a} start={inF} out={outF} color={aColor} /> : <RiseLine text={a} start={inF} out={outF} color={aColor} />}</div>
      <div style={{ color: bColor }}>{slam === 'b' ? <SlamLine text={b} start={bF} out={outF} color={bColor} /> : <RiseLine text={b} start={bF} out={outF + 1} color={bColor} />}</div>
    </div>
  );
};

// --- draughty edge -----------------------------------------------------------------------
const Door: React.FC = () => {
  const frame = useCurrentFrame();
  const B = S1_BEATS;
  const o = ramp(frame, B.door, 12) * (1 - ramp(frame, B.l3.out, 12));
  if (o <= 0) return null;
  const top = FY - 60, h = (ROWS - 1) * GY + 120;
  return (
    <div style={{ position: 'absolute', left: DOOR_X - 200, top, width: 220, height: h, opacity: o }}>
      <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(90deg, ${alpha(C.blue, 0)}, ${alpha(C.blue, 0.38)})` }} />
      <div style={{ position: 'absolute', right: 0, top: 0, width: 16, height: h, borderRadius: 8, background: C.blueEdge, transform: `scaleY(${ramp(frame, B.door, 12, EASE.snappy)})`, transformOrigin: '50% 0%' }} />
      {[0, 1, 2, 3, 4].map((k) => {
        const run = ((frame * 8 + k * 53) % 240) / 240; // drafts blowing in from the door (leftwards)
        return (
          <div
            key={k}
            style={{
              position: 'absolute', right: 20 + run * 190, top: 40 + k * 92, width: 90, height: 7, borderRadius: 4,
              background: alpha('#ffffff', 0.75 * Math.sin(Math.PI * run)),
            }}
          />
        );
      })}
    </div>
  );
};

const Field: React.FC = () => {
  const frame = useCurrentFrame();
  const B = S1_BEATS;
  const collapse = ramp(frame, B.collapse, 16, EASE.swift);
  const hitP = ramp(frame, B.hit - 2, 6, EASE.out);
  const base = mix(0.42, 1, hitP); // dim at open, full after the hit
  const fieldScale = mix(1.035, 1, hitP) + dampedSettle(frame - B.hit, 0.1, 0.25) * 0.012 * (frame >= B.hit ? 1 : 0);
  const dimOthers = Math.max(
    ramp(frame, B.l3.in + 8, 12) * (1 - ramp(frame, B.l3.out, 10)),
    ramp(frame, B.l4.in + 6, 12) * (1 - ramp(frame, B.l4.out, 10)),
    ramp(frame, B.l5.in + 6, 12) * (1 - ramp(frame, B.collapse - 12, 10)),
  );
  const cx = FX + ((COLS - 1) * GX) / 2, cy = FY + ((ROWS - 1) * GY) / 2;
  return (
    <div style={{ position: 'absolute', inset: 0, transform: `scale(${fieldScale.toFixed(4)})`, transformOrigin: `${cx}px ${cy}px` }}>
      <Door />
      {/* ghost rings: the four seats nobody has filled yet */}
      {LATE.map((i, k) => {
        const s = slot(i);
        const landed = frame >= B.drops[k];
        const o = (landed ? 0 : 1) * base * (1 - collapse);
        if (o <= 0.01) return null;
        return <div key={`g${i}`} style={{ position: 'absolute', left: s.x - DOT / 2, top: s.y - DOT / 2, width: DOT, height: DOT, borderRadius: 99, border: `3px dashed ${alpha(C.yellow, 0.55)}`, opacity: o }} />;
      })}
      {Array.from({ length: N }).map((_, i) => {
        const late = LATE.includes(i);
        const s = slot(i);
        let x = s.x, y = s.y, sc = 1, o = 1;
        const col = i % COLS, row = Math.floor(i / COLS);
        // hit ripple: from the grid centre outwards
        const dist = Math.hypot(col - (COLS - 1) / 2, (row - (ROWS - 1) / 2) * 1.2);
        const rip = ramp(frame, B.hit - 2 + dist * 0.8, 10, EASE.linear);
        sc *= 1 + 0.25 * Math.sin(Math.PI * rip);
        // "120 guests" pulse: a wave left -> right over every dot
        const pw = ramp(frame, B.pulse + col * 1.0 + row * 0.4, 12, EASE.linear);
        const pulse = Math.sin(Math.PI * pw);
        sc *= 1 + 0.38 * pulse;
        let color: string = COLORS[i];
        let outline: string | undefined;
        let fade = base * (1 - dimOthers * 0.7);
        let name: string | undefined;
        if (late) {
          const k = LATE.indexOf(i);
          const d0 = B.drops[k] - 10;
          const p = ramp(frame, d0, 10, EASE.exit);
          y = mix(-120, s.y, p);
          o = frame >= d0 ? 1 : 0;
          sc *= 1 + dampedSettle(frame - B.drops[k], 0.14, 0.3) * 0.25 * (frame >= B.drops[k] ? 1 : 0);
          color = C.yellow;
          fade = Math.max(fade, 1);
        }
        if (i === DADI) {
          const away = ramp(frame, B.dadiMove, 22, EASE.swift);
          const back = ramp(frame, B.l3.out, 14, EASE.smooth);
          const m = away * (1 - back);
          x = mix(x, x - 4.5 * GX, m);
          y = mix(y, y - 0.5 * GY, m);
          if (frame >= B.l3.in + 4 && frame < B.l3.out + 10) { fade = 1; name = 'Dadi'; outline = C.yellow; color = C.group[0]; }
        }
        if (i === UNCLE_A || i === UNCLE_B) {
          const sgn = i === UNCLE_A ? -1 : 1;
          const apart = ramp(frame, B.apart, 16, EASE.overshoot) * (1 - ramp(frame, B.l4.out, 14, EASE.smooth));
          x = mix(x, x + sgn * 2.6 * GX, apart);
          y = mix(y, y + sgn * 0.35 * GY, apart);
          if (frame >= B.l4.in + 4 && frame < B.l4.out + 10) { fade = 1; outline = C.coral; name = i === UNCLE_A ? 'Ramesh Mama' : 'Suresh Mama'; color = C.coral; }
        }
        // collapse towards centre for the title
        x = mix(x, 960, collapse); y = mix(y, 540, collapse);
        const op = o * fade * (1 - collapse);
        if (op <= 0.01) return null;
        return (
          <div key={i} style={{ position: 'absolute', left: x, top: y, transform: `translate(-50%, -50%) scale(${sc.toFixed(3)})`, opacity: op, zIndex: name ? 2 : 1 }}>
            {name ? <GuestChip name={name} color={color} size={34} outline={outline} /> : <div style={{ width: DOT, height: DOT, borderRadius: 99, background: color }} />}
          </div>
        );
      })}
      {/* "not speaking" mark between the uncles */}
      {(() => {
        const p = ramp(frame, B.apart + 8, 10, EASE.snappy) * (1 - ramp(frame, B.l4.out, 10));
        if (p <= 0) return null;
        const c = { x: (slot(UNCLE_A).x + slot(UNCLE_B).x) / 2, y: slot(UNCLE_A).y };
        return <div style={{ position: 'absolute', left: c.x - 7, top: c.y - 80 * p, width: 14, height: 160 * p, borderRadius: 7, background: C.coral, transform: 'rotate(18deg)', zIndex: 3 }} />;
      })()}
    </div>
  );
};

/** Pain kicker: text only, yellow slab with a blue offset shadow. */
const Kicker: React.FC = () => {
  const frame = useCurrentFrame();
  const B = S1_BEATS;
  const p = ramp(frame, B.kicker, 10, EASE.snappy);
  const out = ramp(frame, B.collapse - 2, 8, EASE.exit);
  if (p <= 0 || out >= 1) return null;
  return (
    <div
      style={{
        position: 'absolute', left: FX - 22, top: FY + (ROWS - 1) * GY + 52,
        transform: `translateY(${((1 - p) * 30).toFixed(1)}px)`, opacity: Math.min(1, p * 2) * (1 - out),
      }}
    >
      <div
        style={{
          background: C.yellow, color: C.onYellow, padding: '10px 22px', boxShadow: `8px 8px 0 ${C.blue}`,
          fontFamily: FONT.family, fontWeight: 900, fontSize: 46, lineHeight: 1.1, letterSpacing: '-0.01em', wordSpacing: '0.1em', textTransform: 'uppercase', whiteSpace: 'nowrap',
          clipPath: `inset(-20px calc(${((1 - p) * 100).toFixed(1)}% - 20px) -20px -20px)`,
        }}
      >
        Seating 120 guests by hand: hours.
      </div>
    </div>
  );
};

export const S01Hook: React.FC = () => {
  const B = S1_BEATS;
  return (
    <AbsoluteFill>
      <Backdrop light={{ x: 0.5, y: 0.6 }} />
      <Field />
      <Line a="Winter is" b="shaadi season." bColor={C.yellow} inF={B.l1.in} bF={B.l1.b} outF={B.l1.out} slam="b" />
      <Line a="120" b="guests." aColor={C.yellow} bColor={C.text} inF={B.l2.in} bF={B.l2.b} outF={B.l2.out} slam="a" />
      <Line a="Dadi." b="Draughty door." bColor={C.blueEdge} inF={B.l3.in} bF={B.l3.b} outF={B.l3.out} slam="a" />
      <Line a="2 uncles." b="Not speaking." bColor={C.coral} inF={B.l4.in} bF={B.l4.b} outF={B.l4.out} slam="a" />
      <Line a="4 cousins." b="RSVP late." bColor={C.yellow} inF={B.l5.in} bF={B.l5.b} outF={B.l5.out} slam="a" />
      <Kicker />
    </AbsoluteFill>
  );
};
