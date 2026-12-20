// S5 Guests (1440-1860, 420f). Card: interaction/type-and-filter.
// Real footage s5-guests.mp4 from 1.8 s through a speed ramp (S5_REMAP): CSV upload -> guest table fills -> the
// app's own summary tabs (40 households, 14 elders, 2 wheelchair users) are called out
// one by one -> Elders tab -> back to All -> type "Kapoor" (>= 3 f per character on
// screen) with the camera close on the search field, list collapses to 2 rows.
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
import { S5T, tapOn } from '../targets';

// Speed ramp (clip seconds): the import wait, tab hopping, back-to-All and typing "Kapoor" run at
// 1.5x (typing still >= 3 f per character); the payoffs play at 1x: the guest count + Households
// press, the Elders tab (spotlit) and the two Kapoor results at the end.
export const S5_REMAP = speedRamp(1.8, [
  [2.6, 1.0], // Choose File
  [7.2, 1.5], // import, table fills
  [8.3, 1.0], // payoff: "120 of 120 guests", Households press
  [10.2, 1.5], // households view
  [13.0, 1.0], // payoff: Elders tab pressed, 14 elders listed
  [16.1, 1.5], // back to All guests, cursor to search
  [18.3, 1.5], // type "Kapoor"
  [20.5, 1.0], // payoff: two Kapoor rows
]);
const at = (t: number) => S5_REMAP.frame(t);

export const S05Guests: React.FC<{ def: SceneDef; manifest: Manifest; debug?: boolean }> = ({ def, manifest, debug }) => {
  const e = byFile(manifest, 's5-guests.mp4');
  const choose = (f: number) => focusAt(f, e, 460, 250, 1.22, 760, 420);
  const tabs = (f: number) => focusAt(f, e, 700, 300, 1.32, 900, 400);
  const search = (f: number) => focusAt(f, e, 560, 380, 1.45, 760, 420);
  const keys = safeKeys([
    choose(0), choose(at(2.6) + 8), // Choose File
    wideKey(at(2.6) + 44, e, 0.88), wideKey(at(7.2) - 18, e, 0.88), // the table fills
    tabs(at(7.2) + 4), tabs(at(16.1) - 34), // summary tabs: households, elders, wheelchair
    search(at(16.1) - 4), search(def.duration), // search "Kapoor"
  ], e);
  return (
    <ProductScene def={def} debug={debug} captionFrom={96} captionTo={412}>
      <Sequence durationInFrames={def.duration}>
        <Shot
          entry={e}
          remap={S5_REMAP}
          keys={keys}
          taps={[
            tapOn(S5T.chooseFile), // Choose File before the import (manifest 2.52 s is when the table replaced it)
            // press times probed frame by frame on the tab luma (manifest stamps are ~0.45 s after the press)
            tapOn(S5T.tabHouseholds), // 8.02 s
            tapOn(S5T.tabElders), // 10.72 s
            { t: 14.38, x: 406, y: 256 }, // All guests
            { t: 16.15, x: 640, y: 344 }, // search field focus ring at 16.17 s, first character at 16.33 s
          ]}
          cursorOut={at(17.2)}
          spots={[{ rect: S5T.tabElders, from: at(10.4), to: at(12.6) + 8, pad: 10, radius: 18 }]}
          page={
            <>
              {/* gone by the Households press (8.02 s), which rewrites the line to "40 of 40 households" */}
              <HighlightRing rect={S5T.guestCount} start={at(7.2)} end={at(S5T.tabHouseholds.press) - 8} radius={6} />
              <HighlightRing rect={S5T.tabHouseholds} start={at(8.0)} end={at(10.6)} radius={20} pad={4} color={C.blue} />
              {/* pills sit 8 px apart: pad 4 keeps a ring off its neighbour pill, and Elders hands over to Wheelchair so two rings never share the gap */}
              <HighlightRing rect={S5T.tabElders} start={at(10.3)} end={at(12.6)} radius={20} pad={4} color={C.blue} />
              <HighlightRing rect={S5T.tabWheelchair} start={at(12.6) + 8} end={at(14.4)} radius={20} pad={4} color={C.mint} />
              <HighlightRing rect={S5T.kapoorNames} start={at(18.2)} radius={8} />
            </>
          }
        />
      </Sequence>
      <AwsChip text="API Gateway + Lambda" start={at(1.97)} end={at(7.2) + 10} />
    </ProductScene>
  );
};
