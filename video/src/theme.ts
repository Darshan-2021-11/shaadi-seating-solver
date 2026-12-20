// Design tokens for the explainer. Mirrors frontend/src/styles.css (direction D).
// Every colour, type size and motion value in the video comes from here.
import { loadFont } from '@remotion/google-fonts/Archivo';

const archivo = loadFont('normal', {
  weights: ['400', '500', '600', '700', '800', '900'],
  subsets: ['latin'],
});

export const FONT = {
  family: `${archivo.fontFamily}, system-ui, sans-serif`,
  mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace',
};

export const C = {
  bg: '#0a0a0a',
  card: '#151515',
  surface: '#1d1d1d',
  chip: '#262626',
  border: '#333333',
  borderStrong: '#5a5a5a',
  text: '#ffffff',
  muted: '#bdbdbd',
  yellow: '#ffd60a',
  yellowHover: '#ffe04d',
  onYellow: '#0a0a0a',
  blue: '#2a52ff',
  blueEdge: '#6d8cff',
  mint: '#60efc2', // together
  coral: '#ff8a8a', // apart / broken rule
  coralBg: '#3d1418',
  // seating group palette (palette.md), used for guest chips
  group: ['#d17e8b', '#70aff7', '#b686ba', '#c99669', '#60efc2', '#ffb7e0', '#b9e588', '#f69326'],
} as const;

// Type scale for a 1080px-short-side frame (aesthetic rule Q11: captions >= 56px,
// readable support text >= 32px).
export const TYPE = {
  hero: 168, // S2 title, S13 wordmark
  title: 120, // kinetic type in S1
  h1: 88, // scene titles
  caption: 48, // kinetic lower-third main line (was 60; review: chip covered too much footage)
  support: 36, // secondary lines, labels, URL
  label: 32, // eyebrows, legends (minimum readable)
} as const;

export const RADIUS = { sm: 10, md: 14, lg: 24, pill: 999 } as const;

// Motion personality: "bold, confident" -> between "professional trust" and
// "energetic bold" presets (pipeline.md). Entrances ~18-21f, snappy ease-out,
// small overshoot only where something lands.
export const MOTION = {
  enter: 18,
  exit: 12,
  hold: 30, // R1: key info holds >= 1s
  ease: [0.16, 1, 0.3, 1] as const, // snappy out
  move: [0.55, 0, 0.18, 1] as const, // camera: decisive start, soft landing
  land: [0.34, 1.45, 0.64, 1] as const, // overshoot ~8% for things that land
} as const;

export const FPS = 30;
export const WIDTH = 1920;
export const HEIGHT = 1080;
export const TOTAL_FRAMES = 5325; // keep in sync with timeline.ts TOTAL

// Hard offset shadow used on yellow buttons in the app (yellow on blue).
export const hardShadow = (dx = 6, dy = 6, color: string = C.blue) => `${dx}px ${dy}px 0 0 ${color}`;

export const alpha = (hex: string, a: number) => {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

export const LIVE_URL = 'main.d173emqz87pvbh.amplifyapp.com';
export const EVENT_LINE = 'WeMakeDevs x AWS Winter Hacks 2026';
