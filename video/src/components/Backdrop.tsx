// Dark stage. Ported from video-shotcraft demos/_fixtures/Polish.tsx (Grain, Vignette,
// Backdrop; Apache-2.0) and re-skinned to the app's flat #0a0a0a. The site is flat
// black with no gradients, so the light here is deliberately faint: it only keeps
// large black areas from banding and gives the browser frame a floor to sit on.
import React from 'react';
import { useCurrentFrame } from 'remotion';
import { C } from '../theme';

const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

const grainCache = new Map<string, string>();
const grainTile = (variant: number, tile: number, freq: number) => {
  const key = `${variant}|${tile}|${freq}`;
  const hit = grainCache.get(key);
  if (hit) return hit;
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='${tile}' height='${tile}'>` +
    `<filter id='g' x='0' y='0' width='100%' height='100%' color-interpolation-filters='sRGB'>` +
    `<feTurbulence type='fractalNoise' baseFrequency='${freq}' numOctaves='2' seed='${variant * 17 + 3}' stitchTiles='stitch'/>` +
    `<feColorMatrix type='matrix' values='0.33 0.33 0.33 0 0 0.33 0.33 0.33 0 0 0.33 0.33 0.33 0 0 0 0 0 0 1'/>` +
    `<feComponentTransfer><feFuncR type='linear' slope='2.4' intercept='-0.7'/><feFuncG type='linear' slope='2.4' intercept='-0.7'/>` +
    `<feFuncB type='linear' slope='2.4' intercept='-0.7'/></feComponentTransfer></filter>` +
    `<rect width='100%' height='100%' filter='url(#g)'/></svg>`;
  const url = `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
  grainCache.set(key, url);
  return url;
};

export const Grain: React.FC<{ opacity?: number; step?: number }> = ({ opacity = 0.07, step = 2 }) => {
  const frame = useCurrentFrame();
  const k = Math.floor(frame / Math.max(1, step));
  const tile = 256;
  return (
    <div
      style={{
        position: 'absolute', inset: 0, pointerEvents: 'none', opacity, mixBlendMode: 'soft-light',
        backgroundImage: grainTile(k % 6, tile, 0.85), backgroundSize: `${tile}px ${tile}px`,
        backgroundPosition: `${Math.floor(hash(k * 3 + 1) * tile)}px ${Math.floor(hash(k * 7 + 2) * tile)}px`,
      }}
    />
  );
};

export const Vignette: React.FC<{ strength?: number }> = ({ strength = 0.55 }) => (
  <div
    style={{
      position: 'absolute', inset: 0, pointerEvents: 'none',
      background: `radial-gradient(ellipse 75% 75% at 50% 46%, rgba(0,0,0,0) 50%, rgba(0,0,0,${strength}) 100%)`,
    }}
  />
);

/** Flat brand black + faint key light + optional grid floor. Put content after it. */
export const Backdrop: React.FC<{ light?: { x: number; y: number }; glow?: string; grid?: boolean }> = ({
  light = { x: 0.5, y: 0.35 },
  glow = 'rgba(255,255,255,0.045)',
  grid = false,
}) => (
  <div style={{ position: 'absolute', inset: 0, background: C.bg, overflow: 'hidden' }}>
    <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(ellipse 60% 55% at ${light.x * 100}% ${light.y * 100}%, ${glow} 0%, rgba(255,255,255,0) 70%)` }} />
    {grid && (
      <div
        style={{
          position: 'absolute', inset: 0, opacity: 0.5,
          backgroundImage: `linear-gradient(${C.card} 2px, transparent 2px), linear-gradient(90deg, ${C.card} 2px, transparent 2px)`,
          backgroundSize: '96px 96px', backgroundPosition: '-1px -1px',
          maskImage: 'radial-gradient(ellipse 70% 70% at 50% 50%, #000 30%, transparent 85%)',
          WebkitMaskImage: 'radial-gradient(ellipse 70% 70% at 50% 50%, #000 30%, transparent 85%)',
        }}
      />
    )}
    <Vignette />
    <Grain />
  </div>
);
