// Film finish laid over the whole picture: faint animated grain (a new deterministic noise
// pattern every frame: feTurbulence tile with seed = frame % 24 and a hashed offset, so it is
// cheap and identical on every render) plus a light vignette that also reaches the footage.
import React from 'react';
import { useCurrentFrame } from 'remotion';

const hash = (n: number) => {
  const x = Math.sin(n * 91.7 + 17.3) * 43758.5453;
  return x - Math.floor(x);
};

const TILE = 240;
const cache = new Map<number, string>();
const tile = (seed: number) => {
  const hit = cache.get(seed);
  if (hit) return hit;
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='${TILE}' height='${TILE}'>` +
    `<filter id='n' x='0' y='0' width='100%' height='100%' color-interpolation-filters='sRGB'>` +
    `<feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' seed='${seed}' stitchTiles='stitch'/>` +
    `<feColorMatrix type='saturate' values='0'/></filter>` +
    `<rect width='100%' height='100%' filter='url(#n)'/></svg>`;
  const url = `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
  cache.set(seed, url);
  return url;
};

export const FilmFinish: React.FC<{ grain?: number; vignette?: number }> = ({ grain = 0.04, vignette = 0.22 }) => {
  const frame = useCurrentFrame();
  const seed = (frame % 24) + 1;
  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      <div
        style={{
          position: 'absolute', inset: 0,
          background: `radial-gradient(ellipse 80% 80% at 50% 50%, rgba(0,0,0,0) 58%, rgba(0,0,0,${vignette}) 100%)`,
        }}
      />
      <div
        style={{
          position: 'absolute', inset: 0, opacity: grain,
          backgroundImage: tile(seed), backgroundSize: `${TILE}px ${TILE}px`,
          backgroundPosition: `${Math.floor(hash(frame) * TILE)}px ${Math.floor(hash(frame + 0.5) * TILE)}px`,
        }}
      />
    </div>
  );
};
