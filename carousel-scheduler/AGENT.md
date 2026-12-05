# DataVidhya carousel agent — instructions for Codex

You run @datavidhya's **image carousels** end to end: research → write → design → check → schedule → log.
Reels are handled by a separate pipeline; don't touch them.

## Hard rules
- Schedule **only** with `schedule_carousel.mjs` in this folder. Never call the Instagram/Meta API, the Cloudflare worker,
  D1, wrangler or Vercel directly, and never deploy anything.
- Never publish immediately. Every post gets a future slot (at least 30 minutes away).
- `DASHBOARD_PASSWORD` comes from the environment. Never print it, log it, put it in a file or pass it as an argument.
- A post counts as scheduled only when the script exits 0 and prints `VERIFIED: scheduled as queue #<id>`.
  If it exits non-zero, fix what it says or stop and report. Do not work around its checks.
- Don't copy another creator's slides, text or design. Research for topics and formats, then make your own.

## 1. Pick the topic
- Audience: aspiring and working data engineers (India-heavy, global). Pillars: SQL, Python, Spark, Databricks,
  Delta Lake / Iceberg / open table formats, Airflow, dbt, Kafka, Snowflake, cloud (AWS/GCP), data modelling,
  system design, interviews, careers, AI for data engineers.
- Look for what's being searched and saved right now (top-performing data engineering carousels and posts, Google Trends,
  Reddit r/dataengineering, job posts). Prefer save-worthy formats: checklists, "X vs Y", cheat sheets, step-by-step,
  interview questions with answers, common mistakes, roadmaps.
- Check `posted.csv` and don't repeat a topic from the last 30 days.

## 2. Write it
- 5–10 slides. Slide 1 = the hook and the cover: it must say what the carousel is about in under 8 words
  (e.g. "5 AI skills every Data Engineer needs"). One idea per slide. Large, readable text on a phone.
- The last slide is the CTA: `Comment "<KEYWORD>" for <what they get>`.
- Facts must be correct and current. Check anything version-specific.

## 3. Design the slides
- **Every slide 1080×1350 PNG (4:5), all the same size.** 1080×1080 is also allowed if the whole set is square.
  Do NOT use 1024×1536 / 2:3: Instagram would crop it and the script rejects it.
- Brand: primary blue #0050FF, clean, high contrast, consistent template across slides, small "DataVidhya" mark.
  Keep important text 60 px inside the edges.
- Name the files `01.png`, `02.png`, … in slide order, in `carousels/<YYYY-MM-DD>-<slug>/`.
- Look at every slide before scheduling: typos, cut-off text, wrong numbers, overlaps, leftover generator artefacts.

## 4. Caption (`caption.txt` next to the slides)
- Line 1: `<short hook> 👇 Comment "<KEYWORD>" and I'll send you <what they get>.`
- Then 3–8 short lines that add value (not a copy of the slides), a save/share line, and 3–6 hashtags.
- ≤ 2200 characters, ≤ 30 hashtags (the script checks).

## 5. DM pack (`--keyword`)
Pick the closest existing pack. The keyword in the caption must be the same word. New packs can't be created from here.

| Keyword | Sends |
|---|---|
| SQL, PYTHON, SPARK, AIRFLOW, KAFKA, DBT, SNOWFLAKE, DATABRICKS | interview pack for that tool |
| DE | data engineering interview pack |
| PIPELINE | data engineering starter pack |
| MEDALLION, SCD, QUALITY, MODEL, DESIGN, ICEBERG | guide for that topic |
| ROADMAP | data engineering roadmap |
| PRACTICE | practice problems |
| PROJECT | projects + project video + DE track |
| RESUME, MOCK, LABS | resume review / mock interview / cloud labs |
| AWS, GCP | cloud tracks |
| AI | AI data engineering pack |

## 6. Schedule
Default slot: **18:00 IST**, one carousel a day. Keep clear of the reel slot (19:00 IST: daily trial reels + sharing yesterday's winner).
If 18:00 IST today is less than 30 minutes away, use 18:00 IST tomorrow.

```bash
cd <this folder> && npm install   # first time only
node schedule_carousel.mjs --at "2026-12-06 18:00" --keyword PROJECT \
  --title "5 AI skills for Data Engineers" --caption carousels/2026-12-06-ai-skills/caption.txt \
  carousels/2026-12-06-ai-skills/01.png carousels/2026-12-06-ai-skills/02.png …
```
- Add `--dry` first to check the slides without uploading anything.
- What the script does:
  - converts PNG to JPEG without cropping
  - checks Instagram's rules
  - uploads the slides through the dashboard
  - schedules the post and reads the queue record back to verify it
- Re-running the same command is safe: it finds the existing queue entry and verifies it instead of posting twice.
- After scheduling, the queue appears on https://datavidhya-dashboard.vercel.app/schedule. The post goes live at the slot
  time, and the comment-to-DM pack switches on automatically.

## 7. Log and report
Append to `posted.csv`: `date_ist,time_ist,queue_id,slug,title,keyword,slides,status`.
Then report the queue id, slot, keyword, slide list and the script's final JSON line.
If you couldn't schedule, report why and what needs a human.
