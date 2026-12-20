// Scene title card: eyebrow (yellow square + label) over an Archivo 900 uppercase
// headline that rises per character, with the app's dash row drawing underneath.
import React from 'react';
import { useCurrentFrame } from 'remotion';
import { C, FONT, TYPE } from '../theme';
import { EASE, ramp } from '../lib/motion';
import { RiseText, unitCount } from './Type';
import { DashRow, YellowSquare } from './Brand';

export const SceneTitle: React.FC<{
  eyebrow?: string;
  title: string;
  start?: number;
  size?: number;
  align?: 'left' | 'center';
  dashes?: boolean;
  exitAt?: number;
  color?: string;
}> = ({ eyebrow, title, start = 0, size = TYPE.h1, align = 'left', dashes = true, exitAt, color = C.text }) => {
  const frame = useCurrentFrame();
  const n = unitCount(title);
  const landed = start + n * 2 + 20;
  const eyeP = ramp(frame, start - 6, 12, EASE.out);
  const exitP = exitAt !== undefined ? ramp(frame, exitAt, 10, EASE.exit) : 0;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: align === 'center' ? 'center' : 'flex-start', gap: 22 }}>
      {eyebrow && (
        <div
          style={{
            display: 'flex', alignItems: 'center', gap: 14, opacity: eyeP * (1 - exitP),
            fontFamily: FONT.family, fontWeight: 800, fontSize: TYPE.label, letterSpacing: '0.1em', textTransform: 'uppercase', color: C.muted,
          }}
        >
          <YellowSquare size={22} />
          {eyebrow}
        </div>
      )}
      <RiseText text={title} start={start} size={size} weight={900} color={color} exitAt={exitAt} />
      {dashes && <div style={{ opacity: 1 - exitP }}><DashRow start={landed - 14} /></div>}
    </div>
  );
};
