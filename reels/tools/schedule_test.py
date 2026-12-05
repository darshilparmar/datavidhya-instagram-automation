"""Upload <reel>/out/<slug>_A|B|C.mp4 to Vercel Blob and create a 3-trial hook test in D1.
usage: python3 schedule_test.py <reel_dir> <slug> <KEYWORD> <trial_date YYYY-MM-DD> "<title>" <caption_file> "A label|B label|C label" [thumb_ms]"""
import json, os, subprocess, sys, datetime
d, slug, kw, day, title, capf, labels = sys.argv[1:8]
thumb = int(sys.argv[8]) if len(sys.argv) > 8 else 1500
labels = labels.split("|")
cap = open(capf).read().strip()
files = {v: os.path.abspath(f"{d}/out/{slug}_{v}.mp4") for v in "ABC"}
js = "import { put } from '@vercel/blob'; import fs from 'node:fs'; const f=JSON.parse(process.argv[2]); const o={};" \
     "for (const [k,p] of Object.entries(f)) { const r=await put('reels/'+p.split('/').pop(), fs.readFileSync(p), {access:'public',contentType:'video/mp4',addRandomSuffix:true}); o[k]=r.url; } console.log(JSON.stringify(o));"
dash = "/home/claude/ig-automation/dashboard"
open(f"{dash}/_up.mjs", "w").write(js)
env = dict(os.environ)
for line in open(f"{dash}/.env.local"):
    if "=" in line and not line.startswith("#"):
        k, v = line.strip().split("=", 1); env[k] = v.strip('"')
out = subprocess.run(["node", "_up.mjs", json.dumps(files)], cwd=dash, env=env, capture_output=True, text=True, check=True).stdout
os.remove(f"{dash}/_up.mjs")
urls = json.loads(out.strip().splitlines()[-1])
t0 = datetime.date.fromisoformat(day)
trial_at = f"{t0}T13:30:00.000Z"; win_at = f"{t0 + datetime.timedelta(days=1)}T13:30:00.000Z"  # 7 PM IST (Darshil, 5 Dec)
now = datetime.datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%S.000Z")
q = lambda s: "'" + s.replace("'", "''") + "'"
sql = [f"INSERT INTO tests (title,slug,keyword,caption,decide_after_hours,winner_at,auto_publish,status,created_at,updated_at) VALUES ({q(title)},{q(slug)},{q(kw)},{q(cap)},24,{q(win_at)},0,'running',{q(now)},{q(now)});"]
for v, lab in zip("ABC", labels):
    sql.append(f"INSERT INTO posts (video_url,caption,keyword,publish_at,trial,share_to_feed,thumb_offset,title,status,attempts,test_id,hook,role,created_at,updated_at) VALUES ({q(urls[v])},{q(cap)},{q(kw)},{q(trial_at)},'MANUAL',0,{thumb},{q(title+' — trial '+v+' ('+lab+')')},'scheduled',0,(SELECT max(id) FROM tests WHERE slug={q(slug)}),{q(v)},'trial',{q(now)},{q(now)});")
open(f"/tmp/sched_{slug}.sql", "w").write("\n".join(sql))
r = subprocess.run(["npx", "wrangler", "d1", "execute", "datavidhya-autodm", "--remote", "--file", f"/tmp/sched_{slug}.sql"], cwd="/home/claude/ig-automation/worker", capture_output=True, text=True)
print(r.stdout[-300:], r.stderr[-300:] if r.returncode else "")
print(json.dumps({"slug": slug, "trials": trial_at, "winner": win_at, "urls": urls}, indent=1))
