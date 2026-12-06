---
name: ig-reel-replicate
description: Turn outlier reels from the ig-niche-research step into finished @datavidhya animated data engineering reels, voiced in Darshil's ElevenLabs voice, with real sound effects and 5 hook variants each. Use when asked to replicate or remake outlier reels, write reel scripts or hooks, make a voiceover reel, or produce reels for the Schedule tab.
---

# Replicate outlier reels as animated DE reels

Step 2 of the @datavidhya pipeline: research → **replicate** → schedule (dashboard Schedule tab, trial reels) → comment-to-DM.

## Style rules (from Darshil)
- **Animated explainers only.** No memes, no face-cam, and no copying @datavidhya's old meme reels (4 Dec 2026).
- **Always consider different animation styles** (4 Dec 2026): never default to one look; follow step 0.
- Take the **format** from the outlier (spot-the-difference, mechanism on a tiny example, a story through every layer), never its content. Topic: data engineering, AI data engineering, SQL, Python, Spark, Airflow, Kafka, AWS, GCP, dbt, foundations.
- Brand constants in every look: small Datavidhya mark at the bottom, DataVidhya blue #0050FF for the CTA, green = good, red = bad, amber = numbers, JetBrains Mono for code. Everything else (palette, type, layout, 2D/3D) comes from the chosen look in `library/styles.json`.
- Motion is continuous and fast: about one idea every 3 s; things move, morph and light up rather than cutting between slides.
- Every claim must be true and checkable. Write a `fact_check` line per reel. Never invent stats; no brand logos.
- CTA = `Comment “KEYWORD”` where KEYWORD exists in `automation/instagram-automation/worker/src/keywords.json`, and the promise matches that pack's `title` ("my complete SQL interview pack").

## Before every reel: read the inbox and the libraries
Check `inbox/` in the DataVidhya folder first. Anything new there is Darshil's direct input: fold it into the libraries (styles, hooks, scripting, tools), then move it to `inbox/_processed/<date>/` with a short note of what it became. Then read `library/scripting.md` (rules + lessons) and `library/tools.json` (use one 'to-try' tool when it fits the chosen look).
After a hook test is decided, copy its numbers into `results` of each hook's pattern in `library/hooks.json` and add a dated lesson to `scripting.md` if the winner says something (e.g. quiz hooks beat cost-shock hooks).

## Test one thing at a time (hook, voice or audio)
Every daily test changes exactly ONE variable so the winner tells us something:
- **Hook test**: same video and voice, 3 different hooks (default, always 3).
- **Voice test**: same hook and video, 3 voices from `library/voices.json` that suit the reel's vibe; Darshil's voice is always one of them (control). Each voice needs its own body + hook audio, and its own cues, because pacing differs. Build with `variants.json` (see engine/build.py). Costs about 3 bodies of ElevenLabs credits instead of 1.
- **Audio test** (later): same everything, music bed vs none.
Rough rotation: two hook tests, then one voice test; use the best hook pattern so far in voice tests. Record the test kind and the winner in `reels/style_log.json`, and the per-voice numbers in `voices.json` results.

## Hook tests (the daily loop) — ALWAYS 3 trial versions
**Every reel goes out as exactly 3 trial reels** (Darshil, 5 Dec 2026): same body, 3 different hooks from 3 different hook patterns, `MANUAL` graduation. Never schedule a reel as a single normal reel. 24 h after the last one is live, the bot picks the winner (views + 10 × likes + 20 × comments) and marks it on the dashboard. **Never re-post the winner as a new reel** (Darshil, 5 Dec): the winning trial is shared to everyone in the Instagram app ("Share to everyone"), because Meta's API can't graduate trial reels. Tests are created with auto_publish = 0. Create tests from the dashboard (Schedule → Hook test) or `POST /api/tests` on the worker. One reel per day: today's trials + yesterday's winner.

## 0. Choose a look, a format and hooks (always vary)
The libraries live in `library/`: **`styles.json`** (12 looks such as code cards, chalkboard, UI-mock story, isometric world, 3D cutaway, algo stage, fable, split metaphor, big-number trick, neon charts, tiles + avatar, retro terminal, plus 13 story formats) and **`hooks.json`** (17 opening patterns). Each entry has evidence (the outlier reels it came from) and `used_in`. They are refreshed weekly by a scheduled task, so re-read them every time.

