// Footage manifest contract (written by the capture agent):
//   public/footage/manifest.json -> FootageEntry[]
// The composition loads it once in calculateMetadata and passes it down as a prop,
// so scenes never import the JSON directly and render fine while it is missing.
import { staticFile } from 'remotion';

export type Moment = {
  t: number; // seconds from the start of the clip
  label: string; // e.g. "click New event", "type Kapoor"
  x: number; // footage px (same space as width/height)
  y: number;
};

export type FootageEntry = {
  file: string; // path relative to public/, e.g. "footage/s3-events.mp4"
  scene: string; // "S3"
  kind: 'video' | 'still';
  width: number;
  height: number;
  durationSec?: number;
  moments: Moment[];
};

export type Manifest = FootageEntry[];

const normalise = (raw: unknown): Manifest => {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { files?: unknown }).files)
      ? (raw as { files: unknown[] }).files
      : [];
  return list
    .filter((e): e is FootageEntry => !!e && typeof e === 'object' && typeof (e as FootageEntry).file === 'string')
    .map((e) => ({
      ...e,
      file: e.file.replace(/^\/?(public\/)?/, ''),
      scene: String(e.scene).toUpperCase(),
      moments: Array.isArray(e.moments) ? [...e.moments].sort((a, b) => a.t - b.t) : [],
    }));
};

/** Fetch the manifest; returns [] when it is missing or invalid (placeholders render instead). */
export const loadManifest = async (): Promise<Manifest> => {
  try {
    const res = await fetch(staticFile('footage/manifest.json'));
    if (!res.ok) return [];
    return normalise(await res.json());
  } catch {
    return [];
  }
};

/** True when public/<path> exists (HEAD request). */
export const fileExists = async (path: string): Promise<boolean> => {
  try {
    const res = await fetch(staticFile(path), { method: 'HEAD' });
    return res.ok;
  } catch {
    return false;
  }
};

export const footageFor = (manifest: Manifest, scene: string): FootageEntry[] =>
  manifest.filter((e) => e.scene === scene.toUpperCase());

/** First entry for a scene, optionally the one whose file name contains `hint`. */
export const pickFootage = (manifest: Manifest, scene: string, hint?: string): FootageEntry | undefined => {
  const list = footageFor(manifest, scene);
  if (hint) return list.find((e) => e.file.includes(hint)) ?? list[0];
  return list[0];
};

/** Find a moment by (case-insensitive) label substring. */
export const momentByLabel = (entry: FootageEntry | undefined, needle: string): Moment | undefined =>
  entry?.moments.find((m) => m.label.toLowerCase().includes(needle.toLowerCase()));
