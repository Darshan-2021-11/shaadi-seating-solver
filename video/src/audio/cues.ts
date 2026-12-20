// One table for every sound effect in the film (video-shotcraft sound-design.md §4).
// Each cue names the frame its sound should PEAK on (`at`, absolute composition frame).
// The mount computes Sequence.from = at - file peak lag - output audio offset (§4.6), so a
// cue is never hand-shifted. Frames are written scene-relative (`F('S7', 170)`) or pulled
// from the scenes' exported beat tables, so they follow the picture if a scene changes.
//
// Sources for the frames:
//  - SCENES / SEAMS (timeline.ts): scene starts and seam cuts
//  - S1_BEATS, S2_BEATS, S7_BEATS, S12_BEATS, S13_BEATS: exported by the scene files
//  - product-scene cursor presses (S3-S11): the tap frames reported by the overlay pass
//    (cursor press ring = tap frame after the speed-ramp remap), written scene-relative
//  - caption slabs: ProductScene `captionFrom` per scene; the slab wipe (14 f, snappy) reads
//    as landed about 8 f after it starts
//
// Sounds are synthesised by scripts/make-sfx.sh (own work, no third-party licence).
import { SCENES, SEAMS, sceneById, type SceneId } from '../timeline';
import { S1_BEATS } from '../scenes/S01Hook';
import { S2_BEATS } from '../scenes/S02Title';
import { S7_BEATS } from '../scenes/S07Solve';
import { S12_BEATS } from '../scenes/S12Hood';
import { S13_BEATS } from '../scenes/S13Close';
import { S9B_BEATS } from '../scenes/S09bChaosCap';

export type SfxName = 'tick' | 'tick-b' | 'pop' | 'thunk' | 'hit' | 'whoosh' | 'riser' | 'chime';

export const SFX_FILE = (name: SfxName) => `audio/sfx/${name}.wav`;

/** Measured on the files (10 ms RMS peak, scripts/make-sfx.sh output). Frames @30 fps. */
export const SFX_META: Record<SfxName, { peakF: number; durF: number; peakDb: number }> = {
  tick: { peakF: 0, durF: 3, peakDb: -24 }, // cursor press
  'tick-b': { peakF: 0, durF: 3, peakDb: -24 }, // alternate press (anti machine-gun)
  pop: { peakF: 0, durF: 5, peakDb: -25 }, // dots, pills, tile pops
  thunk: { peakF: 0.3, durF: 12, peakDb: -21 }, // caption slab / tile lands
  hit: { peakF: 0.3, durF: 21, peakDb: -18 }, // cold open, title, camera punch, big slam
  whoosh: { peakF: 8.4, durF: 15, peakDb: -22 }, // seams and moves
  riser: { peakF: 47.7, durF: 49, peakDb: -21 }, // into the S7 winner
  chime: { peakF: 2.7, durF: 54, peakDb: -21 }, // S9 result banner, S13 CTA
};
/** Every file is normalised to this sample peak by make-sfx.sh. */
export const SFX_FILE_PEAK_DB = -1;

/** Output audio lag of the render pipeline, in frames (sound-design §4.6). Measured
 *  2026-12-20 by cross-correlating 5 rendered probes (hit x2, pop x2, tick-b) against the
 *  source files, Remotion 4.0.550, 48 kHz, both AAC-in-mp4 (decoded with ffmpeg) and WAV:
 *  0 samples lag on every probe. Re-measure if the codec, container or Remotion changes. */
export const OUTPUT_AUDIO_OFFSET_F = 0;

export type Cue = { at: number; sfx: SfxName; db?: number; note: string };

const F = (id: SceneId, local: number) => sceneById(id).from + local;
const alt = (i: number): SfxName => (i % 2 === 0 ? 'tick' : 'tick-b');
/** A run of presses: alternate the two ticks, scene-relative frames. */
const presses = (id: SceneId, locals: number[], note: string): Cue[] =>
  locals.map((l, i) => ({ at: F(id, l), sfx: alt(i), note: `${note} ${i + 1}` }));
/** A run of pops with a falling volume ladder. */
const popRun = (frames: number[], note: string, step = 1.5): Cue[] =>
  frames.map((at, i) => ({ at, sfx: 'pop' as const, db: -i * step, note: `${note} ${i + 1}` }));
/** Caption slab lands: ProductScene captionFrom + 8. */
const slab = (id: SceneId, captionFrom: number): Cue => ({ at: F(id, captionFrom + 8), sfx: 'thunk', db: -2, note: `${id} caption slab lands` });

const B1 = S1_BEATS, B2 = S2_BEATS, B7 = S7_BEATS, B12 = S12_BEATS, B13 = S13_BEATS;
const SLAM_LAND = 6; // S1 line slams land 6 f after `in`
const S7_SEG_B = 240; // S7 seg B start (S07Solve.tsx `B.from`); camera punch hit = +22
const S7_PUNCH = S7_SEG_B + 22;

