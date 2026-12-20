// S13 Close (4800-5100, 300f).
// Cards: tension-camera-moves/pull-back-isolation (plan footage pulls back and fades) ->
// CTA card (logo-shrink-wordmark-lockup idea, as one centred card): wordmark, TRY IT LIVE,
// the live URL as a big pill, a QR code of the same URL (generated locally at render with
// the `qrcode` package), a recap row and the event line. Everything has landed by ~f214;
// the rest (> 2 s) is a still hold.
import React, { useMemo } from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import QRCode from 'qrcode';
import { Backdrop } from '../components/Backdrop';
import { BrowserStage, CamKey, wideKey } from '../components/BrowserFrame';
import { YellowSquare } from '../components/Brand';
import { RiseText } from '../components/Type';
import { C, EVENT_LINE, FONT, LIVE_URL, alpha, hardShadow } from '../theme';
import { EASE, mix, ramp } from '../lib/motion';
import { pickFootage, type Manifest } from '../footage';
import { byFile } from '../components/Shot';

export const QR_URL = `https://${LIVE_URL}`;

// Scene-local beats (SFX sheet: card = CTA landing, url = pill lands, qr, recap chips, event).
export const S13_BEATS = { pullEnd: 96, fadeFrame: 60, card: 92, word: 100, tryIt: 118, url: 128, qr: 142, recap: [164, 172, 180], event: 194, settled: 214 };

const CARD = { w: 1680, h: 800 };
const QR_MOD = 9; // px per module
const QR_QUIET = 4; // modules of quiet zone

const QrCode: React.FC<{ text: string; start: number }> = ({ text, start }) => {
  const frame = useCurrentFrame();
  const qr = useMemo(() => QRCode.create(text, { errorCorrectionLevel: 'M' }), [text]);
  const n = qr.modules.size;
  const total = (n + QR_QUIET * 2) * QR_MOD;
  const p = ramp(frame, start, 14, EASE.overshoot);
  const wipe = ramp(frame, start + 2, 16, EASE.swift); // diagonal reveal of the modules
  const rects: React.ReactNode[] = [];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if (!qr.modules.get(y, x)) continue;
      if ((x + y) / (2 * n - 2) > wipe) continue;
      rects.push(<rect key={`${x}-${y}`} x={(x + QR_QUIET) * QR_MOD} y={(y + QR_QUIET) * QR_MOD} width={QR_MOD} height={QR_MOD} fill={C.onYellow} />);
    }
  return (
    <div style={{ opacity: ramp(frame, start, 4, EASE.linear), transform: `scale(${mix(0.8, 1, p).toFixed(4)})`, transformOrigin: '50% 50%' }}>
      <svg width={total} height={total} viewBox={`0 0 ${total} ${total}`} shapeRendering="crispEdges" style={{ display: 'block', borderRadius: 18, boxShadow: hardShadow(8, 8) }}>
        <rect x={0} y={0} width={total} height={total} rx={18} fill={C.yellow} />
        {rects}
      </svg>
    </div>
  );
};

const RecapChip: React.FC<{ text: string; at: number; tone?: 'mint' | 'yellow' | 'plain' }> = ({ text, at, tone = 'plain' }) => {
  const frame = useCurrentFrame();
  const p = ramp(frame, at, 14, EASE.overshoot);
  const dot = tone === 'mint' ? C.mint : tone === 'yellow' ? C.yellow : C.blueEdge;
  return (
    <div
      style={{
        display: 'flex', alignItems: 'center', gap: 12, padding: '12px 22px 11px 18px', borderRadius: 999, background: C.surface, border: `2px solid ${C.border}`,
        opacity: ramp(frame, at, 5, EASE.linear), transform: `translateY(${(1 - p) * 18}px) scale(${mix(0.9, 1, p).toFixed(4)})`,
        fontFamily: FONT.family, fontWeight: 800, fontSize: 32, color: C.text, whiteSpace: 'nowrap', lineHeight: 1.1,
      }}
    >
      <span style={{ width: 14, height: 14, borderRadius: 7, background: dot, flex: 'none' }} />
      {text}
    </div>
  );
};

