// Generic product scene: browser frame over manifest footage, camera push-ins to
// each click moment, cursor + click rings, kinetic lower-third caption.
// S3-S11 start from this; each scene layers its hero shot on top.
import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { Backdrop } from '../components/Backdrop';
import { BrowserStage, CamKey, focusKey, wideKey } from '../components/BrowserFrame';
import { CursorTrack, stopsFromMoments } from '../components/Cursor';
import { Caption } from '../components/Caption';
import { C, FONT } from '../theme';
import type { FootageEntry, Manifest } from '../footage';
import { pickFootage } from '../footage';
import type { SceneDef } from '../timeline';

export type FootagePlan = {
  entry?: FootageEntry;
  trim: number; // seconds trimmed from clip head
  rate: number; // playback rate (<1 stretches a short clip to the window)
  keys: CamKey[];
  stops: ReturnType<typeof stopsFromMoments>;
};

/** Default plan: frame the window, then push in on each click moment, pull back at the end. */
export const planFootage = (entry: FootageEntry | undefined, duration: number, fps: number, opts: { zoom?: number; lead?: number; captionAt?: number } = {}): FootagePlan => {
  const zoom = opts.zoom ?? 1.32;
  if (!entry) return { entry, trim: 0, rate: 1, keys: [wideKey(0, undefined, 0.8), wideKey(duration, undefined, 0.84)], stops: [] };
  const first = entry.moments[0];
  const trim = first ? Math.max(0, first.t - 1.6) : 0;
  const avail = (entry.durationSec ?? duration / fps) - trim;
  // fit the clip to the window: slow a short clip down to 0.6x, speed a long one up to 1.5x
  const rate = entry.kind === 'video' ? Math.min(1.5, Math.max(0.6, avail / (duration / fps))) : 1;
  // a moment at clip time t plays at scene frame (t - trim) * fps / rate
  const stops = entry.kind === 'video' ? stopsFromMoments(entry.moments, 0, trim, fps / rate) : [];
  const keys: CamKey[] = [{ ...wideKey(0, entry, 0.8) }, { ...wideKey(24, entry, 0.86) }];
  const lead = opts.lead ?? 22;
  let last = -1e9;
  stops.filter((s) => s.at > 24 && s.at < duration - 30).forEach((s) => {
    if (s.at - last < 60) return; // at most one push-in per 2 s
    last = s.at;
    const k = focusKey(Math.max(keys[keys.length - 1].frame + 12, s.at - lead), entry, s.x, s.y, zoom);
    keys.push(k);
    keys.push({ ...k, frame: k.frame + Math.min(40, Math.max(14, lead)) });
  });
  keys.push(wideKey(Math.max(keys[keys.length - 1].frame + 20, duration - 30), entry, 0.84));
  keys.sort((a, b) => a.frame - b.frame);
  return { entry, trim, rate, keys, stops: stops.filter((s) => s.at < duration - 8) };
};

export const FootageScene: React.FC<{ def: SceneDef; manifest: Manifest; hint?: string; captionFrom?: number; children?: React.ReactNode; debug?: boolean }> = ({
  def, manifest, hint, captionFrom = 30, children, debug = false,
}) => {
  const { fps } = useVideoConfig();
  const frame = useCurrentFrame();
  const entry = pickFootage(manifest, def.id, hint);
  const plan = planFootage(entry, def.duration, fps);
  return (
    <AbsoluteFill>
      <Backdrop light={{ x: 0.5, y: 0.3 }} grid />
      <BrowserStage entry={entry} keys={plan.keys} trimBefore={Math.round(plan.trim * fps)} playbackRate={plan.rate} placeholder={`${def.id} ${def.name}`} />
      <CursorTrack stops={plan.stops} keys={plan.keys} entry={entry} />
      {children}
      {def.caption.map((line, i) => {
        const span = (def.duration - captionFrom - 10) / def.caption.length;
        const start = Math.round(captionFrom + i * span);
        return <Caption key={line} text={line} eyebrow={i === 0 ? def.eyebrow : undefined} start={start} end={Math.round(start + span)} />;
      })}
      {debug && (
        <div style={{ position: 'absolute', right: 40, top: 32, fontFamily: FONT.mono, fontSize: 22, color: C.muted }}>
          {def.id} · {def.shot} · f{frame}
        </div>
      )}
    </AbsoluteFill>
  );
};
