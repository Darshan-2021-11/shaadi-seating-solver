// Shell shared by the product scenes S3-S11: dark stage, the scene's shots, the
// kinetic lower-third caption and a debug label. The old
// bottom-left section eyebrow is gone: the top StepTracker (Explainer) names the step now.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { Backdrop } from '../components/Backdrop';
import { Caption } from '../components/Caption';
import { C, FONT } from '../theme';
import type { SceneDef } from '../timeline';

export const ProductScene: React.FC<{
  def: SceneDef;
  captionFrom?: number;
  captionTo?: number;
  captionTop?: number;
  captionRight?: number;
  debug?: boolean;
  children: React.ReactNode;
}> = ({ def, captionFrom = 30, captionTo, captionTop, captionRight, debug, children }) => {
  const frame = useCurrentFrame();
  const end = captionTo ?? def.duration - 8;
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <Backdrop light={{ x: 0.5, y: 0.3 }} grid />
      {children}
      {def.caption.map((line, i) => {
        const span = (end - captionFrom) / def.caption.length;
        const start = Math.round(captionFrom + i * span);
        return <Caption key={line} text={line} start={start} end={Math.round(start + span)} top={captionTop} right={captionRight} />;
      })}
      {debug && (
        <div style={{ position: 'absolute', right: 40, top: 32, fontFamily: FONT.mono, fontSize: 22, color: C.muted }}>
          {def.id} · {def.shot} · f{frame}
        </div>
      )}
    </AbsoluteFill>
  );
};
