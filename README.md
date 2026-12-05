# DataVidhya Instagram automation

Everything behind @datavidhya's Instagram: the comment→DM bot, the scheduler (reels, 3-trial hook tests, image posts and carousels), the dashboard, the reel engine and the Codex carousel agent.

| Folder | What | Runs on | Deploys |
|---|---|---|---|
| `worker/` | Comment→DM bot, publisher, hook-test winner picker, insights, `/api/*` | Cloudflare Worker `datavidhya-autodm` + D1 | push to `main` (Cloudflare Git integration) |
| `dashboard/` | https://datavidhya-dashboard.vercel.app (Stats, Rules, Leads, Schedule) | Vercel project `datavidhya-dashboard` | push to `main` → production; other branches → preview |
| `reels/` | Reel engine: HTML scenes → Playwright → ffmpeg, VO prep, hook variants, scheduling tools, style/hook libraries | Claude's workspace | — |
| `carousel-scheduler/` | Codex carousel agent: `AGENT.md` playbook + `schedule_carousel.mjs` | Darshil's Mac (Codex) | — |

## Rules
- **Git is the only way to production.** Don't deploy with `vercel deploy` or `wrangler deploy` by hand. If you have to (an emergency), commit the same code straight after.
- **Never commit secrets.** They live in Cloudflare (IG_TOKEN, APP_SECRET, VERIFY_TOKEN, STATS_KEY) and Vercel (WORKER_URL, STATS_KEY, DASHBOARD_PASSWORD, BLOB_READ_WRITE_TOKEN).
- **D1 migrations are manual and additive.** After merging a new file in `worker/migrations/`, run it once:
  `npx wrangler d1 execute datavidhya-autodm --remote --file worker/migrations/<file>.sql`
  Run the migration **before** merging code that needs it.
- **Test the worker before merging:**
  `cd worker && npx wrangler deploy --dry-run --outdir /tmp/wbundle && node scripts/test-feed.mjs /tmp/wbundle/index.js`
- **Build the dashboard before merging:** `cd dashboard && npm ci && npm run build`

Rendered media (mp4/wav/stills) is not in git. It lives in the Mac folder `Documents/DataVidhya/Instagram/datavidhya/` and on Vercel Blob.
