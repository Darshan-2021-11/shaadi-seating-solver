// Guest chip in the app's chip style (b): dark chip, coloured group dot, white text.
import React from 'react';
import { C, FONT } from '../theme';

export const GuestChip: React.FC<{
  name?: string;
  color?: string;
  size?: number; // font size
  outline?: string; // rule outline (coral apart / mint together / yellow focus)
  style?: React.CSSProperties;
}> = ({ name, color = C.group[0], size = 32, outline, style }) => {
  const dot = Math.round(size * 0.5);
  if (!name)
    return (
      <div style={{ width: size * 1.1, height: size * 1.1, borderRadius: 999, background: C.chip, display: 'flex', alignItems: 'center', justifyContent: 'center', border: outline ? `3px solid ${outline}` : 'none', ...style }}>
        <span style={{ width: dot, height: dot, borderRadius: 999, background: color }} />
      </div>
    );
  return (
    <div
      style={{
        display: 'inline-flex', alignItems: 'center', gap: size * 0.38, padding: `${size * 0.32}px ${size * 0.55}px`, borderRadius: 999,
        background: C.chip, border: `3px solid ${outline ?? 'transparent'}`, whiteSpace: 'nowrap',
        fontFamily: FONT.family, fontWeight: 600, fontSize: size, lineHeight: 1, color: C.text, ...style,
      }}
    >
      <span style={{ width: dot, height: dot, borderRadius: 999, background: color, flex: 'none' }} />
      {name}
    </div>
  );
};
