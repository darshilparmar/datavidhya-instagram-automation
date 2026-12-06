# Remotion templates (DataVidhya reels)

Tested 6 Dec 2026 with Remotion 4.0.548 in Claude's workspace (2 cores: 240 frames 1080×1920 in ~21 s).

| File | What |
|---|---|
| `MathExplainer.tsx` | L13 look: LaTeX header per beat (KaTeX), scatter, gold fit line, red residuals, chapter rail |
| `EngineReel.tsx` | Bridge to our engine: plays the VO, takes `cues` (s) + `words` from `engine/prep_vo.py`, sets the duration with `calculateMetadata`, draws 2–4-word karaoke captions with an optional Figma-style box on keywords (L15) |
| `render.mjs`, `render-engine.mjs` | Bundle + render with the local Playwright Chromium (`browserExecutable`), `concurrency` ≤ cores |

Setup: `npm i`, put `vo.m4a` + `props.json` (cues, words) in `public/`, `npm run render:engine`. On a Mac, `npx remotion studio` gives a live preview with a scrubber.

## Rules we follow (from Remotion's own guidance, in our words)
- Every motion comes from `useCurrentFrame()` + `interpolate()`/`Easing.spring()`/`Easing.bezier()`. No CSS transitions/animations, no `useFrame()` in three.js — they flicker in renders.
- Seconds → frames always through `fps` from `useVideoConfig()`.
- Keep `useCurrentFrame()` in the smallest component that needs it (captions, title, tracker each their own component).
- Prefer the `scale` / `translate` / `rotate` style props over a `transform` string; keep `interpolate` inline in `style` so Studio can edit it.
- Scenes: `<TransitionSeries>` when scenes should stay back-to-back, `<Sequence>` with explicit `from` otherwise.
- 3D (L15): `@remotion/three` `<ThreeCanvas width height>` with lights; animate only from the frame.
- Hand-drawn annotations (L14 marker style): `@remotion/rough-notation`, `progress` driven by the frame.
- Audio: our engine still does tightening, word timings, SFX and the −14 LUFS master; Remotion just plays the result.

Remotion also publishes agent skills (`npx remotion skills add` in a Remotion project, docs: https://www.remotion.dev/docs/ai/skills). They weren't installed in Claude's workspace; Darshil can add them to his own Claude Code / Codex setup if he wants.

Licence: DataVidhya is a 1-person team (Darshil, 6 Dec 2026), so Remotion's Free License covers production use. Re-check only if the team grows past 3 people.