const LIST: Cue[] = [
  // --- seams: one whoosh peaking on each wipe / dip (cuts stay dry) ---------------------
  ...SEAMS.filter((s) => s.kind !== 'cut').map((s) => ({
    at: s.at,
    sfx: 'whoosh' as const,
    db: s.kind === 'dip' ? -4 : s.kind === 'whip' ? -1 : 0,
    note: `seam ${s.kind} @${s.at}`,
  })),

  // --- S1 hook ---------------------------------------------------------------------------
  { at: F('S1', B1.hit), sfx: 'hit', note: 'S1 cold-open hit: SHAADI SEASON lands, grid snaps on' },
  { at: F('S1', B1.l2.in + SLAM_LAND), sfx: 'thunk', note: 'S1 "120" slam lands' },
  { at: F('S1', B1.l3.in + SLAM_LAND), sfx: 'thunk', note: 'S1 "DADI." slam lands' },
  { at: F('S1', B1.door + 6), sfx: 'whoosh', db: -5, note: 'S1 draughty door edge, air' },
  { at: F('S1', B1.dadiMove + 22), sfx: 'pop', db: -3, note: "S1 Dadi's dot settles away from the door" },
  { at: F('S1', B1.l4.in + SLAM_LAND), sfx: 'thunk', note: 'S1 "2 UNCLES." slam lands' },
  { at: F('S1', B1.apart + 8), sfx: 'tick-b', db: 1, note: 'S1 coral slash between the uncles' },
  { at: F('S1', B1.l5.in + SLAM_LAND), sfx: 'thunk', note: 'S1 "4 COUSINS." slam lands' },
  ...popRun(B1.drops.map((d) => F('S1', d)), 'S1 late cousin lands', 1),
  { at: F('S1', B1.kicker + 10), sfx: 'thunk', db: -1, note: 'S1 kicker slab lands' },

  // --- S2 title --------------------------------------------------------------------------
  { at: F('S2', B2.snap1 + 6), sfx: 'hit', db: -1, note: 'S2 SHAADI SEATING snaps in' },
  { at: F('S2', B2.snap2 + 6), sfx: 'thunk', db: -3, note: 'S2 SOLVER snaps in' },
  ...popRun([0, 1, 2, 3, 4].map((i) => F('S2', B2.strip + i * 4)), 'S2 AWS pill', 1),
  { at: F('S2', B2.frameIn + 16), sfx: 'whoosh', db: -4, note: 'S2 browser tilts in' },

  // --- S3 events -------------------------------------------------------------------------
  slab('S3', 34),
  ...presses('S3', [117, 152, 210, 280], 'S3 press'), // New event, name, end date, CREATE EVENT

  // --- S4 hall ---------------------------------------------------------------------------
  slab('S4', 44),
  ...presses('S4', [43, 94, 142, 182, 224], 'S4 press'), // Warm, Draughty, Accessible, seats +, seats -

  // --- S5 guests -------------------------------------------------------------------------
  slab('S5', 96),
  ...presses('S5', [5, 141, 203, 299, 334], 'S5 press'), // Choose File, Households, Elders, All, search

  // --- S6 rules --------------------------------------------------------------------------
  slab('S6', 40),
  ...presses('S6', [12, 55, 93, 135, 175, 194, 232, 266, 303, 341], 'S6 press'),

  // --- S7 solve --------------------------------------------------------------------------
  { at: F('S7', B7.click), sfx: 'tick', db: 1, note: 'S7 Solve press' },
  { at: F('S7', B7.insetIn + 6), sfx: 'whoosh', db: -5, note: 'S7 Step Functions inset enters' },
  slab('S7', 66),
  { at: F('S7', B7.decide), sfx: 'riser', note: 'S7 riser into the winning lane (ends on the flash)' },
  { at: F('S7', B7.decide), sfx: 'hit', db: -3, note: 'S7 winner flash: seed 3 wins' },
  { at: F('S7', B7.insetOut + 7), sfx: 'whoosh', db: -5, note: 'S7 inset slides out' },
  { at: F('S7', S7_PUNCH), sfx: 'hit', db: -1, note: 'S7 camera punch on the scoreboard' },
  ...popRun(B7.pops.map((p) => F('S7', p)), 'S7 score tile pops', 1),
  { at: F('S7', B7.pulse), sfx: 'tick-b', db: -2, note: 'S7 mint pulse on 0 rules broken' },

  // --- S8 pin ----------------------------------------------------------------------------
  { at: F('S8', 52), sfx: 'tick-b', db: -2, note: 'S8 reticle locks on Omprakash' },
  slab('S8', 64),
  { at: F('S8', 131), sfx: 'tick', note: 'S8 pin press' },
  { at: F('S8', 137), sfx: 'pop', db: -2, note: 'S8 label flips to Pinned' },

  // --- S9 late RSVP ----------------------------------------------------------------------
  slab('S9', 36),
  ...presses('S9', [8, 44, 116, 166, 242], 'S9 press'), // ADD GUESTS, name, ADD TO LIST, RECALCULATE, plan nav
  { at: F('S9', 246), sfx: 'chime', note: 'S9 result banner appears (page lands, f3366): No one moved, 4 added' },
  { at: F('S9', 388), sfx: 'thunk', db: -3, note: 'S9 freeze flash on the NEW chips' },

  // --- S9b Chaos Cap ----------------------------------------------------------------------
  ...presses('S9b', [S9B_BEATS.sel0, S9B_BEATS.prev0, S9B_BEATS.sel10, S9B_BEATS.prev10, S9B_BEATS.accept], 'S9b press'), // cap 0, Preview, cap 10, Preview, Accept
  { at: F('S9b', S9B_BEATS.proof + 2), sfx: 'thunk', db: -2, note: 'S9b proof card: no plan fits with 0 moves' },
  { at: F('S9b', S9B_BEATS.card + 2), sfx: 'pop', db: -1, note: 'S9b preview card: 2 would change tables' },
  slab('S9b', 150),
  { at: F('S9b', S9B_BEATS.result + 2), sfx: 'chime', note: 'S9b accepted: 2 guests moved, 4 added' },

  // --- S10 edit by hand ------------------------------------------------------------------
  slab('S10', 30),
  { at: F('S10', 67), sfx: 'tick', note: 'S10 grab chip' },
  { at: F('S10', 98), sfx: 'thunk', db: -4, note: 'S10 drop chip' },
  { at: F('S10', 121), sfx: 'pop', db: -2, note: 'S10 rules-broken tile lights up' },

  // --- S11 share -------------------------------------------------------------------------
  { at: F('S11', 38), sfx: 'tick', note: 'S11 Download CSV press' },
  slab('S11', 72),

  // --- S12 under the hood ----------------------------------------------------------------
  { at: F('S12', 28), sfx: 'thunk', db: -2, note: 'S12 caption 1 slab lands' },
  { at: F('S12', B12.arrive.amp), sfx: 'tick', note: 'S12 dot reaches Amplify' },
  { at: F('S12', B12.arrive.apigw), sfx: 'tick-b', note: 'S12 dot reaches API Gateway' },
  { at: F('S12', B12.arrive.lambda), sfx: 'tick', note: 'S12 dot reaches Lambda' },
  { at: F('S12', B12.arrive.sfn), sfx: 'tick-b', note: 'S12 dot reaches Step Functions, forks into 4' },
  { at: F('S12', B12.arrive.join - 4), sfx: 'pop', note: 'S12 seed 3 wins' },
  { at: F('S12', B12.arrive.ddb), sfx: 'tick', note: 'S12 dot reaches DynamoDB' },
  { at: F('S12', B12.sam), sfx: 'thunk', note: 'S12 ONE SAM TEMPLATE lands' },
  { at: F('S12', B12.lift + 8), sfx: 'whoosh', db: -5, note: 'S12 diagram lifts' },
  { at: F('S12', B12.tiles[0]), sfx: 'thunk', db: -2, note: 'S12 cost tile 1769 MB' },
  { at: F('S12', B12.tiles[1]), sfx: 'thunk', db: -2, note: 'S12 cost tile 237 ms' },
  { at: F('S12', B12.tiles[2]), sfx: 'hit', db: -2, note: 'S12 $0.0218 slam' },
  { at: F('S12', B12.caption2 + 78), sfx: 'thunk', db: -3, note: 'S12 caption 2 slab lands' },
  { at: F('S12', B12.decide), sfx: 'tick-b', db: -2, note: 'S12 "Hard rule broken?" decision pill' },
  { at: F('S12', B12.cpsat), sfx: 'thunk', db: -2, note: 'S12 CP-SAT fallback tile lands' },
  { at: F('S12', B12.caption3 + 8), sfx: 'thunk', db: -3, note: 'S12 caption 3 slab lands' },

  // --- S13 close -------------------------------------------------------------------------
  { at: F('S13', B13.card), sfx: 'chime', note: 'S13 CTA card lands' },
  { at: F('S13', B13.url), sfx: 'thunk', db: -2, note: 'S13 URL pill lands' },
  { at: F('S13', B13.qr), sfx: 'pop', note: 'S13 QR appears' },
  ...popRun(B13.recap.map((r) => F('S13', r)), 'S13 recap chip', 1.5),
  { at: F('S13', B13.event), sfx: 'tick-b', db: -3, note: 'S13 event line' },
];
export const CUES: Cue[] = [...LIST].sort((a, b) => a.at - b.at);

/** Sequence start for a cue: peak on `at`, compensated for file peak lag and output lag. */
export const cueFrom = (c: Cue) => Math.max(0, Math.round(c.at - SFX_META[c.sfx].peakF - OUTPUT_AUDIO_OFFSET_F));
/** Linear gain for a cue so the file's -1 dBFS peak lands on the sound's target peak. */
export const cueGain = (c: Cue) => 10 ** ((SFX_META[c.sfx].peakDb + (c.db ?? 0) - SFX_FILE_PEAK_DB) / 20);

const FILM_END = SCENES[SCENES.length - 1].from + SCENES[SCENES.length - 1].duration;
CUES.forEach((c) => {
  if (c.at < 0 || c.at >= FILM_END) throw new Error(`SFX cue out of range: ${c.note} @${c.at}`);
});