export const S13Close: React.FC<{ manifest: Manifest }> = ({ manifest }) => {
  const frame = useCurrentFrame();
  const B = S13_BEATS;
  // same solved plan as S7 seg B / S8 (s7-solve.mp4 held at 4.6 s); still-plan-top.png is a different solve
  const solve = byFile(manifest, 's7-solve.mp4');
  const entry = solve ?? pickFootage(manifest, 'S13') ?? pickFootage(manifest, 'S7');
  const w = wideKey(0, entry, 0.84);
  const keys: CamKey[] = [
    { ...w, frame: 0, zoom: 1.0 },
    { ...w, frame: B.pullEnd, zoom: 0.42 },
  ];
  const fade = ramp(frame, B.fadeFrame, 28, EASE.smooth);
  const cardP = ramp(frame, B.card, 18, EASE.overshoot);
  const cardO = ramp(frame, B.card, 6, EASE.linear);
  const tryP = ramp(frame, B.tryIt, 12, EASE.snappy);
  const urlP = ramp(frame, B.url, 14, EASE.overshoot);
  const evP = ramp(frame, B.event, 14, EASE.snappy);
  return (
    <AbsoluteFill>
      <Backdrop light={{ x: 0.5, y: 0.45 }} />
      {fade < 1 && (
        <AbsoluteFill style={{ opacity: 1 - fade }}>
          <BrowserStage entry={entry} keys={keys} placeholder="Seating plan" {...(solve ? { trimBefore: 138, freezeAt: 0 } : {})} />
        </AbsoluteFill>
      )}
      {/* CTA card */}
      <div
        style={{
          position: 'absolute', left: (1920 - CARD.w) / 2, top: (1080 - CARD.h) / 2, width: CARD.w, height: CARD.h, boxSizing: 'border-box',
          borderRadius: 36, background: C.card, border: `3px solid ${C.border}`, boxShadow: '0 50px 140px rgba(0,0,0,0.85)',
          opacity: cardO, transform: `translateY(${(1 - cardP) * 60}px) scale(${mix(0.9, 1, cardP).toFixed(4)})`, transformOrigin: '50% 50%',
          padding: '56px 72px 0', display: 'flex', flexDirection: 'column',
        }}
      >
        {/* wordmark */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 26 }}>
          <YellowSquare size={52} style={{ transform: `scale(${ramp(frame, B.word - 4, 12, EASE.overshoot).toFixed(3)})` }} />
          <RiseText text="Shaadi Seating" start={B.word} size={84} weight={900} />
          <RiseText text="Solver" start={B.word + 8} size={84} weight={900} color={C.yellow} />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 44, flex: 1 }}>
          {/* left column: TRY IT LIVE, URL pill, recap */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 30 }}>
            <div
              style={{
                display: 'flex', alignItems: 'center', gap: 16, opacity: tryP, transform: `translateX(${(1 - tryP) * -24}px)`,
                fontFamily: FONT.family, fontWeight: 900, fontSize: 44, letterSpacing: '0.1em', textTransform: 'uppercase', color: C.yellow,
              }}
            >
              Try it live
              <svg width={44} height={30} viewBox="0 0 44 30" style={{ flex: 'none' }}>
                <path d="M2 15 H38 M26 3 L40 15 L26 27" fill="none" stroke={C.yellow} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div
              style={{
                alignSelf: 'flex-start', padding: '20px 36px 18px', borderRadius: 999, background: C.yellow, color: C.onYellow,
                boxShadow: hardShadow(8, 8), opacity: ramp(frame, B.url, 4, EASE.linear),
                transform: `scale(${mix(0.85, 1, urlP).toFixed(4)})`, transformOrigin: '0% 50%',
                fontFamily: FONT.family, fontWeight: 800, fontSize: 50, letterSpacing: '0.005em', whiteSpace: 'nowrap', lineHeight: 1.1,
              }}
            >
              {LIVE_URL}
            </div>
            <div style={{ display: 'flex', gap: 16, marginTop: 14 }}>
              <RecapChip text="120 guests" at={B.recap[0]} />
              <RecapChip text="0 rules broken" at={B.recap[1]} tone="mint" />
              <RecapChip text="~2¢ per 1000 solves" at={B.recap[2]} tone="yellow" />
            </div>
          </div>
          {/* right column: QR */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
            <QrCode text={QR_URL} start={B.qr} />
            <div style={{ opacity: ramp(frame, B.qr + 10, 12, EASE.out), fontFamily: FONT.family, fontWeight: 800, fontSize: 28, letterSpacing: '0.1em', textTransform: 'uppercase', color: C.muted }}>
              Scan to open
            </div>
          </div>
        </div>
        {/* event line */}
        <div
          style={{
            margin: '0 -72px', padding: '24px 72px 26px', borderTop: `2px solid ${C.border}`, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 18,
            opacity: evP, background: alpha(C.yellow, 0.04), borderRadius: '0 0 33px 33px',
            fontFamily: FONT.family, fontWeight: 800, fontSize: 38, letterSpacing: '0.02em', color: C.text,
          }}
        >
          <YellowSquare size={22} />
          {EVENT_LINE}
        </div>
      </div>
    </AbsoluteFill>
  );
};
