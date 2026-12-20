// S7 pieces: the Step Functions inset (bezier-source-converge-merge), the AWS tag chip and
// the scoreboard tile pop (count-up over the real tiles, measured in src/targets.ts S7Score).
import React from 'react';
import { Img, staticFile, useCurrentFrame } from 'remotion';
import { PulseOutline } from '../components/Shot';
import { S7Score } from '../targets';
import { C, FONT, alpha, hardShadow } from '../theme';
import { EASE, mix, ramp } from '../lib/motion';

// ---------- inset: Step Functions Express Map x4 on Lambda -> best plan ----------
// 1.4x the first cut (790x600 -> 1100x780), labels >= 30 px.
export const INSET = { x: 772, y: 156, w: 1100, h: 700 }; // top clears the chapter nav (screen y < 140)
const LANES = 4;
export const WIN = 2; // winning lane (seed 3)
const MAPN = { x: 40, y: 335, w: 168, h: 130 };
const LANE = { x: 292, w: 404, h: 92 };
const laneCy = (i: number) => 400 + (i - 1.5) * 112;
const MERGE = { x: 840, y: 310, w: 220, h: 180 };
const BARS = [0.78, 0.84, 0.95, 0.8];

type P = { x: number; y: number };
const bez = (p0: P, p1: P, p2: P, p3: P, t: number): P => {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  };
};
const fanPts = (i: number): [P, P, P, P] => {
  const a = { x: MAPN.x + MAPN.w, y: MAPN.y + MAPN.h / 2 };
  const b = { x: LANE.x, y: laneCy(i) };
  return [a, { x: a.x + 50, y: a.y }, { x: b.x - 50, y: b.y }, b];
};
const joinPts = (i: number): [P, P, P, P] => {
  const a = { x: LANE.x + LANE.w, y: laneCy(i) };
  const b = { x: MERGE.x, y: MERGE.y + MERGE.h / 2 };
  return [a, { x: a.x + 80, y: a.y }, { x: b.x - 80, y: b.y }, b];
};
const d = (p: [P, P, P, P]) => `M ${p[0].x} ${p[0].y} C ${p[1].x} ${p[1].y}, ${p[2].x} ${p[2].y}, ${p[3].x} ${p[3].y}`;

