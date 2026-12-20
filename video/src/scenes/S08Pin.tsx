// S8 Pin (2820-3120, 300f). Card: effects/fui-hud-moves (reticle-lock-on).
// Four yellow L-brackets fly in, overshoot-shrink (2.2 -> 0.94 -> 1) and bite onto
// Omprakash ji's chip on T1 (bite frame = lock), the rest of the page dims slightly and a
// label pops above. When the real footage pins him, the label flips to "Pinned to T1".
// Footage s8-pin.mp4 from 1.0 s at 1x. Caption sits bottom-right: the action is lower-left
// and the scoreboard values are at the top.
import React from 'react';
import { Sequence, interpolate, Easing } from 'remotion';
import { focusAt, safeKeys, wideKey } from '../components/BrowserFrame';
import { HighlightRing } from '../components/Cursor';
import { Shot, byFile, clipFrame, type ShotHelpers } from '../components/Shot';
import { C, FONT, alpha } from '../theme';
import { EASE, mix, ramp } from '../lib/motion';
import type { Manifest } from '../footage';
import type { SceneDef } from '../timeline';
import { ProductScene } from './ProductScene';
import { S8T, tapOn } from '../targets';

const TRIM = 1.0;
const RATE = 1;
const at = (t: number) => clipFrame(t, TRIM, RATE);

const T = S8T.omprakash; // measured chip rect (footage px), incl. the elder icon at its right end
const FLY_IN = 22, FLY_END = 32, SHRINK0 = 28, UNDER = 46, LOCK = 52, OUT = 232;
const ARM = 30, THICK = 5, PAD = 13; // PAD: screen px from the chip edge to the bracket outer edge at lock (8 px clear inside the 5 px stroke)
const clamp = { extrapolateLeft: 'clamp' as const, extrapolateRight: 'clamp' as const };

const Reticle: React.FC<{ h: ShotHelpers; pinnedAt: number }> = ({ h, pinnedAt }) => {
  const { frame } = h;
  if (frame < FLY_IN || frame > OUT + 10) return null;
  const b = h.box(T); // shared footage-rect -> screen mapping (same as rings and cursor)
  const c = { x: b.cx, y: b.cy };
  const fly = interpolate(frame, [FLY_IN, FLY_END], [1, 0], { easing: Easing.out(Easing.cubic), ...clamp });
  const shrink = frame < UNDER ? mix(2.2, 0.94, ramp(frame, SHRINK0, UNDER - SHRINK0, EASE.swift)) : mix(0.94, 1, ramp(frame, UNDER, LOCK - UNDER, EASE.out));
  const bite = interpolate(frame, [LOCK, LOCK + 1, LOCK + 5], [0, 1, 0], clamp);
  const hw = (b.w / 2 + PAD) * shrink - 5 * bite;
  const hh = (b.h / 2 + PAD) * shrink - 5 * bite;
  const ox = fly * 700, oy = fly * 380;
  const out = ramp(frame, OUT, 10, EASE.exit);
  const labelT = interpolate(frame, [LOCK + 2, LOCK + 12], [0, 1], { easing: Easing.out(Easing.back(1.8)), ...clamp });
  const pinned = frame >= pinnedAt;
  const flip = ramp(frame, pinnedAt, 8, EASE.snappy);
  const corners = [
    { x: -1, y: -1 }, { x: 1, y: -1 }, { x: -1, y: 1 }, { x: 1, y: 1 },
  ];
  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: 1 - out }}>
      {/* focus dimming is the shot's Spotlight now (one dim layer, no double-up) */}
      {corners.map((k, i) => (
        <div key={i} style={{ position: 'absolute', left: c.x + ox + k.x * hw, top: c.y + oy + k.y * hh, transform: `scale(${-k.x}, ${-k.y})`, transformOrigin: '0 0' }}>
          <div style={{ position: 'absolute', left: -2, top: -2, width: ARM + 4, height: THICK + 4, borderRadius: 4, background: C.bg }} />
          <div style={{ position: 'absolute', left: -2, top: -2, width: THICK + 4, height: ARM + 4, borderRadius: 4, background: C.bg }} />
          <div style={{ position: 'absolute', left: 0, top: 0, width: ARM, height: THICK, borderRadius: 3, background: C.yellow }} />
          <div style={{ position: 'absolute', left: 0, top: 0, width: THICK, height: ARM, borderRadius: 3, background: C.yellow }} />
        </div>
      ))}
      {frame >= LOCK + 2 && (
        <div
          style={{
            position: 'absolute', left: c.x - hw, top: c.y - hh - 22, transform: `translateY(-100%) scale(${labelT})`, transformOrigin: '0 100%',
            display: 'flex', alignItems: 'center', gap: 14, whiteSpace: 'nowrap', padding: '10px 18px 9px', borderRadius: 12,
            background: pinned ? C.yellow : C.card, border: `2px solid ${pinned ? C.yellow : C.border}`,
            boxShadow: pinned ? `6px 6px 0 0 ${C.blue}` : '0 16px 40px rgba(0,0,0,0.6)',
            fontFamily: FONT.family, fontWeight: 900, fontSize: 34, textTransform: 'uppercase', color: pinned ? C.onYellow : C.text,
          }}
        >
          <span style={{ width: 14, height: 14, borderRadius: 7, background: pinned ? C.onYellow : C.yellow, transform: `scale(${pinned ? mix(1.6, 1, flip) : 1})` }} />
          {pinned ? 'Pinned to T1' : 'Omprakash ji'}
          <span style={{ fontFamily: FONT.mono, fontSize: 24, fontWeight: 700, opacity: 0.7, padding: '3px 8px', borderRadius: 6, background: pinned ? alpha(C.onYellow, 0.12) : alpha('#fff', 0.08) }}>
            {pinned ? 'LOCKED' : 'T1'}
          </span>
        </div>
      )}
    </div>
  );
};

