// Render the styleframe stills (one browser, via shotcraft's render-stills-fast.mjs).
// Usage: node scripts/styleframes.mjs [--props=props.json]
import { spawnSync } from 'node:child_process';
const extra = process.argv.slice(2);
const frames = [
  '280:sf1-hook.png', // S1 "2 uncles. Not speaking."
  '560:sf1b-title.png', // S2 title + window rising
  '890:sf2-events.png', // S3 events, push-in + caption
  '4540:sf3b-hood-diagram.png', // S12 architecture
  '4690:sf3-hood.png', // S12 cost tiles
  '5060:sf4-close.png', // S13 lockup hold
];
const r = spawnSync('node', ['scripts/render-stills-fast.mjs', 'src/index.ts', 'Explainer', 'out/styleframes', ...extra, ...frames], { stdio: 'inherit' });
process.exit(r.status ?? 1);
