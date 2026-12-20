// Film soundtrack: music bed (two phrase-aligned passes, automated levels) + the SFX table.
// Mounted once in Explainer.tsx and alone in the `MusicSfx` composition (audio stem render).
import React from 'react';
import { Sequence, staticFile } from 'remotion';
import { Audio } from '@remotion/media';
import { CUES, SFX_FILE, SFX_META, cueFrom, cueGain } from './cues';
import { MUSIC_SRC, PASS_B_TRIM, XFADE, musicGain, passWeight } from './music';

const FILM = 5100;

export const Soundtrack: React.FC<{
  music?: boolean;
  sfx?: boolean;
  voiceover?: boolean; // VO present: duck music a further 4 dB in VO windows, SFX -2 dB
  musicTrim?: number; // master multiplier on the music bed (1 = as designed)
}> = ({ music = true, sfx = true, voiceover = false, musicTrim = 1 }) => {
  const sfxTrim = voiceover ? 10 ** (-2 / 20) : 1;
  return (
    <>
      {music && (
        <>
          <Sequence name="Music pass A" from={0} durationInFrames={XFADE.to} layout="none">
            <Audio src={staticFile(MUSIC_SRC)} volume={(f) => musicTrim * musicGain(f, voiceover) * passWeight(f, 'A')} />
          </Sequence>
          <Sequence name="Music pass B" from={XFADE.from} durationInFrames={FILM - XFADE.from} layout="none">
            <Audio
              src={staticFile(MUSIC_SRC)}
              trimBefore={PASS_B_TRIM}
              volume={(f) => musicTrim * musicGain(f + XFADE.from, voiceover) * passWeight(f + XFADE.from, 'B')}
            />
          </Sequence>
        </>
      )}
      {sfx &&
        CUES.map((c, i) => {
          const from = cueFrom(c);
          return (
            <Sequence key={i} name={`SFX ${c.sfx}: ${c.note}`} from={from} durationInFrames={Math.min(SFX_META[c.sfx].durF + 2, FILM - from)} layout="none">
              <Audio src={staticFile(SFX_FILE(c.sfx))} volume={cueGain(c) * sfxTrim} />
            </Sequence>
          );
        })}
    </>
  );
};
