// Music bed: level automation for public/audio/bgm/house-vibez.mp3 ("House Vibez", Lily J,
// Mixkit Stock Music Free License; see ATTRIBUTION.md).
//
// The source is 111.5 s long and the film 170 s, so the bed is two passes of the file with a
// 2 s equal-power crossfade, phrase-aligned: the second pass starts exactly 32 bars
// (128 beats at ~121.97 BPM, measured) earlier in the file, so the beat grid stays in step
// (measurement spread +-25 ms over the 32 bars; inaudible inside a ducked 2 s crossfade).
//   pass A: file 0 s -> 94.5 s, film frames 0 -> 2835 (fades out 2775-2835, under the S7->S8 cut)
//   pass B: file 29.6 s -> 107 s, film frames 2775 -> 5100 (the file's own outro under S13)
//
// Levels (file integrated loudness measured -10.8 LUFS):
//   VOICE  -11.2 dB -> bed about -22 LUFS under every voiceover window
//   GAP     -8.5 dB -> about -19 LUFS in the slack between VO lines
//   SWELL   -6.0 dB -> +5 dB over the bed on the S2 title, the S7 winner and the S12 reveal gaps
//   with public/voiceover.wav present, a further -4 dB inside the VO windows.
// Fade in over the first 2 s; fade out over the S13 final hold.
import { SCENES, type SceneId, sceneById } from '../timeline';
import { S2_BEATS } from '../scenes/S02Title';
import { S7_BEATS } from '../scenes/S07Solve';
import { S12_BEATS } from '../scenes/S12Hood';
import { S13_BEATS } from '../scenes/S13Close';

export const MUSIC_SRC = 'audio/bgm/house-vibez.mp3';

const FPS = 30;
const BEAT_S = 60 / 121.97; // measured: onset autocorrelation 122.03, kick-onset phase drift minimum 121.95
export const LOOP_SHIFT_F = Math.round(128 * BEAT_S * FPS); // 32 bars = 1889 f
export const XFADE = { from: sceneById('S8').from - 45, to: sceneById('S8').from + 15 }; // pass A -> pass B
export const PASS_B_TRIM = XFADE.from - LOOP_SHIFT_F; // file frame where pass B starts

export const LEVEL_DB = { voice: -11.2, gap: -8.5, swell: -6, voDuck: -4 };
const RAMP = 12; // frames for every level change (no zipper, no pumping)

// VO windows: each scene's line starts ~6 f into the window and runs words / 2.3 wps
// + 0.5 s, capped 12 f before the window ends.
const WORDS: Record<SceneId, number> = {
  S1: 26, S2: 13, S3: 25, S4: 26, S5: 23, S6: 23, S7: 31, S8: 15, S9: 26, S9b: 28, S10: 20, S11: 23, S12: 40, S13: 14,
};
export const VO_WINDOWS = SCENES.map((s) => {
  const from = s.from + 6;
  const len = Math.round((WORDS[s.id] / 2.3 + 0.5) * FPS);
  return { id: s.id, from, to: Math.min(from + len, s.from + s.duration - 12) };
});

const F = (id: SceneId, local: number) => sceneById(id).from + local;
// Swells: [start of rise, end of fall]; full level between start+RAMP and end-RAMP.
export const SWELLS = [
  { from: F('S2', 0), to: F('S2', S2_BEATS.snap2 + 36), note: 'S2 title lands' },
  { from: F('S7', S7_BEATS.decide - 30), to: F('S7', S7_BEATS.decide + 34), note: 'S7 riser + winner' },
  { from: F('S12', S12_BEATS.sam - 4), to: F('S12', S12_BEATS.lift + 22), note: 'S12 SAM template beat + lift' },
  { from: F('S12', S12_BEATS.tiles[2] - 6), to: F('S12', S12_BEATS.tiles[2] + 30), note: 'S12 cost slam' },
];

const FADE_IN = 60;
const FADE_OUT = { from: F('S13', S13_BEATS.settled), to: F('S13', 300) };

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** 0..1 membership of frame f in [a, b] with RAMP-frame linear edges. */
const inside = (f: number, a: number, b: number) => Math.min(clamp01((f - a) / RAMP), clamp01((b - f) / RAMP));
const anyOf = (f: number, ws: { from: number; to: number }[]) => ws.reduce((m, w) => Math.max(m, inside(f, w.from, w.to)), 0);
const smooth = (x: number) => x * x * (3 - 2 * x);

/** Music level in dB at a film frame (before pass crossfade and fades). */
export const musicDb = (f: number, voiceover: boolean) => {
  const v = smooth(anyOf(f, VO_WINDOWS));
  const s = smooth(anyOf(f, SWELLS));
  let db = LEVEL_DB.gap + v * (LEVEL_DB.voice - LEVEL_DB.gap);
  db = db + s * (LEVEL_DB.swell - db);
  if (voiceover) db += v * LEVEL_DB.voDuck;
  return db;
};

/** Linear music gain at a film frame, including the 2 s fade-in and the S13 fade-out. */
export const musicGain = (f: number, voiceover: boolean) => {
  const fadeIn = smooth(clamp01(f / FADE_IN));
  const fadeOut = 1 - smooth(clamp01((f - FADE_OUT.from) / (FADE_OUT.to - FADE_OUT.from)));
  return 10 ** (musicDb(f, voiceover) / 20) * fadeIn * fadeOut;
};

/** Equal-power crossfade weights for the two passes. */
export const passWeight = (f: number, pass: 'A' | 'B') => {
  const p = clamp01((f - XFADE.from) / (XFADE.to - XFADE.from));
  return pass === 'A' ? Math.cos((p * Math.PI) / 2) : Math.sin((p * Math.PI) / 2);
};
