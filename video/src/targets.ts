// Measured UI targets, one table per footage clip.
//
// Why this file exists: manifest moments record where the capture script's cursor PRESSED
// (a checkbox centre, a point in a field's left third, ...) and the time stamp is logged
// AFTER the click returned (the UI has often already changed by then). Using those as
// highlight centres / click times put rings 18-100 px off and made clicks lag the footage.
//
// Every rect here is the element's real box in FOOTAGE px (top-left x, y, width, height),
// measured on the clip frame at `t` (ffmpeg frame -> zoomed crop with a px grid; edges read
// off the crop). `press` is the clip second the UI shows the press (hover->pressed state or
// the dropdown closing), found by probing the region's luma frame by frame. `until` is the
// clip second the element leaves its place (scroll / re-layout), so a ring can end there.
//
// Overlays take these rects as-is: <HighlightRing rect={...}/> (page space, follows the
// camera through BrowserStage) and cursor taps use `centre(rect)`. Screen-space overlays
// map a rect through the same camera with `rectToScreen` (components/BrowserFrame.tsx).
export type Rect = { x: number; y: number; w: number; h: number };
export type Target = Rect & { t: number; press?: number; until?: number; note?: string };

export const centre = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** Tap stop (clip time + footage point) on the centre of a target, at its press time. */
export const tapOn = (r: Target, opts: { t?: number; click?: boolean; dx?: number; dy?: number } = {}) => {
  const c = centre(r);
  return { t: opts.t ?? r.press ?? r.t, x: c.x + (opts.dx ?? 0), y: c.y + (opts.dy ?? 0), click: opts.click, until: r.until };
};

/** s3-events.mp4 */
export const S3T = {
  activeDeletes: { x: 344, y: 276, w: 172, h: 13, t: 4.0, note: 'active card: trash icon + "Deletes on Jan 17, 2027" (red)' },
  endDateHelp: { x: 617, y: 497, w: 245, h: 16, t: 11.8, until: 12.35, note: '"All data is deleted 7 days after this date"; page scrolls at 12.35 s' },
  create: { x: 341, y: 945, w: 186, h: 47, t: 13.05, press: 13.2, until: 13.4, note: 'CREATE EVENT; pressed 13.2 s, Guests page at 13.4 s (manifest 13.72 is after)' },
  headerDeletes: { x: 852, y: 41, w: 162, h: 14, t: 15.2, note: 'event header: calendar icon + "Deletes on Jan 30, 2027" (same box 15.2-16.5 s)' },
} satisfies Record<string, Target>;

/** s4-hall.mp4 */
export const S4T = {
  hallTotal: { x: 344, y: 203, w: 179, h: 16, t: 10.5, note: '"14 tables, 140 seats" heading' },
  accessibleT6: { x: 1632, y: 399, w: 122, h: 20, t: 6.3, press: 5.82, note: 'T6 checkbox + wheelchair icon + "Accessible" (manifest x is the checkbox centre)' },
  accessibleT6Box: { x: 1633, y: 400, w: 18, h: 17, t: 6.3, press: 5.82, note: 'T6 checkbox only (the click point)' },
} satisfies Record<string, Target>;

/** s5-guests.mp4 */
export const S5T = {
  chooseFile: { x: 360, y: 244, w: 110, h: 30, t: 1.9, press: 1.97, until: 2.53, note: 'Choose File; "Importing..." at 2.03 s, guest table replaces it at 2.53 s' },
  guestCount: { x: 343, y: 389, w: 125, h: 15, t: 7.8, note: '"120 of 120 guests"' },
  // summary tabs: pill outlines (1 px border included), unchanged 8.2-14.3 s; neighbours are only 8 px apart
  tabHouseholds: { x: 479, y: 236, w: 162, h: 40, t: 8.2, press: 8.02, note: '40 HOUSEHOLDS' },
  tabElders: { x: 769, y: 236, w: 116, h: 40, t: 12.0, press: 10.72, note: '14 ELDERS (hover 10.27 s, pressed 10.72 s)' },
  tabWheelchair: { x: 893, y: 236, w: 204, h: 40, t: 12.0, note: '2 WHEELCHAIR USERS' },
  kapoorNames: { x: 454, y: 530, w: 148, h: 78, t: 18.6, note: 'the two result names (Col. Harbhajan Kapoor / Surinder Kaur Kapoor)' },
} satisfies Record<string, Target>;