Rotation rules, checked against `reels/style_log.json` (one line per reel made):
1. A reel = one **look** + one **format**, picked for the topic (`de_fits`). Look and format are independent: any format can be drawn in any look.
2. Never the same look as either of the last 2 reels; a batch of 3 uses 3 different looks.
3. At least one reel per week uses a look we have never built (`used_in` empty), so the library keeps getting tested.
4. The 5 hooks of a reel come from at least 4 different hook patterns; write `pattern` on every hook. Prefer patterns with good `results`; still try one untested pattern per reel.
5. New looks need their own `scene.html` written from scratch for that look (start from a template only when the look already has one). Never copy a competitor's characters, mascots, logos or exact layouts, and never use licensed characters; take the idea of the look, not the artwork.
6. After building, append to `reels/style_log.json`, add the reel to `used_in` in both libraries, and after trial reels have run ~7 days add their numbers to each hook pattern's `results`: `{reel, hook, views, follows, date}`.

## 1. Pick and write (reels.json)
Read `research/<date>/scored.json` + `captions.txt`. Pick outliers whose format transfers to DE. For each reel write an entry like `templates/reels.example.json`:
`slug, title, look, format, source{handle,code,views,x_median,format}, keyword, fact_check, hooks[5]{id,pattern,on_screen,vo}, body_vo, beats[], caption`.
Body 35–45 s spoken; hooks 3–6 s, each a different angle (cost shock, quiz, interview question, "most people get it wrong", a number). Hashtags ≤ 5.

## 2. Voice (ElevenLabs MCP)
- Default voice **"Darshil Tutorial Voice" `xidwWBinKZKEpDi3OBrL`**, model **`eleven_v4`**, `generations_count: 1`. In a voice test, the other voices come from `library/voices.json`.
- Every prompt starts with **`[strong Indian accent]`** so it never drifts to an English accent. Use `[short pause]` between beats; CAPS for one stressed word.
- `creative_create_flow` once per reel, then one `creative_generate_speech` for the body and one per hook (variants share the body).
- `creative_get_flow_run_status` gives `content_url` and **word timings**: download with curl into `<reel>/vo/body.mp3`, `vo/hook_<X>.mp3`.
- Cost guide: about 15 credits per second of speech (a 43 s body ≈ 630 credits, a hook ≈ 80–120).

## 3. Cues and tightening
Write `cues_raw.json` (cue name → time of the word in the original take) from the word timings, then for each file:
`python3 engine/audio_prep.py vo/X.mp3 vo/X.wav cues.json vo/X.cues.json`. Pauses longer than 0.3 s are shortened to 0.18 s and cues remapped.

## 4. Scene
`<reel>/scene.html` defines `window.setup(cfg)` and `window.render(t)`: a pure function of time (no CSS animations or timers), so every frame is exact. Mode `hook` draws the hook text over the opening layout; mode `body` runs the cues. The hook's last frame must match the body's first frame. Start from `templates/scene.partition.html`. Fonts are injected by the engine (`Inter`, `JB`).
Check stills before rendering: `python3 engine/render.py stills scene.html cfg_body.json stills 2 12.8 25 …`, then look at them (text wraps, things hidden under labels, contrast on a phone).

## 5. Sound (real SFX + earshot)
- **No ambient bed** (it was heard as background noise). Voice plus a few real effects only.
- Effects are **real CC0 recordings from Openverse/Freesound** in `engine/sfx_lib/` (credits in `CREDITS.json`), mixed at **0.3** of full scale under the voice (`sfx.GAIN`); click and tick are trimmed further.
- Kinds: `whoosh` (panel change), `thud` (new focus), `ping` (the one right answer lights up), `click` (a badge or counter lands), `tick` / `ticks:N:span` (a sweep), `pop` (the big number), `chime` (CTA).
- Before adding a new sound, check it with **earshot** (`github.com/Leonxlnx/earshot`, listen extra installed): `api.realness(f)` must say "real or pro-produced" and `api.match(f, "<what it should be>", alts=[…])` must be strong or plausible. Search Openverse with `license=cc0` and a User-Agent; it rate-limits hard, so make one query per sound.
- `events.json` maps cue names to kinds.

