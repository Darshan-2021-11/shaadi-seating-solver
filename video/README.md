# Explainer video (Remotion)

Composition `Explainer`: 1920x1080, 30 fps, 5100 frames (2:50), 13 scenes. Scene windows
live in `src/timeline.ts` (single source of truth). Credits: `ATTRIBUTION.md`.

## Commands (run in `video/`)

```bash
npm ci                      # exact versions from package-lock.json
npm run dev                 # Remotion Studio
npx tsc --noEmit            # type-check
npm run styleframes         # QA stills -> out/styleframes/

# one still
npx remotion still src/index.ts Explainer out/f.png --frame=890

# many stills in one browser (fast review)
node scripts/render-stills-fast.mjs src/index.ts Explainer out/review 2540:s7.png 3500:s9.png

# silent master (h264, crf 18) -> out/explainer.mp4
npx remotion render src/index.ts Explainer out/explainer.mp4 --codec=h264 --crf=18 --concurrency=8

# review-fix stills of the changed scenes
node scripts/render-stills-fast.mjs src/index.ts Explainer out/fix 2960:s8.png 3550:s9.png 4030:s11.png 4640:s12.png 5060:s13.png

# check it
ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate:format=duration out/explainer.mp4
```

Props (`--props=file.json` or inline JSON): `voiceover` (false), `bgm` (true, music bed),
`bgmVolume` (1, master trim on the bed), `sfx` (true), `debug` (scene id + frame overlay),
`footage` (normally loaded from `public/footage/manifest.json` by `calculateMetadata`).
No-music version: `--props='{"bgm":false}'`; silent picture: `--props='{"bgm":false,"sfx":false}'`.

## Voiceover

The picture is fixed. Each scene has a window (start time and length in `src/timeline.ts`);
leave 1-2 s of slack at the end of each. The voiceover text is not stored in this repo.

### Record to the timings

1. Render the silent master (above) and play it while you read, or record scene by scene.
2. Scene start times (s): S1 0, S2 14, S3 22, S4 34, S5 48, S6 62, S7 76, S8 94, S9 104,
   S10 120, S11 130, S12 142, S13 160. Start each line about 0.3 s after its scene starts and
   finish before the next scene starts.
3. Export one mono or stereo WAV, 48 kHz, that starts at 0:00.000 of the film (pad the head
   with silence if needed) and is 170 s long or less. If you recorded per scene, place each take
   at its start time in any editor, or with ffmpeg:

   ```bash
   # example: two takes placed at 0 s and 14 s, mixed into one track
   ffmpeg -i s01.wav -i s02.wav -filter_complex \
     "[1]adelay=14000|14000[b];[0][b]amix=inputs=2:normalize=0" -ar 48000 voiceover.wav
   ```

### Put it in the film

Option A, render with the voice inside Remotion:

```bash
cp voiceover.wav public/voiceover.wav
npx remotion render src/index.ts Explainer out/explainer-vo.mp4 --codec=h264 --crf=18 --props='{"voiceover":true}'
# or: REMOTION_VOICEOVER=1 npx remotion render src/index.ts Explainer out/explainer-vo.mp4 --codec=h264 --crf=18
```

The track plays only when it is requested (prop or env) and `public/voiceover.wav` exists,
so a missing file never breaks a render. Music and SFX are on by default; with the voiceover
on, the bed auto-ducks a further 4 dB (SFX 2 dB) under each VO window (`src/audio/music.ts`).
This is the recommended route.

Option A2, mix the VO onto the finished `out/explainer.mp4` (music + SFX already in it)
without re-rendering. `voiceover.wav` is one file starting at frame 0 (built as above).
The film's audio is pulled down 4 dB and also ducked by the voice through a sidechain
compressor, then mixed with the voice:

```bash
ffmpeg -i out/explainer.mp4 -i voiceover.wav -filter_complex \
  "[1:a]aresample=48000,asplit=2[vo][sc];[0:a]volume=-4dB[bed];[bed][sc]sidechaincompress=threshold=0.03:ratio=4:attack=20:release=300[duck];[duck][vo]amix=inputs=2:normalize=0:duration=first[a]" \
  -map 0:v -map "[a]" -c:v copy -c:a aac -b:a 192k out/explainer-vo.mp4
```

Simpler variant without the sidechain (fixed -6 dB bed):
`ffmpeg -i out/explainer.mp4 -i voiceover.wav -filter_complex "[0:a]volume=-6dB[m];[m][1:a]amix=inputs=2:normalize=0:duration=first[a]" -map 0:v -map "[a]" -c:v copy -c:a aac -b:a 192k out/explainer-vo.mp4`

Option B, mux onto a silent master (`--props='{"bgm":false,"sfx":false}'`) without
re-rendering the picture:

```bash
ffmpeg -i out/explainer.mp4 -i voiceover.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 192k -shortest out/explainer-vo.mp4
```

Option C, mix in an editor: `out/music-sfx.wav` is the music + SFX stem (48 kHz stereo,
170 s, starts at frame 0, about -21 LUFS). Rebuild it with
`npx remotion render src/index.ts MusicSfx out/music-sfx.wav --codec=wav`
(add `--props='{"voiceover":true}'` for the version with the bed ducked a further 4 dB under
the VO windows). Pull the stem down a few dB under the voice if your VO is quiet.

## Sound

- `src/audio/music.ts`: music bed automation (two phrase-aligned passes of `house-vibez.mp3`
  with a 2 s crossfade; -22 LUFS bed under VO windows, lifts in the gaps, +5 dB swells on the
  S2 title, S7 winner and S12 reveal beats, 2 s fade-in, fade-out over the S13 hold; a further
  -4 dB in VO windows when the voiceover plays).
- `src/audio/cues.ts`: the single SFX table (peak frame per cue, derived from the scenes'
  beat tables, seams and tap frames). `src/audio/Soundtrack.tsx` mounts both.
- `public/audio/sfx/*.wav`: synthesised by `bash scripts/make-sfx.sh` (ffmpeg only, own work).

Old one-liner (static bed, no automation), kept for reference:

```bash
ffmpeg -i out/explainer.mp4 -i voiceover.wav -i public/audio/bgm/house-vibez.mp3 -filter_complex \
  "[2:a]volume=0.08,atrim=0:170,afade=t=out:st=167:d=3[m];[1:a][m]amix=inputs=2:normalize=0[a]" \
  -map 0:v -map "[a]" -c:v copy -c:a aac -b:a 192k -shortest out/explainer-vo-music.mp4
```

## Layout

- `src/timeline.ts`: scene windows and seams (single source of truth, asserts 5100 frames).
- `src/theme.ts`: tokens (direction D). `src/footage.ts`: manifest contract.
- `src/components/`: `BrowserFrame` (window + 2.5D camera, `focusAt`), `Shot` (one footage
  segment: camera keys, cursor taps, page and screen overlays, freeze), `Cursor`, `Caption`,
  `Type`, `SceneTitle`, `Transitions`, `Brand`, `GuestChip`, `Backdrop`.
- `src/scenes/`: `S01Hook`, `S02Title`, `S03Events` ... `S11Share`, `S12Hood`, `S13Close`,
  `ProductScene` (shared shell for S3-S11). `FootageScene` is the old generic scene, unused.
- `public/footage/`: real app footage + `manifest.json` (capture scripts in `capture/`; they
  write local edit tokens to `capture/state.json` and `capture/storage.json`, which are git-ignored).
