# Reel scripting rules (living document)

Updated: 2026-12-04. The weekly research run and every production session add lessons here, each with the evidence it came from (an outlier reel, a hook-test result, or Darshil's note). Newest lessons go at the top of "Lessons".

## Voice
- Darshil explaining to a student: short spoken sentences, simple Indian English, one idea per line. No essay words (leverage, robust, seamless, crucial, delve).
- Every ElevenLabs prompt starts with `[strong Indian accent]`. Use `[short pause]` between beats, CAPS on at most one stressed word per beat.
- Numbers written as numbers (1 TB, 365, 300×); every number must be true and in `fact_check`.

## Structure (45–75 s is fine: the top outliers run 54–165 s; retention comes from the open loop and tracker)
1. Hook (3–5 s): topic + question or claim + visible result. Never a greeting, never "In this video". In single-version reels the hook is in the same voice take as the body.
2. Setup in one line: the one thing the viewer needs to know (the table is partitioned by date).
3. Reveal in 2–3 beats, each with a visual change: show, don't list.
4. The rule or recap in one sentence, tied back to the hook ("…and that's your interview answer").
   Payoff = a consequence for a person (ops team sends riders, the bill drops), not just the mechanism.
5. CTA: `Comment <KEYWORD>, and I'll DM you my <pack title>.` The pack title comes from keywords.json.

## Hooks: the first 3 seconds (from frame-by-frame study of 7 outliers, research/2026-12-04-openings.md)
- **Frame 0 names the topic.** The viewer must know what they will learn from the first frame: a title ("OSI MODEL explained"), an "INTERVIEW QUESTION" tag plus the question, or the exact question on screen. A story opening ("Priya ordered biryani") is not a hook on its own; it comes after the topic.
- **Frame 0 also shows the subject** (the phone and the dashboard, the two queries, the table), never a blank or logo card. Text and object together.
- **Something happens by ~1.5 s**, and the result is shown first (order → ? → dashboard in 4.2 s; 1 GB → 400 MB). Explain after.
- **Line 1 is a question or a surprising true claim about something familiar**; the open loop lands within 5 s ("Let's follow one order", "So how…?").
- **A tracker stays on screen** for the whole reel: timer, HUD, progress rail of the stops, layer stack.
- On-screen hook text max ~12 words, one coloured phrase. 5 hook ideas per reel from at least 4 patterns in `library/hooks.json`.

## Captions (Instagram post text)
- Line 1 repeats the payoff in under 10 words. Then 1–3 short lines of the lesson. Then the CTA line with the keyword in quotes. Max 5 hashtags.

## Lessons
- 2026-12-04 · Start: Darshil does not want meme formats or one fixed animation style; vary looks per reel (styles.json rotation rules).
- 2026-12-04 · Sound: an ambient bed under the voice read as background noise. Voice + a few real effects only, effects at 0.3.

- 2026-12-04 · Hook: biryani v1 opened with "Priya ordered biryani" and a phone. Darshil: the first 1–3 s must say what the video is about. v2 opens with INTERVIEW QUESTION + the question + order → ? → dashboard (4.2 s) on frame 0; topic rule added above.
- 2026-12-04 · Captions on screen: small karaoke captions (2–3 words, current word lit, keywords teal) built from the voice's word timings, not big headline captions.

- 2026-12-05 · Hook test #1 (Parquet, trials ~15 h): A H14-versus "Same data. CSV: huge. Parquet: tiny." won by far: 10.9K views, 219 likes, 138 comments, 11.6 s avg watch, vs B counterintuitive-why 2.7K / 8.6 s and C listicle 1.3K / 5.5 s. The hook that SHOWS the result as a concrete contrast (two things, one visible difference) beat the clever claim and the question. Lead with the visible before/after; keep listicle openers for later tests.
