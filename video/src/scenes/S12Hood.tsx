// S12 Under the hood (4260-4800, 540f). Remotion-drawn architecture + cost tiles.
// Cards: glow-flyline-moves/flyline-arc (one yellow request dot travels the path, lighting
// each service as it arrives; it fans into the 4 Step Functions Map branches and joins again)
// for the diagram, slam-entrance-moves/score-slam for the cost tile. Tiles copy the app's
// scoreboard look (yellow / blue / outlined dark tiles).
// Layout: "UNDER THE HOOD" on top, the diagram spans ~90 % of the width (Browser outside the
// ap-south-1 / SAM boundary). At `lift` the diagram scales up into the top band and the cost
// tiles take the lower half; the headline has left by then.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { Backdrop } from '../components/Backdrop';
import { Caption } from '../components/Caption';
import { YellowSquare } from '../components/Brand';
import { RiseText } from '../components/Type';
import { C, FONT, alpha, hardShadow } from '../theme';
import { EASE, dampedSettle, mix, ramp } from '../lib/motion';
import type { SceneDef } from '../timeline';
import { LambdaGlyph, StepGlyph } from './S07Parts';

// Scene-local beats. Dot arrivals are on the VO's service names (Amplify, API Gateway,
// Lambda, Step Functions Express, DynamoDB); `join` = the 4 branches meet again.
export const S12_BEATS = {
  title: 4,
  boundary: 10,
  ghosts: 18,
  // v2: re-timed to the new S12 line (Kokoro guide, scene s): "...in one SAM template" 3.5-5.4,
  // "The fast solver runs first" 6.2-8.1 (Map x4 + PickBest), "about two cents..." 8.5-10.8,
  // "The exact solver steps in only when it's needed" 11.4-14.6 (decision -> CP-SAT tile).
  depart: 24, // dot leaves the browser
  arrive: { amp: 38, apigw: 58, lambda: 80, sfn: 176, join: 214, ddb: 228 },
  sam: 112,
  titleOut: 226,
  lift: 234,
  tiles: [258, 276, 298],
  caption2: 200, // caption 2 shows from caption2 + 70
  decide: 336, // "Hard rule broken?" pill + dashed branch off the Step Functions card
  cpsat: 356, // CP-SAT tile lands
  caption3: 380,
};
const B = S12_BEATS;

type NodeId = 'browser' | 'amp' | 'apigw' | 'lambda' | 'sfn' | 'ddb';
type Node = { id: NodeId; title: string; sub: string; x: number; w: number; h: number };
const CY = 520; // diagram centre line
const NODES: Node[] = [
  { id: 'browser', title: 'Browser', sub: 'Any device', x: 96, w: 200, h: 214 },
  { id: 'amp', title: 'Amplify', sub: 'Hosting', x: 338, w: 206, h: 214 },
  { id: 'apigw', title: 'API Gateway', sub: 'HTTP API', x: 584, w: 282, h: 214 },
  { id: 'lambda', title: 'Lambda', sub: 'API + solver', x: 906, w: 210, h: 214 },
  { id: 'sfn', title: 'Step Functions', sub: 'Express · Map ×4', x: 1156, w: 396, h: 452 },
  { id: 'ddb', title: 'DynamoDB', sub: 'TTL deletes', x: 1592, w: 236, h: 214 },
];
const node = (id: NodeId) => NODES.find((n) => n.id === id)!;
const BOUND = { x: 318, y: 254, w: 1538, h: 534 };
const arriveOf: Partial<Record<NodeId, number>> = { amp: B.arrive.amp, apigw: B.arrive.apigw, lambda: B.arrive.lambda, sfn: B.arrive.sfn, ddb: B.arrive.ddb };
const TRAVEL = 16; // frames per connector hop

// Step Functions branches (inside the sfn card, card-local px)
const LANE = { x: 78, w: 228, h: 52, gap: 68, top: 170 };
const laneCy = (i: number) => LANE.top + LANE.h / 2 + i * LANE.gap;
const WIN = 2;

