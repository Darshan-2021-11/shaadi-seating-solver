// Step tracker for the product walk-through (S3-S11): a thin yellow progress bar across the
// top edge plus a numbered row of the app's own steps (CreatePage "Step 1 · Hall", GuestTabs
// step 2, ConstraintsPanel "Step 3 · Rules", SolvePanel "Step 4 · Seat them") and Share.
// The current step is a yellow slab with the blue offset shadow; done steps keep a yellow
// number, upcoming ones are muted. Rendered once at composition level (absolute frames).
import React from 'react';
import { useCurrentFrame } from 'remotion';
import { C, FONT, alpha, hardShadow } from '../theme';
import { EASE, mix, ramp } from '../lib/motion';

export const TRACK_FROM = 660; // S3 start
export const TRACK_TO = 4485; // S11 end

export const STEPS = ['Hall', 'Guests', 'Rules', 'Seat them', 'Share'] as const;

/** [absolute frame, step index]: the step that is current from that frame on. Single source for
 *  the SFX sync list in the hand-off report. S9 starts on Guests (the Mehta family is added on
 *  the guest list) and returns to Seat them when RECALCULATE comes on screen (S9 local 139). */
export const STEP_CHANGES: [number, number][] = [
  [660, 0], // S3 Events: new event form = Step 1 · Hall
  [1395, 1], // S5 Guests
  [1815, 2], // S6 Rules
  [2235, 3], // S7 Solve (Seat them), S8 Pin
  [2955, 1], // S9 Late RSVP: back on the guest list
  [3094, 3], // S9 recalculate -> plan (S9 local 139 = segment B start)
  [3405, 3], // S9b Chaos Cap: Seat them
  [4155, 4], // S11 Share
];

const stepAt = (f: number) => {
  let cur = STEP_CHANGES[0];
  for (const c of STEP_CHANGES) if (f >= c[0]) cur = c;
  return cur;
};

const SIZE = 26;

export const StepTracker: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < TRACK_FROM - 2 || frame > TRACK_TO + 2) return null;
  const inP = ramp(frame, TRACK_FROM, 14, EASE.snappy);
  const outP = ramp(frame, TRACK_TO - 12, 12, EASE.exit);
  const vis = inP * (1 - outP);
  if (vis <= 0) return null;
  const [since, cur] = stepAt(frame);
  const pop = ramp(frame, since, 10, EASE.overshoot);
  const progress = Math.min(1, Math.max(0, (frame - TRACK_FROM) / (TRACK_TO - TRACK_FROM)));
  // furthest step reached so far (S9 goes back to Guests, but Rules stays done)
  const reached = Math.max(...STEP_CHANGES.filter((c) => frame >= c[0]).map((c) => c[1]));
  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: vis }}>
      {/* soft top scrim so footage text under the tracker recedes */}
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: 140, background: `linear-gradient(180deg, ${alpha(C.bg, 0.8)} 0%, ${alpha(C.bg, 0.5)} 50%, ${alpha(C.bg, 0)} 100%)` }} />
      {/* progress bar: full-width track, yellow fill */}
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: 6, background: alpha('#ffffff', 0.1) }} />
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1920 * progress, height: 6, background: C.yellow, boxShadow: `0 0 12px ${alpha(C.yellow, 0.5)}` }} />
      <div
        style={{
          position: 'absolute', left: 96, top: 54, transform: `translateY(${(1 - inP) * -24}px)`, whiteSpace: 'nowrap',
          display: 'flex', alignItems: 'center', gap: 6, padding: 6, borderRadius: 16,
          background: alpha(C.bg, 0.92), border: `2px solid ${C.border}`, boxShadow: '0 14px 40px rgba(0,0,0,0.55)',
        }}
      >
        {STEPS.map((label, i) => {
          const on = i === cur;
          const done = !on && i <= reached;
          const s = on ? mix(0.9, 1, pop) : 1;
          return (
            <div
              key={label}
              style={{
                display: 'flex', alignItems: 'center', gap: 9, padding: '6px 13px 5px 7px', borderRadius: 11, whiteSpace: 'nowrap',
                background: on ? C.yellow : 'transparent', boxShadow: on ? hardShadow(4, 4) : 'none',
                transform: `scale(${s.toFixed(3)})`, marginRight: on ? 4 : 0,
                fontFamily: FONT.family, fontWeight: 900, fontSize: SIZE, lineHeight: 1, textTransform: 'uppercase', letterSpacing: '0.01em',
                color: on ? C.onYellow : done ? C.text : C.muted, opacity: on || done ? 1 : 0.6,
              }}
            >
              <span
                style={{
                  width: 30, height: 30, borderRadius: 15, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none',
                  fontSize: 22, fontWeight: 900,
                  background: on ? C.onYellow : done ? alpha(C.yellow, 0.16) : C.chip,
                  color: on ? C.yellow : done ? C.yellow : C.muted,
                }}
              >
                {i + 1}
              </span>
              {label}
            </div>
          );
        })}
      </div>
    </div>
  );
};
