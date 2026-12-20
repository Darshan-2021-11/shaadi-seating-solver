// S3 Events (660-1020, 360f). Card: camera/cursor-flyover.
// "The cursor is the hand, the camera is the eye": the cursor leads, the camera follows
// with a decisive-start / soft-landing push. Footage s3-events.mp4 (17 s) plays from
// 0.3 s through a speed ramp (S3_REMAP) so "Create" (13.2 s) and the "Deletes on" header
// (15.15 s) land in the window with time to hold on the header.
import React from 'react';
import { Sequence } from 'remotion';
import { focusAt, safeKeys, speedRamp, wideKey } from '../components/BrowserFrame';
import { HighlightRing } from '../components/Cursor';
import { Shot, byFile } from '../components/Shot';
import { AwsChip } from '../components/AwsChip';
import { C } from '../theme';
import type { Manifest } from '../footage';
import type { SceneDef } from '../timeline';
import { ProductScene } from './ProductScene';
import { S3T, tapOn } from '../targets';

// Speed ramp (clip seconds): idle / clicking / typing runs at 1.5x, the payoffs near 1x:
// the active card's red "Deletes on" (1.2x), the "All data is deleted 7 days after this date"
// help line (1x) and the event header's "Deletes on" (1x, held to the end of the scene).
export const S3_REMAP = speedRamp(0.3, [
  [2.9, 1.5], // events page, cursor drifts to the active card
  [5.0, 1.2], // payoff: "Deletes on Jan 17, 2027"
  [7.36, 1.5], // New event, form opens
  [11.2, 1.5], // type the event name, pick the end date
  [12.3, 1.0], // payoff: "All data is deleted 7 days after this date"
  [13.4, 1.5], // scroll, CREATE EVENT
  [15.15, 1.5], // Guests page loads
  [16.98, 1.0], // payoff: header "Deletes on Jan 30, 2027"
]);
const at = (t: number) => S3_REMAP.frame(t);

export const S03Events: React.FC<{ def: SceneDef; manifest: Manifest; debug?: boolean }> = ({ def, manifest, debug }) => {
  const e = byFile(manifest, 's3-events.mp4');
  // one camera language: push in on a payoff, pull out to re-orient, push in again
  const card = (f: number) => focusAt(f, e, 440, 270, 1.42, 700, 420);
  const form = (f: number) => focusAt(f, e, 700, 470, 1.12, 960, 500);
  const help = (f: number) => focusAt(f, e, 700, 510, 1.42, 860, 470);
  const head = (f: number) => focusAt(f, e, 932, 60, 1.35, 960, 300);
  const keys = safeKeys([
    wideKey(0, e, 0.84),
    card(46), card(at(5.0)), // "Deletes on Jan 17, 2027"
    form(at(5.0) + 40), form(at(10.28) - 4), // New event -> the form
    help(at(10.28) + 22), help(at(12.3) - 8), // end date + "deleted 7 days after"
    wideKey(at(12.3) + 18, e, 0.86), wideKey(at(13.4) + 16, e, 0.86), // whole page: CREATE EVENT pressed
    head(at(15.15) - 2), head(def.duration), // event header: "Deletes on Jan 30, 2027"
  ], e);
  return (
    <ProductScene def={def} debug={debug} captionFrom={34} captionTo={352} captionRight={96}>
      <Sequence durationInFrames={def.duration}>
        <Shot
          entry={e}
          remap={S3_REMAP}
          keys={keys}
          taps={[
            { t: 3.4, x: 440, y: 282, click: false },
            { t: 5.61, x: 140, y: 314 },
            { t: 7.36, x: 750, y: 425 },
            { t: 10.28, x: 472, y: 520 },
            tapOn(S3T.create), // pressed at 13.2 s (manifest 13.72 is after the page changed)
          ]}
          cursorOut={at(14.6)}
          page={
            <>
              <HighlightRing rect={S3T.activeDeletes} start={at(2.9)} end={at(5.0)} color={C.coral} radius={8} />
              {/* fade completes before the page scrolls the help text away */}
              <HighlightRing rect={S3T.endDateHelp} start={at(11.2)} end={at(S3T.endDateHelp.until) - 8} radius={6} />
              <HighlightRing rect={S3T.headerDeletes} start={at(15.15)} radius={8} />
            </>
          }
        />
      </Sequence>
      <AwsChip text="DynamoDB TTL" start={at(2.9)} end={at(5.0) + 16} />
      <AwsChip text="DynamoDB TTL" start={at(15.15)} end={def.duration + 2} />
    </ProductScene>
  );
};
