// Single source of truth for scene timing. BINDING: these numbers come from
// the voiceover script. Keep them in sync with the picture.

export type SceneId = 'S1' | 'S2' | 'S3' | 'S4' | 'S5' | 'S6' | 'S7' | 'S8' | 'S9' | 'S10' | 'S11' | 'S12' | 'S13';

export type SceneDef = {
  id: SceneId;
  name: string;
  from: number;
  duration: number;
  eyebrow: string; // small label above the scene title / caption
  caption: string[]; // on-screen caption lines
  shot: string; // primary shotcraft card
};

export const SCENES: SceneDef[] = [
  { id: 'S1', name: 'Hook', from: 0, duration: 420, eyebrow: 'Winter', caption: ['Winter is shaadi season.', '120 guests.', 'Dadi. Draughty door.', '2 uncles. Not speaking.', '4 cousins. RSVP late.'], shot: 'type-assembly-moves/split-text-stagger + chart-live-moves/unit-dot-swarm-regroup' },
  { id: 'S2', name: 'Title', from: 420, duration: 240, eyebrow: 'Meet', caption: ['Shaadi Seating Solver', 'A seating plan in seconds. Built on AWS.'], shot: 'lead-word-zoom-assemble + overhead-camera-moves/tilt-reveal' },
  { id: 'S3', name: 'Events', from: 660, duration: 360, eyebrow: 'Events', caption: ['Data deletes itself 7 days after the event.'], shot: 'cursor-flyover' },
  { id: 'S4', name: 'Hall', from: 1020, duration: 420, eyebrow: 'Hall', caption: ['Warm. Draughty. Wheelchair space.'], shot: 'segmented-thumb-hero' },
  { id: 'S5', name: 'Guests', from: 1440, duration: 420, eyebrow: 'Guests', caption: ['120 guests. 40 households. 14 elders.'], shot: 'type-and-filter' },
  { id: 'S6', name: 'Rules', from: 1860, duration: 420, eyebrow: 'Rules', caption: ['Keep apart. Keep together.'], shot: 'hashtag-to-pill-materialize' },
  { id: 'S7', name: 'Solve', from: 2280, duration: 540, eyebrow: 'Solve', caption: ['4 parallel searches. Best plan wins. In seconds.'], shot: 'bezier-source-converge-merge + crash-zoom-punch' },
  { id: 'S8', name: 'Pin', from: 2820, duration: 300, eyebrow: 'Pin', caption: ['Pin anyone. Right on the plan.'], shot: 'fui-hud-moves/reticle-lock-on' },
  { id: 'S9', name: 'Late RSVP', from: 3120, duration: 480, eyebrow: 'Late RSVP', caption: ['Late RSVP? No one else moves.'], shot: 'speed-ramp-freeze/freeze-annotate' },
  { id: 'S10', name: 'Edit by hand', from: 3600, duration: 300, eyebrow: 'Edit', caption: ['Drag. Score updates live.'], shot: 'element-body-moves/contact-shadow-lift' },
  { id: 'S11', name: 'Share and print', from: 3900, duration: 360, eyebrow: 'Share', caption: ['Print cards. CSV. Read-only link.'], shot: 'card-flip-reveal' },
  { id: 'S12', name: 'Under the hood', from: 4260, duration: 540, eyebrow: 'Under the hood', caption: ['Serverless in Mumbai (ap-south-1).', 'About 2 cents per 1000 solves.'], shot: 'glow-flyline-moves/flyline-arc + slam-entrance-moves/score-slam' },
  { id: 'S13', name: 'Close', from: 4800, duration: 300, eyebrow: 'Shaadi Seating Solver', caption: ['Shaadi Seating Solver'], shot: 'tension-camera-moves/pull-back-isolation + logo-shrink-wordmark-lockup' },
];

export const sceneById = (id: SceneId) => {
  const s = SCENES.find((x) => x.id === id);
  if (!s) throw new Error(`Unknown scene ${id}`);
  return s;
};

/** Cut points between scenes and the transition used on each seam.
 *  Transitions are overlays that straddle the cut; they never shift scene timing. */
export type Seam = { at: number; kind: 'slash' | 'cut' | 'whip' | 'dip'; dur: number };
export const SEAMS: Seam[] = [
  { at: 420, kind: 'slash', dur: 16 }, // S1 -> S2: yellow dash bars wipe (brand motif)
  { at: 660, kind: 'cut', dur: 0 }, // S2 -> S3: continuous: browser frame already on screen
  { at: 1020, kind: 'whip', dur: 14 }, // S3 -> S4
  { at: 1440, kind: 'whip', dur: 14 }, // S4 -> S5
  { at: 1860, kind: 'whip', dur: 14 }, // S5 -> S6
  { at: 2280, kind: 'slash', dur: 16 }, // S6 -> S7: chapter change, setup -> solve
  { at: 2820, kind: 'cut', dur: 0 }, // S7 -> S8: same plan page, hard cut on action
  { at: 3120, kind: 'whip', dur: 14 }, // S8 -> S9
  { at: 3600, kind: 'cut', dur: 0 }, // S9 -> S10: same plan page
  { at: 3900, kind: 'whip', dur: 14 }, // S10 -> S11
  { at: 4260, kind: 'slash', dur: 16 }, // S11 -> S12: chapter change, product -> architecture
  { at: 4800, kind: 'dip', dur: 12 }, // S12 -> S13
];

const total = SCENES.reduce((n, s) => n + s.duration, 0);
if (total !== 5100) throw new Error(`Scene durations sum to ${total}, expected 5100`);
SCENES.forEach((s, i) => {
  if (i > 0 && SCENES[i - 1].from + SCENES[i - 1].duration !== s.from) throw new Error(`Gap before ${s.id}`);
});