/** Simple drawn Lambda glyph: rounded tile with a lambda stroke. */
export const LambdaGlyph: React.FC<{ size?: number; bg?: string; fg?: string }> = ({ size = 44, bg = C.blue, fg = C.text }) => (
  <svg width={size} height={size} viewBox="0 0 44 44" style={{ flex: 'none' }}>
    <rect x={0} y={0} width={44} height={44} rx={10} fill={bg} />
    <path d="M12 10 H18 L31 34 M22 21 L13 34" fill="none" stroke={fg} strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** Step Functions glyph: three state boxes joined by a branch. */
export const StepGlyph: React.FC<{ size?: number; bg?: string; fg?: string }> = ({ size = 44, bg = C.yellow, fg = C.onYellow }) => (
  <svg width={size} height={size} viewBox="0 0 44 44" style={{ flex: 'none' }}>
    <rect x={0} y={0} width={44} height={44} rx={10} fill={bg} />
    <rect x={16} y={7} width={12} height={9} rx={2} fill={fg} />
    <rect x={6} y={28} width={12} height={9} rx={2} fill={fg} />
    <rect x={26} y={28} width={12} height={9} rx={2} fill={fg} />
    <path d="M22 16 V22 M12 28 V22 H32 V28" fill="none" stroke={fg} strokeWidth={3} strokeLinejoin="round" />
  </svg>
);

export const SolveInset: React.FC<{ start: number; decide: number; outAt: number; end: number }> = ({ start, decide, outAt, end }) => {
  const frame = useCurrentFrame();
  const f = frame - start;
  if (frame < start - 1 || frame > end) return null;
  const inP = ramp(f, 0, 16, EASE.overshoot);
  const outP = ramp(frame, outAt, end - outAt, EASE.exit);
  const dl = decide - start; // local decide
  const winP = ramp(f, dl, 10, EASE.snappy);
  const flash = f >= dl ? Math.max(0, 1 - (f - dl) / 9) : 0; // white flash on the winner card
  const burst = ramp(f, dl, 18, EASE.out);
  const mergeP = ramp(f, dl + 6, 14, EASE.overshoot);
  const T = { fontFamily: FONT.family, textTransform: 'uppercase' as const, lineHeight: 1 };
  return (
    <div
      style={{
        position: 'absolute', left: INSET.x, top: INSET.y, width: INSET.w, height: INSET.h, borderRadius: 28, background: C.card,
        border: `3px solid ${C.border}`, boxShadow: '0 40px 120px rgba(0,0,0,0.85)', overflow: 'hidden',
        opacity: inP > 0 ? 1 : 0,
        transform: `translate(${outP * 1180}px, ${(1 - inP) * 70}px) scale(${mix(0.94, 1, inP)})`, transformOrigin: '50% 0%',
      }}
    >
      {/* header */}
      <div style={{ position: 'absolute', left: 40, top: 32, display: 'flex', alignItems: 'center', gap: 18, ...T, fontWeight: 900, fontSize: 42, letterSpacing: '0.02em', color: C.text }}>
        <StepGlyph size={48} />
        Step Functions Express · Map ×4
      </div>
      <div style={{ position: 'absolute', left: 106, top: 96, fontFamily: FONT.family, fontWeight: 600, fontSize: 32, color: C.muted }}>
        4 searches in parallel on Lambda
      </div>
      <svg width={INSET.w} height={INSET.h} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
        {Array.from({ length: LANES }).map((_, i) => {
          const fan = ramp(f, 8 + i * 3, 18, EASE.swift);
          const join = ramp(f, 26 + i * 3, 22, EASE.swift);
          const won = i === WIN;
          const lose = won ? 0 : winP;
          const col = won && winP > 0 ? C.yellow : C.blueEdge;
          return (
            <g key={i} opacity={1 - lose * 0.65}>
              <path d={d(fanPts(i))} fill="none" stroke={won && winP > 0 ? C.yellow : C.borderStrong} strokeWidth={4} strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - fan} />
              <path
                d={d(joinPts(i))} fill="none" stroke={col} strokeWidth={won ? mix(5, 10, winP) : 5} strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - join}
                style={won && winP > 0 ? { filter: `drop-shadow(0 0 ${(12 * winP).toFixed(1)}px ${alpha(C.yellow, 0.75)})` } : undefined}
              />
            </g>
          );
        })}
        {/* packets on the fan-out, then on each lane's join until the decision */}
        {Array.from({ length: LANES }).map((_, i) =>
          [0, 1, 2].map((k) => {
            const period = 32 + i * 3;
            const ph = (f - 34 - k * (period / 3) - i * 5) / period;
            if (f < 34 || ph < 0) return null;
            if (f >= dl + (i === WIN ? 30 : 0)) return null;
            const p = bez(...joinPts(i), ph % 1);
            return <circle key={`${i}-${k}`} cx={p.x} cy={p.y} r={8} fill={i === WIN && winP > 0 ? C.yellow : C.text} opacity={0.9} />;
          }),
        )}
      </svg>
      {/* map node */}
      {(() => {
        const p = ramp(f, 2, 14, EASE.overshoot);
        return (
          <div
            style={{
              position: 'absolute', left: MAPN.x, top: MAPN.y, width: MAPN.w, height: MAPN.h, borderRadius: 18, background: C.surface,
              border: `3px solid ${C.borderStrong}`, boxSizing: 'border-box', opacity: p, transform: `scale(${mix(0.8, 1, p)})`,
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10,
            }}
          >
            <div style={{ ...T, fontWeight: 900, fontSize: 40, color: C.text }}>Map</div>
            <div style={{ ...T, fontWeight: 800, fontSize: 30, color: C.muted }}>×4</div>
          </div>
        );
      })()}
      {/* lanes: seed n on Lambda */}
      {Array.from({ length: LANES }).map((_, i) => {
        const p = ramp(f, 12 + i * 4, 14, EASE.overshoot);
        const won = i === WIN && winP > 0;
        const lose = i !== WIN ? winP : 0;
        const prog = Math.min(1, Math.max(0, (f - 30) / Math.max(1, dl - 30)));
        const bar = mix(0.12, BARS[i], 1 - Math.pow(1 - prog, 2));
        const pulse = i === WIN ? 1 + 0.06 * Math.sin(Math.min(1, burst) * Math.PI) : 1;
        return (
          <div key={i} style={{ position: 'absolute', left: LANE.x, top: laneCy(i) - LANE.h / 2, width: LANE.w, height: LANE.h }}>
            {i === WIN && f >= dl && burst < 1 && (
              <div
                style={{
                  position: 'absolute', inset: 0, borderRadius: 16, border: `4px solid ${C.yellow}`,
                  transform: `scale(${mix(1, 1.22, burst)})`, opacity: 1 - burst,
                }}
              />
            )}
            <div
              style={{
                position: 'absolute', inset: 0, borderRadius: 16, boxSizing: 'border-box',
                background: won ? C.yellow : C.surface, border: `3px solid ${won ? C.yellow : C.border}`,
                boxShadow: won ? hardShadow(7, 7) : 'none', opacity: p * (1 - lose * 0.5), transform: `scale(${(mix(0.8, 1, p) * pulse).toFixed(4)})`,
                display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '0 20px', gap: 10, overflow: 'hidden',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <LambdaGlyph size={40} bg={won ? C.onYellow : C.blue} fg={won ? C.yellow : C.text} />
                <div style={{ ...T, fontWeight: 900, fontSize: 32, color: won ? C.onYellow : C.text }}>Lambda</div>
                <div style={{ ...T, marginLeft: 'auto', fontWeight: 800, fontSize: 30, color: won ? C.onYellow : C.muted }}>Seed {i + 1}</div>
              </div>
              <div style={{ height: 10, borderRadius: 5, background: won ? alpha(C.onYellow, 0.2) : C.chip, overflow: 'hidden' }}>
                <div style={{ width: `${bar * 100}%`, height: '100%', background: won ? C.onYellow : C.blueEdge }} />
              </div>
              {flash > 0 && i === WIN && <div style={{ position: 'absolute', inset: 0, background: '#ffffff', opacity: flash * 0.85 }} />}
            </div>
          </div>
        );
      })}
      {/* merge node */}
      <div
        style={{
          position: 'absolute', left: MERGE.x, top: MERGE.y, width: MERGE.w, height: MERGE.h, borderRadius: 22, boxSizing: 'border-box',
          background: mergeP > 0 ? C.yellow : C.surface, border: `3px solid ${mergeP > 0 ? C.yellow : C.border}`,
          boxShadow: mergeP > 0 ? `${hardShadow(8, 8)}, 0 0 ${(44 * mergeP).toFixed(1)}px ${alpha(C.yellow, 0.35)}` : 'none',
          transform: `scale(${mix(0.92, 1, mergeP > 0 ? mergeP : ramp(f, 24, 14, EASE.snappy))})`,
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6,
          ...T, fontWeight: 900, fontSize: 42, color: mergeP > 0 ? C.onYellow : C.muted,
        }}
      >
        <span>Best</span>
        <span>plan</span>
      </div>
      <div
        style={{
          position: 'absolute', left: 40, right: 40, bottom: 28, display: 'flex', alignItems: 'center', gap: 14, opacity: ramp(f, dl + 12, 12, EASE.out),
          fontFamily: FONT.family, fontWeight: 700, fontSize: 34, color: C.text,
        }}
      >
        <span style={{ width: 16, height: 16, borderRadius: 8, background: C.yellow }} />
        Keeps the highest-scoring search
      </div>
      {/* whole-card yellow wash on the decision */}
      {flash > 0 && <div style={{ position: 'absolute', inset: 0, background: C.yellow, opacity: flash * 0.12, pointerEvents: 'none' }} />}
    </div>
  );
};

// ---------- scoreboard pop (page space, footage px) ----------
const SB_SRC = 'footage/s7-scoreboard-f138.png'; // s7-solve.mp4 clip frame 138 = the seg-B freeze frame
const CARD_FILL = [20, 20, 20];
const TILE_BG = ['rgb(29,29,29)', 'rgb(253,212,9)', 'rgb(40,80,253)', 'rgb(29,29,29)'];
const TILE_FG = [C.yellow, C.onYellow, C.text, C.text];
// count-up targets = the values in the footage (13/14, 99%, 0 rules broken, 2/2)
const COUNT: { to: number; fmt: (n: number) => string }[] = [
  { to: 0, fmt: (n) => `${n}` },
  { to: 13, fmt: (n) => `${n}/14` },
  { to: 99, fmt: (n) => `${n}%` },
  { to: 2, fmt: (n) => `${n}/2` },
];
const COUNT_DUR = 18;

/** Hides the four real tiles behind the card fill (dimmed like the page when `dim` > 0). */
export const ScoreboardHide: React.FC<{ from: number; to?: number; fadeIn?: number; dim?: number }> = ({ from, to = 1e9, fadeIn = 0, dim = 0 }) => {
  const frame = useCurrentFrame();
  if (frame < from || frame >= to) return null;
  const c = CARD_FILL.map((v) => Math.round(mix(v, 10, dim)));
  const a = S7Score.area;
  const o = fadeIn > 0 ? ramp(frame, from, fadeIn, EASE.linear) : 1;
  return <div style={{ position: 'absolute', left: a.x, top: a.y, width: a.w, height: a.h, background: `rgb(${c.join(',')})`, opacity: o }} />;
};

/** The real tiles pop back one by one (cropped from the freeze frame) and count up to their value. */
export const ScoreboardPop: React.FC<{ pops: number[]; pulseAt: number; pulseEnd: number }> = ({ pops, pulseAt, pulseEnd }) => {
  const frame = useCurrentFrame();
  return (
    <>
      <ScoreboardHide from={0} />
      {S7Score.tiles.map((t, i) => {
        const at = pops[i];
        if (frame < at) return null;
        const p = ramp(frame, at, 12, EASE.overshoot);
        const o = ramp(frame, at, 4, EASE.linear);
        const cnt = ramp(frame, at + 2, COUNT_DUR, EASE.out);
        const n = Math.round(COUNT[i].to * cnt);
        const reveal = ramp(frame, at + 2 + COUNT_DUR, 5, EASE.linear); // hand back to the real number
        const v = t.value;
        const top = v.y - 9; // line box top for Archivo 900 48 px / 1.1 (cap top sits ~9 px lower)
        return (
          <div
            key={t.x}
            style={{
              position: 'absolute', left: t.x, top: t.y, width: t.w, height: t.h, overflow: 'hidden', borderRadius: 20, opacity: o,
              transform: `scale(${mix(0.55, 1, p).toFixed(4)})`, transformOrigin: '50% 60%',
            }}
          >
            <Img src={staticFile(SB_SRC)} style={{ position: 'absolute', left: -t.x, top: -t.y, width: 1920, height: 1080, maxWidth: 'none' }} />
            {i > 0 && reveal < 1 && (
              <div style={{ position: 'absolute', left: 10, top: v.y - t.y - 7, width: t.w - 20, height: v.h + 14, background: TILE_BG[i], opacity: 1 - reveal }}>
                <div
                  style={{
                    position: 'absolute', left: t.x + 18 - (t.x + 10), top: top - (v.y - 7), fontFamily: FONT.family, fontWeight: 900, fontSize: 48, lineHeight: 1.1,
                    fontVariantNumeric: 'tabular-nums', color: TILE_FG[i], whiteSpace: 'nowrap',
                  }}
                >
                  {COUNT[i].fmt(n)}
                </div>
              </div>
            )}
          </div>
        );
      })}
      <PulseOutline rect={S7Score.tiles[0]} start={pulseAt} end={pulseEnd} color={C.mint} radius={20} pad={5} stroke={4} />
    </>
  );
};
