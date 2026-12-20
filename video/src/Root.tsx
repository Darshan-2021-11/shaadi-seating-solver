import React from 'react';
import { Composition } from 'remotion';
import { Explainer, type ExplainerProps } from './Explainer';
import { fileExists, loadManifest } from './footage';
import { Soundtrack } from './audio/Soundtrack';

// Remotion inlines REMOTION_* env vars into the bundle as process.env.
declare const process: { env: Record<string, string | undefined> };

export const RemotionRoot: React.FC = () => {
  return (
    <>
    <Composition
      id="Explainer"
      component={Explainer}
      durationInFrames={5100}
      fps={30}
      width={1920}
      height={1080}
      defaultProps={{ footage: [], voiceover: false, bgm: true, bgmVolume: 1, sfx: true, debug: false }}
      calculateMetadata={async ({ props }: { props: ExplainerProps }) => {
        const footage = props.footage.length > 0 ? props.footage : await loadManifest();
        // Voiceover plays only when requested (prop voiceover=true, or env REMOTION_VOICEOVER=1)
        // AND public/voiceover.wav exists, so a missing file never breaks a render.
        const wanted = props.voiceover || process.env.REMOTION_VOICEOVER === '1';
        const voiceover = wanted && (await fileExists('voiceover.wav'));
        return { props: { ...props, footage, voiceover } };
      }}
    />
    <Composition
      id="MusicSfx"
      component={Soundtrack}
      durationInFrames={5100}
      fps={30}
      width={320}
      height={180}
      defaultProps={{ music: true, sfx: true, voiceover: false, musicTrim: 1 }}
    />
    </>
  );
};