// ---------- glyphs (simple drawn, 56 px) ----------
type G = { bg: string; fg: string };
const Tile: React.FC<{ g: G; children: React.ReactNode; size?: number }> = ({ g, children, size = 56 }) => (
  <svg width={size} height={size} viewBox="0 0 44 44" style={{ flex: 'none' }}>
    <rect x={0} y={0} width={44} height={44} rx={10} fill={g.bg} />
    {children}
  </svg>
);
const Glyph: React.FC<{ id: NodeId; g: G }> = ({ id, g }) => {
  const s = { fill: 'none', stroke: g.fg, strokeWidth: 3.5, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  if (id === 'lambda') return <LambdaGlyph size={56} bg={g.bg} fg={g.fg} />;
  if (id === 'sfn') return <StepGlyph size={56} bg={g.bg} fg={g.fg} />;
  return (
    <Tile g={g}>
      {id === 'browser' && (
        <>
          <rect x={8} y={10} width={28} height={24} rx={3} {...s} />
          <path d="M8 17 H36" {...s} />
          <circle cx={12.5} cy={13.6} r={1.4} fill={g.fg} />
          <circle cx={17} cy={13.6} r={1.4} fill={g.fg} />
        </>
      )}
      {id === 'amp' && <path d="M9 34 L20 10 L24 10 L35 34 M15 26 H29" {...s} />}
      {id === 'apigw' && <path d="M17 12 L8 22 L17 32 M27 12 L36 22 L27 32 M24 11 L20 33" {...s} />}
      {id === 'ddb' && (
        <>
          <ellipse cx={22} cy={12} rx={12} ry={4.5} {...s} />
          <path d="M10 12 V32 C10 38 34 38 34 32 V12 M10 22 C10 28 34 28 34 22" {...s} />
        </>
      )}
    </Tile>
  );
};

// ---------- request path ----------
type Pt = { x: number; y: number };
const right = (n: Node): Pt => ({ x: n.x + n.w, y: CY });
const left = (n: Node): Pt => ({ x: n.x, y: CY });
const HOPS: { from: NodeId; to: NodeId; at: number }[] = [
  { from: 'browser', to: 'amp', at: B.arrive.amp },
  { from: 'amp', to: 'apigw', at: B.arrive.apigw },
  { from: 'apigw', to: 'lambda', at: B.arrive.lambda },
  { from: 'lambda', to: 'sfn', at: B.arrive.sfn },
  { from: 'sfn', to: 'ddb', at: B.arrive.ddb },
];
const bez = (p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt => {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  };
};
// branch geometry in scene px
const sfn = node('sfn');
const sfnTop = CY - sfn.h / 2;
const FORK_T = { start: B.arrive.sfn, lanesAt: B.arrive.sfn + 10, lanesEnd: B.arrive.join - 10, join: B.arrive.join };
const fork = (i: number): [Pt, Pt, Pt, Pt] => {
  const a = left(sfn);
  const b = { x: sfn.x + LANE.x, y: sfnTop + laneCy(i) };
  return [a, { x: a.x + 40, y: a.y }, { x: b.x - 40, y: b.y }, b];
};
const join = (i: number): [Pt, Pt, Pt, Pt] => {
  const a = { x: sfn.x + LANE.x + LANE.w, y: sfnTop + laneCy(i) };
  const b = right(sfn);
  return [a, { x: a.x + 40, y: a.y }, { x: b.x - 40, y: b.y }, b];
};
const dPath = (p: [Pt, Pt, Pt, Pt]) => `M ${p[0].x} ${p[0].y} C ${p[1].x} ${p[1].y}, ${p[2].x} ${p[2].y}, ${p[3].x} ${p[3].y}`;

const Dot: React.FC<{ p: Pt; r?: number }> = ({ p, r = 13 }) => (
  <div
    style={{
      position: 'absolute', left: p.x - r, top: p.y - r, width: r * 2, height: r * 2, borderRadius: r, background: C.yellow,
      boxShadow: `0 0 0 5px ${alpha(C.yellow, 0.25)}, 0 0 28px ${alpha(C.yellow, 0.8)}`,
    }}
  />
);

const Connectors: React.FC = () => {
  const frame = useCurrentFrame();
  const ghost = ramp(frame, B.ghosts, 16, EASE.snappy);
  return (
    <>
      {HOPS.map((h) => {
        const a = right(node(h.from));
        const b = left(node(h.to));
        const fill = ramp(frame, h.at - TRAVEL, TRAVEL, EASE.linear);
        return (
          <div key={h.to} style={{ position: 'absolute', left: a.x, top: CY - 4, width: (b.x - a.x) * ghost, height: 8, borderRadius: 4, background: C.border, overflow: 'hidden' }}>
            <div style={{ width: `${fill * 100}%`, height: '100%', background: C.yellow }} />
          </div>
        );
      })}
    </>
  );
};

/** One yellow request dot on the path; inside Step Functions it splits into the 4 branches. */
const RequestDot: React.FC = () => {
  const frame = useCurrentFrame();
  const dots: Pt[] = [];
  for (const h of HOPS) {
    const t0 = h.at - TRAVEL;
    if (frame >= t0 && frame < h.at) {
      const a = right(node(h.from));
      const b = left(node(h.to));
      const t = EASE.swift((frame - t0) / TRAVEL);
      dots.push({ x: mix(a.x, b.x, t), y: CY });
    }
  }
  if (frame >= FORK_T.start && frame < FORK_T.join) {
    for (let i = 0; i < 4; i++) {
      if (frame < FORK_T.lanesAt) dots.push(bez(...fork(i), EASE.swift((frame - FORK_T.start) / (FORK_T.lanesAt - FORK_T.start))));
      else if (frame < FORK_T.lanesEnd) {
        const t = EASE.smooth((frame - FORK_T.lanesAt) / (FORK_T.lanesEnd - FORK_T.lanesAt));
        dots.push({ x: sfn.x + LANE.x + 20 + t * (LANE.w - 40), y: sfnTop + laneCy(i) });
      } else dots.push(bez(...join(i), EASE.swift((frame - FORK_T.lanesEnd) / (FORK_T.join - FORK_T.lanesEnd))));
    }
  }
  return (
    <>
      {dots.map((p, i) => (
        <Dot key={i} p={p} r={frame >= FORK_T.start && frame < FORK_T.join ? 10 : 13} />
      ))}
    </>
  );
};

const NodeCard: React.FC<{ n: Node; children?: React.ReactNode }> = ({ n, children }) => {
  const frame = useCurrentFrame();
  const idx = NODES.indexOf(n);
  const at = n.id === 'browser' ? B.ghosts - 6 : B.ghosts + idx * 4;
  const p = ramp(frame, at, 16, EASE.overshoot);
  const o = ramp(frame, at, 6, EASE.linear);
  if (o <= 0) return null;
  const arr = n.id === 'browser' ? B.depart - 8 : arriveOf[n.id]!;
  const lit = ramp(frame, arr, 8, EASE.snappy);
  const bump = frame >= arr ? 0.05 * Math.exp(-(frame - arr) / 5) * Math.cos((frame - arr) / 2.2) : 0;
  const flash = frame >= arr ? Math.max(0, 1 - (frame - arr) / 14) : 0;
  const g: G = lit > 0.5 ? { bg: C.yellow, fg: C.onYellow } : { bg: C.chip, fg: C.muted };
  return (
    <div
      style={{
        position: 'absolute', left: n.x, top: CY - n.h / 2, width: n.w, height: n.h, borderRadius: 20, background: C.card,
        border: `3px solid ${lit > 0 ? (flash > 0.05 ? C.yellow : C.borderStrong) : C.border}`, boxSizing: 'border-box', padding: '22px 22px', opacity: o,
        transform: `translateY(${(1 - p) * 40}px) scale(${(mix(0.92, 1, p) + bump).toFixed(4)})`,
        boxShadow: `0 24px 60px rgba(0,0,0,0.55)${flash > 0 ? `, 0 0 ${(36 * flash).toFixed(1)}px ${alpha(C.yellow, 0.5 * flash)}` : ''}`,
      }}
    >
      {n.id === 'sfn' ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <Glyph id={n.id} g={g} />
          <div>
            <div style={{ fontFamily: FONT.family, fontWeight: 800, fontSize: 36, color: C.text, lineHeight: 1.05, whiteSpace: 'nowrap' }}>{n.title}</div>
            <div style={{ fontFamily: FONT.family, fontWeight: 600, fontSize: 28, color: C.muted, marginTop: 6, whiteSpace: 'nowrap' }}>{n.sub}</div>
          </div>
        </div>
      ) : (
        <>
          <Glyph id={n.id} g={g} />
          <div style={{ fontFamily: FONT.family, fontWeight: 800, fontSize: 36, color: C.text, lineHeight: 1.05, whiteSpace: 'nowrap', marginTop: 22 }}>{n.title}</div>
          <div style={{ fontFamily: FONT.family, fontWeight: 600, fontSize: 28, color: C.muted, marginTop: 8, whiteSpace: 'nowrap' }}>{n.sub}</div>
        </>
      )}
      {children}
    </div>
  );
};