/** s6-rules.mp4 (options are full dropdown rows; the dropdown closes at press + ~0.05 s) */
export const S6T = {
  optRamesh: { x: 370, y: 480, w: 630, h: 58, t: 6.1, press: 6.15, until: 6.2 },
  optSuresh: { x: 1018, y: 480, w: 632, h: 58, t: 9.8, press: 9.88, until: 9.93 },
  optPinky: { x: 370, y: 357, w: 630, h: 58, t: 18.4, press: 18.53, until: 18.6 },
  optRiya: { x: 1018, y: 418, w: 632, h: 58, t: 21.9, press: 22.08, until: 22.13 },
  addRuleApart: { x: 1666, y: 296, w: 166, h: 48, t: 11.0, press: 11.78 },
  addRuleTogether: { x: 1666, y: 296, w: 166, h: 48, t: 23.5, press: 23.98 },
  ruleApart: { x: 355, y: 443, w: 436, h: 27, t: 26.4, note: 'APART pill + "Keep apart: Ramesh Mama <-> Suresh Mama"' },
  ruleTogether: { x: 355, y: 507, w: 453, h: 25, t: 26.4, note: 'TOGETHER pill + "Keep together: Pinky Sharma <-> Riya Verma"' },
} satisfies Record<string, Target>;

/** s7-solve.mp4, frozen at 4.6 s (shot B). Header icon slots are 26 px squares centred on the glyph. */
export const S7T = {
  flameT1: { x: 382, y: 775, w: 26, h: 26, t: 4.6 },
  flameT2: { x: 637, y: 775, w: 26, h: 26, t: 4.6 },
  flameT3: { x: 891, y: 775, w: 26, h: 26, t: 4.6 },
  flameT5: { x: 1401, y: 775, w: 26, h: 26, t: 4.6 },
  wheelchairT3: { x: 924, y: 775, w: 26, h: 26, t: 4.6, note: 'glyph 930-943 x 781-795' },
  wheelchairT4: { x: 1146, y: 775, w: 26, h: 26, t: 4.6, note: 'glyph 1153-1165 x 781-795' },
  rameshChip: { x: 1120, y: 957, w: 154, h: 29, t: 4.6, note: 'Ramesh Mama chip in T4 (app draws its own coral outline, x 1120-1273); chips above/below are 5 px away' },
  // Table header groups (label "Tn" glyphs + icon badges). Measured: labels are 782-792 tall,
  // badges 775-800; the label sits 6-8 px left of its badge and the T3 flame badge 6 px left of
  // the wheelchair badge, so a ring round a lone badge always hits a neighbour. Rings go round
  // the whole header group instead. Card top edge is y 761-763, header divider y 809-810.
  headT1: { x: 356, y: 775, w: 52, h: 26, t: 4.6, note: 'T1 + flame (badge 382-407)' },
  headT2: { x: 611, y: 775, w: 51, h: 26, t: 4.6, note: 'T2 + flame (badge 638-661)' },
  headT3: { x: 865, y: 775, w: 86, h: 26, t: 4.6, note: 'T3 + flame (892-915) + wheelchair (924-950)' },
  headT4: { x: 1120, y: 775, w: 52, h: 26, t: 4.6, note: 'T4 + wheelchair (1146-1172)' },
  headT5: { x: 1375, y: 775, w: 52, h: 26, t: 4.6, note: 'T5 + flame (badge 1402-1426)' },
} satisfies Record<string, Target>;

/** s8-pin.mp4 */
export const S8T = {
  omprakash: { x: 356, y: 990, w: 214, h: 29, t: 3.67, note: 'Omprakash Bhardwaj chip in T1 (whole pill incl. elder icon); same box 3.0-7.5 s' },
  pinnedTile: { x: 1215, y: 404, w: 206, h: 137, t: 9.0, note: '"Pinned guests in place" scoreboard tile (whole card)' },
} satisfies Record<string, Target>;

/** s9-late-rsvp.mp4 */
export const S9T = {
  recalc: { x: 692, y: 84, w: 306, h: 40, t: 30.3, note: 'RECALCULATE (KEEP MOST SEATS), yellow face without the blue offset shadow' },
  addGuests: { x: 342, y: 154, w: 158, h: 42, t: 2.0, press: 2.52, until: 2.6, note: 'ADD GUESTS; hover 2.3 s, collapses into the form at 2.6 s' },
  newChips: { x: 1117, y: 703, w: 192, h: 136, t: 40.13, note: 'the four NEW chips in T10 (Aarav/Dev/Isha/Naina Mehta), outer edge of their mint dashed outlines' },
  resultBanner: { x: 316, y: 85, w: 1568, h: 67, t: 37.3, note: '"No one moved, 4 added" banner incl. DISMISS' },
} satisfies Record<string, Target>;