## 6. Build and check
**Single-take reels (default since 5 Dec):** one voice take for hook + body, captions from word timings (ElevenLabs words, or faster-whisper `small.en` on the tightened wav when the API returns none). Add `hooks.json` = `{"cut": "<cue where the body starts>", "variants": [A "orig", B/C with their own tightened hook wav + on-screen tag/html + hook cues]}` and run `python3 engine/build_single.py <reel>` → `out/<slug>_A|B|C.mp4`. The scene must read the hook headline from `cfg.hook`.
Older split hook/body reels: `python3 engine/build.py <reel>` renders the body once and each hook, concatenates them, mixes voice and effects, masters with earshot real-sound `master.py` (-14 LUFS, ceiling 0.6), and writes `out/<slug>_hook-<X>.mp4` (1080×1920, 30 fps, H.264 + AAC 192k). `REUSE=1` skips re-rendering frames when only audio changed.
Checks before delivering:
- `earshot measure out/…mp4`: about -14 LUFS, true peak ≤ -1 dBTP **after AAC**.
- `earshot timeline out/…mp4 --video … --cues cues.json`: most cues within 1 frame, all within 100 ms; no "music" read on a tick run; nothing louder than the voice.
- Frames at the key cues match what the voice says.

## 7. Deliver
Copy `out/*.mp4` to `reels/<date>/<slug>/` in the DataVidhya folder. Schedule as a **hook test with 3 trials** (dashboard Schedule → Hook test, or a `tests` row + 3 `posts` rows with role 'trial', trial 'MANUAL'): trials at 19:00 IST (7 PM, Darshil 5 Dec); the next day at the same time the bot marks the winner and Darshil taps "Share to everyone" on that trial. Daily rhythm: today's 3 trials + yesterday's winner shared to followers.

## Files
```
engine/audio_prep.py  tighten VO, remap cues
engine/render.py      Playwright frame renderer (stills | video), injects fonts
engine/sfx.py         real-SFX placement (sfx_lib) with synth fallback
engine/build.py       body + hooks → mastered MP4s
engine/master.py      from earshot skills/real-sound (MIT, LICENSE.earshot)
engine/fonts/         Inter + JetBrains Mono (OFL)
engine/sfx_lib/       CC0 recordings + CREDITS.json
templates/            reels.example.json, scene.partition.html (look L01), events.example.json
library/styles.json   looks + formats with evidence and usage (weekly refresh)
library/hooks.json    hook patterns with evidence, usage and results (weekly refresh)
library/tools.json    toolchain in use + candidates to try (weekly refresh, Darshil's inbox)
library/voices.json   ElevenLabs voices per vibe/look (Darshil's voice = control) + results
library/scripting.md  living scripting rules and dated lessons
inbox/                (in the DataVidhya folder) Darshil drops styles, hooks, scripts, tools, results
reels/style_log.json  (in the DataVidhya folder) every reel made: look, format, keyword
```
Needs: Python 3.10+, numpy, playwright + Chrome, ffmpeg, pyloudnorm, scipy; earshot (`pip install "earshot[listen] @ git+https://github.com/Leonxlnx/earshot"` + CPU torch) for the listening checks.


## Remotion (from 6 Dec 2026)
New looks L13–L16 (see `research/2026-12-06-animated-styles.md`) are built in Remotion: `templates/remotion/` (React + KaTeX + SVG, `npm i` then `node render.mjs`; pass `browserExecutable` = the local Playwright Chromium, `concurrency` ≤ cores). Audio stays in our engine (prep_vo, whisper words, SFX, master); pass VO path, word timings and cues to the composition as inputProps. Licence: Free License applies (DataVidhya is a 1-person team, confirmed 6 Dec 2026); re-check only if the team grows past 3. Remotion is cleared for production reels.
Study rules from the 4 reels: morph each beat from the previous visual (don't cut), show the whole map in the first 1.5 s, keep one colour per meaning for the whole video, one real example throughout, end with a callback + 'send it to someone learning X'.

Remotion builds: compositions live in `reels/remotion/src/` (registered in Root.tsx, props {cues, caps}); reel folder gets `remotion.json` {"composition": "<Id>"}; `python3 engine/build_remotion.py <reel> ["s1,s2"]` renders stills or the full reel (Remotion video + our VO/SFX mix + master). First test: 2026-12-06/format-chain (FormatChain, L13/F14, 51 s, render 2m41s).
