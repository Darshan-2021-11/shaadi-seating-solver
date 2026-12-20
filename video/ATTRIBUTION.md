# Attribution

## video-shotcraft (Apache License 2.0)

Parts of this Remotion project are adapted from **video-shotcraft**
(https://github.com/Vincentwei1021/video-shotcraft), installed at
`.claude/skills/video-shotcraft/`, licensed under the Apache License, Version 2.0
(full text: `.claude/skills/video-shotcraft/LICENSE`, or
http://www.apache.org/licenses/LICENSE-2.0).

Modified files (all were changed: re-skinned to the app's tokens and Archivo, retimed, trimmed):

| File here | Adapted from |
|---|---|
| `src/lib/motion.ts` | `demos/_fixtures/Polish.tsx` (bezier, EASE, ramp, mix, velocity), `assets/lib/helpers/rand.ts` (mulberry32), `assets/lib/helpers/motion.ts` (dampedSettle) |
| `src/components/Backdrop.tsx` | `demos/_fixtures/Polish.tsx` (Grain, Vignette, Backdrop) |
| `src/components/BrowserFrame.tsx` | `assets/lib/PageCam.tsx` (camera math) |
| `src/components/Cursor.tsx` | `demos/camera/cursor-flyover/CursorFlyover.tsx` (cursor arrow, travel arc, press, click ripple) |
| `src/components/Type.tsx` | `demos/typography/type-assembly-moves/SplitTextStagger.tsx` |
| `src/components/Caption.tsx` | `assets/lib/Caption.tsx` (structure only) |
| `src/components/Transitions.tsx` | `assets/lib/FlashCut.tsx`, `references/shots/transition/shot-transitions.md`, `demos/transition/wipe-transitions/BlindsSlice.tsx` (ideas) |
| `src/scenes/S12Hood.tsx` | `demos/effects/slam-entrance-moves/ScoreSlam.tsx`, `demos/effects/glow-flyline-moves/FlylineArc.tsx` (ideas) |
| `src/components/Shot.tsx` | `assets/lib/PageCam.tsx` (page-space / screen-space overlay split) |
| `src/scenes/S02Title.tsx` | `demos/typography/lead-word-zoom-assemble/LeadWordZoomAssemble.tsx` (timings, pivot rule), `demos/camera/overhead-camera-moves/TiltReveal.tsx` (idea) |
| `src/scenes/S03Events.tsx` | `demos/camera/cursor-flyover/CursorFlyover.tsx` (cursor leads camera) |
| `src/scenes/S04Hall.tsx` | `demos/interaction/segmented-thumb-hero/SegmentedThumbHero.tsx` (8f thumb slide, rubber band, overshoot) |
| `src/scenes/S05Guests.tsx` | `demos/interaction/type-and-filter/TypeAndFilter.tsx` (camera on the search field while typing) |
| `src/scenes/S06Rules.tsx` | `demos/interaction/hashtag-to-pill-materialize/HashtagToPillMaterialize.tsx` (materialise, hold, shrink into slot) |
| `src/scenes/S07Solve.tsx` | `demos/ui-entrance/bezier-source-converge-merge/BezierSourceConvergeMerge.tsx`, `demos/camera/crash-zoom-punch/CrashZoomReal.tsx` (6f push, one rebound) |
| `src/scenes/S08Pin.tsx` | `demos/effects/fui-hud-moves/ReticleLockOn.tsx` (fly-in, 2.2 -> 0.94 -> 1 shrink, bite frame, label) |
| `src/scenes/S09LateRsvp.tsx` | `demos/rhythm/speed-ramp-freeze/FreezeAnnotateReal.tsx` (hard freeze, shutter flash, viewfinder, superellipse marker loop, arrow) |
| `src/scenes/S10Edit.tsx` | `demos/ui-entrance/element-body-moves/ContactShadowLift.tsx` (contact shadow on the page plane) |
| `src/scenes/S11Share.tsx` | `demos/transition/card-flip-reveal/CardFlipReveal.tsx` (12f stagger, 4f anticipation, 16f flip to 194 deg, spring to 180) |
| `scripts/render-stills-fast.mjs` | `assets/scripts/render-stills-fast.mjs` (unmodified copy) |

Stage 7 review fixes (2026-12-20) changed `Caption.tsx`, `S08Pin.tsx`, `S09LateRsvp.tsx`,
`S10Edit.tsx`, `S11Share.tsx`, `S12Hood.tsx` and `S13Close.tsx` further (layout, framing and copy);
they remain derivative works under the same license.

Shot-card motion techniques referenced in the scene code come from
`references/shots/**` of the same project. No video-shotcraft branding, logos, textures or
copy appear in the film.

## Music (on by default)

`public/audio/bgm/house-vibez.mp3`: "House Vibez" by Lily J, from Mixkit
(https://assets.mixkit.co/music/745/745.mp3), under the **Mixkit Stock Music Free License**.

License re-checked 2026-12-20 at https://mixkit.co/license/ (text of the "Stock Music Free
License" modal, https://mixkit.co/license/modal/musicFree/):

> Items under the Mixkit Stock Music Free License can be used in your commercial and
> non-commercial projects for free. You're permitted to download, copy, modify, distribute and
> publicly perform the Music Items on any web or social media platform, including
> internet-based video on demand services, podcasts and advertisements.
> You're not allowed to use them in CDs or DVDs, video games or tv or radio broadcast. You're
> also not allowed to remix them (or incorporate in a music-only track), claim them as your own
> or register them on any rights management service.

The modal lists "YouTube videos" under Allowed. No attribution is required; this credit is a
courtesy. For a public YouTube upload: fine. Do not register the film's audio with Content ID or
another rights-management service, do not ship the music on its own, and do not use this cut on
TV/radio or disc. If YouTube shows a claim, forward it to team@mixkit.co (per the license page).
The film uses the track as published (trimmed, looped with a crossfade and level-automated in
`src/audio/music.ts`); it is not remixed into a music-only track.

## Sound effects

`public/audio/sfx/*.wav` (tick, tick-b, pop, thunk, hit, whoosh, riser, chime) are synthesised
from scratch with ffmpeg (`aevalsrc` sine / noise + envelopes, `scripts/make-sfx.sh`). No
samples or third-party recordings: original work of this project, no license restrictions.

## Font

Archivo (Omnibus-Type), SIL Open Font License 1.1, loaded via `@remotion/google-fonts`.

## Remotion

Rendering engine: Remotion (https://remotion.dev). Remotion has its own license; individuals
and small teams use it free, larger companies may need a company license
(https://github.com/remotion-dev/remotion/blob/main/LICENSE.md).