/** s10-edit.mp4 (the app draws no drag ghost: the chip stays in T12 until the drop at 8.15 s) */
export const S10T = {
  chipFrom: { x: 1630, y: 326, w: 146, h: 28, t: 7.0, until: 8.15, note: 'Pinky Sharma chip in T12' },
  chipTo: { x: 1375, y: 326, w: 147, h: 29, t: 8.5, note: 'Pinky Sharma chip landed in T11' },
  // scoreboard tiles, measured at 12.8 s and 15.6 s (unchanged): whole card incl. its 2 px border
  rulesBroken: { x: 342, y: 36, w: 206, h: 136, t: 15.6, note: '"Rules broken 1" tile (coral border)' },
  rulesKept: { x: 997, y: 36, w: 206, h: 136, t: 15.6, note: '"Your rules kept 1/2" tile' },
} satisfies Record<string, Target>;

/** s11-export-share.mp4 */
export const S11T = {
  readOnly: { x: 749, y: 25, w: 96, h: 14, t: 1.6, note: 's11-view.mp4: "Read-only view" next to the title (title ends at x=735)' },
  exportBar: { x: 342, y: 938, w: 592, h: 40, t: 6.0, note: 'DOWNLOAD CSV | PRINT TABLE CARDS | SHARE LINK' },
} satisfies Record<string, Target>;

/** s7-solve.mp4 scoreboard tiles at clip frame 138 (4.6 s; seg B freeze). Whole card incl. 2 px border;
 *  the tiles are 12 px apart. `value`: glyph box of the tile's number (measured on the same frame),
 *  `bg`/`fg`: sampled tile fill / number colour. Scoreboard appears at clip frame ~128-130. */
export const S7Score = {
  area: { x: 340, y: 403, w: 865, h: 140, t: 4.6, note: 'the four tiles plus 2 px; card fill rgb(20,20,20) around them' },
  tiles: [
    { x: 342, y: 405, w: 206, h: 137, t: 4.6, value: { x: 362, y: 457, w: 28, h: 35 }, label: 'Rules broken', note: '"0", yellow outline (sb-ok)' },
    { x: 560, y: 405, w: 208, h: 137, t: 4.6, value: { x: 583, y: 455, w: 137, h: 38 }, label: 'Elders at warm tables', note: '"13/14" on yellow' },
    { x: 779, y: 405, w: 207, h: 137, t: 4.6, value: { x: 798, y: 478, w: 108, h: 35 }, label: 'Guests sitting with their group', note: '"99%" on blue; label wraps to 2 lines (427-462)' },
    { x: 997, y: 405, w: 206, h: 137, t: 4.6, value: { x: 1017, y: 455, w: 75, h: 38 }, label: 'Your rules kept', note: '"2/2"' },
  ],
  pinned: { x: 1215, y: 405, w: 206, h: 137, t: 4.6, note: '"Pinned guests in place 1" (left untouched)' },
} as const;

/** s9b-chaos-cap.mp4 (tight hall T1 7 / T2 5, late Dimple family of 4). Rects measured with
 *  getBoundingClientRect in the capture (capture/s9b.mjs) just before each press; `t` = clip s. */
export const S9BT = {
  capBox: { x: 368, y: 184, w: 1502, h: 80, t: 1.7, note: '"Most people allowed to change tables" row (picker + Preview re-seat)' },
  select: { x: 368, y: 224, w: 236, h: 41, t: 1.7, press: 2.52, note: 'Chaos Cap select, set to 0 at 2.52 s, to 10 at 12.42 s' },
  preview: { x: 616, y: 224, w: 180, h: 40, t: 3.75, press: 4.58, note: 'PREVIEW RE-SEAT (cap 0 at 4.58 s, cap 10 at 14.43 s)' },
  infeasible: { x: 316, y: 306, w: 1568, h: 126, t: 5.43, until: 9.95, note: '"No plan fits with at most 0 people moving. Try 10." + proof line' },
  previewCard: { x: 316, y: 306, w: 1568, h: 126, t: 15.28, until: 20.3, note: '"2 people would change tables, 4 added" + ACCEPT THIS PLAN' },
  accept: { x: 368, y: 379, w: 183, h: 40, t: 19.44, press: 20.27, note: 'ACCEPT THIS PLAN' },
  result: { x: 316, y: 85, w: 1568, h: 68, t: 21.11, note: '"2 guests moved, 4 added" banner (after accept)' },
  movedChips: { x: 609, y: 1017, w: 146, h: 66, t: 21.7, note: 'Chetan Modi + Chetan Shah (moved, yellow outline) in T2; bottom chip runs off the page' },
  newChip: { x: 354, y: 1017, w: 192, h: 33, t: 21.7, note: 'Dimple Bhatt NEW (dashed mint) in T1' },
} satisfies Record<string, Target>;