/** The 4 Map branches inside the Step Functions card (card-local px). */
const Branches: React.FC = () => {
  const frame = useCurrentFrame();
  const draw = ramp(frame, B.ghosts + 20, 18, EASE.swift);
  const runP = (i: number) => ramp(frame, FORK_T.lanesAt + i, FORK_T.lanesEnd - FORK_T.lanesAt, EASE.smooth);
  const win = ramp(frame, FORK_T.join - 4, 8, EASE.snappy);
  const toLocal = (p: [Pt, Pt, Pt, Pt]) => p.map((q) => ({ x: q.x - sfn.x, y: q.y - sfnTop })) as [Pt, Pt, Pt, Pt];
  return (
    <>
      <svg width={sfn.w} height={sfn.h} style={{ position: 'absolute', left: -3, top: -3, overflow: 'visible' }}>
        {[0, 1, 2, 3].map((i) => (
          <g key={i}>
            <path d={dPath(toLocal(fork(i)))} fill="none" stroke={frame >= FORK_T.start ? alpha(C.yellow, 0.85) : C.borderStrong} strokeWidth={4} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - draw} />
            <path d={dPath(toLocal(join(i)))} fill="none" stroke={frame >= FORK_T.lanesEnd ? alpha(C.yellow, 0.85) : C.borderStrong} strokeWidth={4} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - draw} />
          </g>
        ))}
      </svg>
      {[0, 1, 2, 3].map((i) => {
        const p = ramp(frame, B.ghosts + 24 + i * 3, 12, EASE.overshoot);
        const w = i === WIN ? win : 0;
        return (
          <div
            key={i}
            style={{
              position: 'absolute', left: LANE.x - 3, top: laneCy(i) - LANE.h / 2 - 3, width: LANE.w, height: LANE.h, borderRadius: 12, boxSizing: 'border-box',
              background: w > 0.5 ? C.yellow : C.surface, border: `2px solid ${w > 0.5 ? C.yellow : runP(i) > 0 ? C.blueEdge : C.border}`,
              boxShadow: w > 0.5 ? hardShadow(5, 5) : 'none', opacity: p, transform: `scale(${mix(0.8, 1, p)})`,
              display: 'flex', alignItems: 'center', gap: 12, padding: '0 12px', overflow: 'hidden',
            }}
          >
            <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${runP(i) * 100}%`, background: alpha(C.blue, w > 0.5 ? 0 : 0.35) }} />
            <LambdaGlyph size={32} bg={w > 0.5 ? C.onYellow : C.blue} fg={w > 0.5 ? C.yellow : C.text} />
            <div style={{ position: 'relative', fontFamily: FONT.family, fontWeight: 800, fontSize: 28, color: w > 0.5 ? C.onYellow : C.text, textTransform: 'uppercase', whiteSpace: 'nowrap' }}>Seed {i + 1}</div>
          </div>
        );
      })}
    </>
  );
};

// v2: dashed fallback branch in screen space, from the lifted Step Functions card (after PickBest)
// through a "Hard rule broken?" decision pill down to the CP-SAT tile. Lifted sfn card bottom
// edge: y = 250 + (746 - 250) * 0.7 - 184 = 413; its right edge x = 960 + (1552 - 960) * 0.7 = 1374.
const CpSatBranch: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < B.decide - 2) return null;
  const draw = ramp(frame, B.decide, 18, EASE.swift);
  const pill = ramp(frame, B.decide + 4, 12, EASE.overshoot);
  const d = 'M 1330 414 L 1330 462 L 1590 462 L 1590 504';
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <svg width={1920} height={1080} style={{ position: 'absolute', left: 0, top: 0 }}>
        <path d={d} fill="none" stroke={C.coral} strokeWidth={4} strokeDasharray="10 8" pathLength={1} />
        <path d={d} fill="none" stroke={C.bg} strokeWidth={8} pathLength={1} strokeDasharray={1} strokeDashoffset={-draw} />
      </svg>
      <div style={{
        position: 'absolute', left: 1460, top: 462, transform: `translate(-50%, -50%) scale(${pill})`, background: C.bg, border: `3px solid ${C.coral}`,
        borderRadius: 10, padding: '4px 14px 3px', fontFamily: FONT.family, fontWeight: 800, fontSize: 26, color: C.coral, whiteSpace: 'nowrap', textTransform: 'uppercase', letterSpacing: '0.03em',
      }}>Hard rule broken?</div>
    </AbsoluteFill>
  );
};

const CostTile: React.FC<{ x: number; w: number; at: number; label: string; value: string; unit?: string; tone: 'yellow' | 'blue' | 'dark'; slam?: boolean; top: number; vs?: number; sub?: string }> = ({ x, w, at, label, value, unit, tone, slam, top, vs = 104, sub }) => {
  const frame = useCurrentFrame();
  const t = frame - at;
  if (t < 0) return null;
  let sc: number, y: number, o: number;
  if (slam) {
    // score-slam: drops from 1.6x above the slot in 7f (ease-in), damped settle
    const drop = ramp(frame, at, 7, EASE.exit);
    sc = mix(1.6, 1, drop) + (t > 7 ? 0.04 * dampedSettle(t - 7, 0.11, 0.2) : 0);
    y = mix(-60, 0, drop);
    o = ramp(frame, at, 3, EASE.linear);
  } else {
    const p = ramp(frame, at, 16, EASE.snappy);
    sc = mix(0.94, 1, p); y = (1 - p) * 50; o = p;
  }
  const bg = tone === 'yellow' ? C.yellow : tone === 'blue' ? C.blue : C.surface;
  const fg = tone === 'yellow' ? C.onYellow : C.text;
  return (
    <div
      style={{
        position: 'absolute', left: x, top, width: w, height: 250, borderRadius: 24, background: bg, boxSizing: 'border-box',
        border: tone === 'dark' ? `3px solid ${C.yellow}` : 'none', padding: '28px 34px', opacity: o,
        transform: `translateY(${y}px) scale(${sc})`, boxShadow: tone === 'yellow' ? hardShadow(10, 10) : 'none',
      }}
    >
      <div style={{ fontFamily: FONT.family, fontWeight: 700, fontSize: 32, color: fg, opacity: tone === 'yellow' ? 0.85 : 0.9 }}>{label}</div>
      <div style={{ fontFamily: FONT.family, fontWeight: 900, fontSize: vs, color: tone === 'dark' ? C.yellow : fg, lineHeight: 1.05, marginTop: 14, letterSpacing: '-0.02em', whiteSpace: 'nowrap' }}>
        {value}
        {unit && <span style={{ fontSize: Math.round(vs / 2), fontWeight: 800, marginLeft: 12, letterSpacing: 0 }}>{unit}</span>}
      </div>
      {sub && <div style={{ fontFamily: FONT.family, fontWeight: 700, fontSize: 30, color: C.coral, marginTop: 16 }}>{sub}</div>}
    </div>
  );
};

export const S12Hood: React.FC<{ def: SceneDef }> = ({ def }) => {
  const frame = useCurrentFrame();
  const bound = ramp(frame, B.boundary, 26, EASE.swift);
  const regionP = ramp(frame, B.boundary + 8, 14, EASE.snappy);
  const samP = ramp(frame, B.sam, 14, EASE.overshoot);
  const samFlash = frame >= B.sam ? Math.max(0, 1 - (frame - B.sam) / 18) : 0;
  // lift: the whole diagram scales into the top band for the cost tiles
  const lift = ramp(frame, B.lift, 26, EASE.cam);
  const sc = mix(1, 0.7, lift);
  const ty = mix(0, -184, lift);
  const perim = 2 * (BOUND.w + BOUND.h);
  return (
    <AbsoluteFill>
      <Backdrop light={{ x: 0.5, y: 0.42 }} grid />
      {/* headline */}
      <div style={{ position: 'absolute', left: 96, top: 52 }}>
        <RiseText text="Under the hood" start={B.title} size={100} weight={900} exitAt={B.titleOut} />
      </div>
      <div style={{ position: 'absolute', inset: 0, transform: `translateY(${ty}px) scale(${sc})`, transformOrigin: '960px 250px' }}>
        {/* ap-south-1 / ONE SAM TEMPLATE boundary */}
        <svg width={1920} height={1080} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
          <rect
            x={BOUND.x} y={BOUND.y} width={BOUND.w} height={BOUND.h} rx={30} fill={alpha(C.yellow, 0.03 + 0.05 * samFlash)}
            stroke={C.yellow} strokeWidth={4 + 2 * samFlash} strokeDasharray="18 14" pathLength={perim}
            style={{ clipPath: `inset(0 ${((1 - bound) * 100).toFixed(2)}% 0 0)`, opacity: mix(0.75, 1, samP) }}
          />
        </svg>
        {/* region tab on the boundary's top edge */}
        <div
          style={{
            position: 'absolute', left: BOUND.x + 36, top: BOUND.y - 26, display: 'flex', alignItems: 'center', gap: 14, opacity: regionP,
            transform: `translateX(${(1 - regionP) * -30}px)`, background: C.bg, padding: '6px 16px', borderRadius: 10,
            fontFamily: FONT.family, fontWeight: 800, fontSize: 34, letterSpacing: '0.06em', textTransform: 'uppercase', color: C.text, lineHeight: 1.1,
          }}
        >
          <YellowSquare size={22} />
          AWS ap-south-1 <span style={{ color: C.muted }}>· Mumbai</span>
        </div>
        {/* ONE SAM TEMPLATE tag on the boundary's bottom edge */}
        <div
          style={{
            position: 'absolute', left: BOUND.x + BOUND.w - 40, top: BOUND.y + BOUND.h, transform: `translate(-100%, -50%) scale(${Math.max(0, samP).toFixed(3)})`,
            transformOrigin: '100% 50%', opacity: 1 - lift, background: C.yellow, color: C.onYellow, fontFamily: FONT.family, fontWeight: 900, fontSize: 34,
            padding: '10px 22px 9px', borderRadius: 10, textTransform: 'uppercase', letterSpacing: '0.04em', boxShadow: hardShadow(6, 6), whiteSpace: 'nowrap',
          }}
        >
          One SAM template
        </div>
        <Connectors />
        {NODES.map((n) => (
          <NodeCard key={n.id} n={n}>
            {n.id === 'sfn' && <Branches />}
          </NodeCard>
        ))}
        <RequestDot />
      </div>
      {/* cost tiles (measured, demo/cost-tuning.md) */}
      <CostTile x={120} w={360} top={506} at={B.tiles[0]} label="Lambda memory" value="1769" unit="MB" tone="dark" vs={84} />
      <CostTile x={500} w={360} top={506} at={B.tiles[1]} label="Median billed" value="237" unit="ms" tone="blue" vs={84} />
      <CostTile x={880} w={480} top={506} at={B.tiles[2]} label="Per 1000 solves" value="$0.0218" tone="yellow" slam vs={84} />
      <CpSatBranch />
      <CostTile x={1380} w={420} top={506} at={B.cpsat} label="CP-SAT: only on fallback" value="Exact solver" tone="dark" vs={52} sub="~18x the cost if run first" />
      <div
        style={{
          position: 'absolute', right: 120, bottom: 92, display: 'flex', alignItems: 'center', gap: 14, opacity: ramp(frame, B.tiles[2] + 24, 14, EASE.out),
          fontFamily: FONT.family, fontWeight: 700, fontSize: 30, color: C.muted,
        }}
      >
        <YellowSquare size={18} />
        Measured on the deployed solver · cost is an estimate
      </div>
      <Caption text={def.caption[0]} start={20} end={B.caption2 - 6} x={96} bottom={72} />
      {frame >= B.caption2 && <Caption text={def.caption[1]} start={B.caption2 + 70} end={B.caption3 - 6} x={120} bottom={72} tone="dark" />}
      {frame >= B.caption3 - 6 && <Caption text={def.caption[2]} start={B.caption3} end={def.duration - 6} x={120} bottom={72} />}
    </AbsoluteFill>
  );
};