export const S08Pin: React.FC<{ def: SceneDef; manifest: Manifest; debug?: boolean }> = ({ def, manifest, debug }) => {
  const e = byFile(manifest, 's8-pin.mp4');
  const keys = safeKeys([
    wideKey(0, e, 0.86),
    focusAt(34, e, 470, 960, 1.45, 820, 700), // T1: Omprakash ji's chip (clamped to the page bottom)
    focusAt(196, e, 470, 960, 1.45, 820, 700),
    focusAt(224, e, 1300, 455, 1.3, 1100, 560), // scoreboard: "Pinned guests in place"
    focusAt(def.duration, e, 1300, 455, 1.3, 1100, 560),
  ], e);
  return (
    <ProductScene def={def} debug={debug} captionFrom={64} captionTo={247} captionRight={96}>
      <Sequence durationInFrames={def.duration}>
        <Shot
          entry={e}
          trim={TRIM}
          rate={RATE}
          keys={keys}
          taps={[
            tapOn(S8T.omprakash, { t: 3.25, click: false }), // chip hover reveals its pin button at 3.27 s (manifest 2.56 is before the real cursor got there)
            { t: 5.36, x: 529, y: 1004 }, // pin button (glyph 525-533); hover-yellow 4.97 s, pressed 5.37 s, pinned (yellow) 5.57 s
          ]}
          cursorOut={at(7.0)}
          page={
            <>
              <HighlightRing rect={S8T.pinnedTile} start={at(8.4)} radius={14} />
            </>
          }
          spots={[
            { rect: S8T.omprakash, from: LOCK - 2, to: 200, pad: 12, radius: 16 }, // pin button sits inside the chip (glyph x 525-533)
            { rect: S8T.pinnedTile, from: at(8.4), to: def.duration - 4, pad: 10, radius: 18 },
          ]}
          screen={(h) => <Reticle h={h} pinnedAt={at(5.57)} />}
        />
      </Sequence>
    </ProductScene>
  );
};
