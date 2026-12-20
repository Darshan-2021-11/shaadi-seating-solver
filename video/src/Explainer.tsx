// The full explainer: 13 scenes on fixed windows, seam overlays on
// top, optional voiceover, music bed + SFX (src/audio, on by default).
import React from 'react';
import { AbsoluteFill, Sequence, Track, staticFile } from 'remotion';
import { Audio } from '@remotion/media';
import { C } from './theme';
import { SCENES, sceneById } from './timeline';
import type { Manifest } from './footage';
import { Seams } from './components/Transitions';
import { StepTracker } from './components/StepTracker';
import { FilmFinish } from './components/FilmFinish';
import { Soundtrack } from './audio/Soundtrack';
import { S01Hook } from './scenes/S01Hook';
import { S02Title } from './scenes/S02Title';
import { S03Events } from './scenes/S03Events';
import { S04Hall } from './scenes/S04Hall';
import { S05Guests } from './scenes/S05Guests';
import { S06Rules } from './scenes/S06Rules';
import { S07Solve } from './scenes/S07Solve';
import { S08Pin } from './scenes/S08Pin';
import { S09LateRsvp } from './scenes/S09LateRsvp';
import { S09bChaosCap } from './scenes/S09bChaosCap';
import { S10Edit } from './scenes/S10Edit';
import { S11Share } from './scenes/S11Share';
import { S12Hood } from './scenes/S12Hood';
import { S13Close } from './scenes/S13Close';

export type ExplainerProps = {
  footage: Manifest; // filled by calculateMetadata from public/footage/manifest.json
  voiceover: boolean; // play public/voiceover.wav (needs the file; see README)
  bgm: boolean; // music bed (src/audio/music.ts), on by default
  bgmVolume: number; // master trim on the music bed, 1 = as mixed
  sfx?: boolean; // sound effects (src/audio/cues.ts), on by default
  debug: boolean; // scene id / shot card / frame in the corner
};

export const Explainer: React.FC<ExplainerProps> = ({ footage, voiceover, bgm, bgmVolume, sfx = true, debug }) => {
  const S = sceneById;
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <Track name="Scenes">
        <Sequence name="S1 Hook" from={S('S1').from} durationInFrames={S('S1').duration}>
          <S01Hook />
        </Sequence>
        <Sequence name="S2 Title" from={S('S2').from} durationInFrames={S('S2').duration}>
          <S02Title def={S('S2')} manifest={footage} />
        </Sequence>
        <Sequence name="S3 Events" from={S('S3').from} durationInFrames={S('S3').duration}>
          <S03Events def={S('S3')} manifest={footage} debug={debug} />
        </Sequence>
        <Sequence name="S4 Hall" from={S('S4').from} durationInFrames={S('S4').duration}>
          <S04Hall def={S('S4')} manifest={footage} debug={debug} />
        </Sequence>
        <Sequence name="S5 Guests" from={S('S5').from} durationInFrames={S('S5').duration}>
          <S05Guests def={S('S5')} manifest={footage} debug={debug} />
        </Sequence>
        <Sequence name="S6 Rules" from={S('S6').from} durationInFrames={S('S6').duration}>
          <S06Rules def={S('S6')} manifest={footage} debug={debug} />
        </Sequence>
        <Sequence name="S7 Solve" from={S('S7').from} durationInFrames={S('S7').duration}>
          <S07Solve def={S('S7')} manifest={footage} debug={debug} />
        </Sequence>
        <Sequence name="S8 Pin" from={S('S8').from} durationInFrames={S('S8').duration}>
          <S08Pin def={S('S8')} manifest={footage} debug={debug} />
        </Sequence>
        <Sequence name="S9 Late RSVP" from={S('S9').from} durationInFrames={S('S9').duration}>
          <S09LateRsvp def={S('S9')} manifest={footage} debug={debug} />
        </Sequence>
        <Sequence name="S9b Chaos Cap" from={S('S9b').from} durationInFrames={S('S9b').duration}>
          <S09bChaosCap def={S('S9b')} manifest={footage} debug={debug} />
        </Sequence>
        <Sequence name="S10 Edit by hand" from={S('S10').from} durationInFrames={S('S10').duration}>
          <S10Edit def={S('S10')} manifest={footage} debug={debug} />
        </Sequence>
        <Sequence name="S11 Share and print" from={S('S11').from} durationInFrames={S('S11').duration}>
          <S11Share def={S('S11')} manifest={footage} debug={debug} />
        </Sequence>
        <Sequence name="S12 Under the hood" from={S('S12').from} durationInFrames={S('S12').duration}>
          <S12Hood def={S('S12')} />
        </Sequence>
        <Sequence name="S13 Close" from={S('S13').from} durationInFrames={S('S13').duration}>
          <S13Close manifest={footage} />
        </Sequence>
      </Track>
      <Seams />
      <StepTracker />
      <FilmFinish />
      {voiceover && <Audio src={staticFile('voiceover.wav')} />}
      <Soundtrack music={bgm} sfx={sfx} voiceover={voiceover} musicTrim={bgmVolume} />
    </AbsoluteFill>
  );
};

export const SCENE_COUNT = SCENES.length;
