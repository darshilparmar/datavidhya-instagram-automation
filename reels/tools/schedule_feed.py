"""Schedule an image post or carousel in the feed queue (same rules as the dashboard's Image post / Carousel tab).

usage: python3 schedule_feed.py --at 2026-12-05T12:30:00Z --keyword PROJECT --title "…" --caption caption.txt \
           --key <idempotency-key> slide1.png slide2.png …   (order on the command line = slide order)

• PNG/JPEG in → Instagram JPEG out: alpha flattened on white, converted to sRGB, never cropped;
  only scaled down (same aspect ratio) if wider than 1440 px; quality 95 (lowered only if over 8 MB).
• Validated with the worker's own validateFeedRequest (ratio 4:5–1.91:1, all slides match slide 1, ≤ 8 MB, ≤ 10).
• Uploaded to Vercel Blob, each URL HEAD-checked (image/jpeg), then inserted with INSERT OR IGNORE keyed on --key,
  so running it twice never makes two queue entries.
"""
import argparse, io, json, os, subprocess, sys, datetime
from PIL import Image, ImageCms

ap = argparse.ArgumentParser()
ap.add_argument("--at", required=True); ap.add_argument("--keyword"); ap.add_argument("--title", required=True)
ap.add_argument("--caption", required=True); ap.add_argument("--key", required=True); ap.add_argument("--out", default="/tmp/feed_jpegs")
ap.add_argument("--dry", action="store_true"); ap.add_argument("images", nargs="+")
a = ap.parse_args()
DASH, WORKER = "/home/claude/ig-automation/dashboard", "/home/claude/ig-automation/worker"
MAX_W, MAX_BYTES = 1440, 8 * 1024 * 1024
os.makedirs(a.out, exist_ok=True)

def to_jpeg(path, n):
    im = Image.open(path); im.load()
    icc = im.info.get("icc_profile")
    if icc:  # convert to sRGB
        try:
            src = ImageCms.ImageCmsProfile(io.BytesIO(icc))
            im = ImageCms.profileToProfile(im.convert("RGBA" if im.mode in ("RGBA", "LA", "P") else "RGB"), src, ImageCms.createProfile("sRGB"),
                                          outputMode="RGBA" if im.mode in ("RGBA", "LA", "P") else "RGB")
        except Exception as e: print("  (colour profile ignored:", e, ")")
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA"); bg = Image.new("RGB", im.size, (255, 255, 255)); bg.paste(im, mask=im.split()[3]); im = bg
    else:
        im = im.convert("RGB")
    w, h = im.size
    if w > MAX_W: im = im.resize((MAX_W, round(h * MAX_W / w)), Image.LANCZOS)
    for q in (95, 92, 90, 85, 80):
        buf = io.BytesIO(); im.save(buf, "JPEG", quality=q, subsampling=0, optimize=True)
        if buf.tell() <= MAX_BYTES: break
    out = os.path.join(a.out, f"{n:02d}-{os.path.splitext(os.path.basename(path))[0]}.jpg")
    open(out, "wb").write(buf.getvalue())
    return {"file": out, "width": im.size[0], "height": im.size[1], "bytes": buf.tell(), "src": f"{path} {w}x{h}", "quality": q}

slides = [to_jpeg(p, i + 1) for i, p in enumerate(a.images)]
for i, s in enumerate(slides, 1): print(f"slide {i}: {s['src']} → {s['width']}x{s['height']} {s['bytes']/1048576:.2f} MB q{s['quality']}")
caption = open(a.caption).read().strip()
at = datetime.datetime.fromisoformat(a.at.replace("Z", "+00:00")).astimezone(datetime.timezone.utc)
if at < datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(minutes=2):
    sys.exit(f"publish time {at.isoformat()} has passed or is too close — pick a new slot")

env = dict(os.environ)
for line in open(f"{DASH}/.env.local"):
    if "=" in line and not line.startswith("#"):
        k, v = line.strip().split("=", 1); env[k] = v.strip('"')

# validate with the worker's own rules (placeholder URLs; real ones are checked after upload)
req = {"items": [{"image_url": "https://x.public.blob.vercel-storage.com/s.jpg", **{k: s[k] for k in ("width", "height", "bytes")}} for s in slides],
       "caption": caption, "keyword": a.keyword, "publish_at": at.isoformat()}
v = subprocess.run(["node", "--input-type=module", "-e",
    f"import {{ validateFeedRequest }} from '{WORKER}/src/feed-posts.js'; import fs from 'node:fs';"
    f"const K=JSON.parse(fs.readFileSync('{WORKER}/src/keywords.json','utf8')); const e=validateFeedRequest(JSON.parse(process.argv[1]),K); console.log(e||'OK'); process.exit(e?1:0);",
    json.dumps(req)], capture_output=True, text=True)
print("validation:", v.stdout.strip() or v.stderr.strip())
if v.returncode: sys.exit(1)
if a.dry: sys.exit(0)

js = ("import { put } from '@vercel/blob'; import fs from 'node:fs'; const f=JSON.parse(process.argv[2]); const o=[];"
      "for (const p of f) { const r=await put('images/'+p.split('/').pop(), fs.readFileSync(p), {access:'public',contentType:'image/jpeg',addRandomSuffix:true});"
      " const h=await fetch(r.url,{method:'HEAD'}); if(!h.ok||!(h.headers.get('content-type')||'').includes('image/jpeg')) throw new Error('bad upload '+r.url+' '+h.status+' '+h.headers.get('content-type'));"
      " o.push(r.url); } console.log(JSON.stringify(o));")
open(f"{DASH}/_upimg.mjs", "w").write(js)
try:
    out = subprocess.run(["node", "_upimg.mjs", json.dumps([s["file"] for s in slides])], cwd=DASH, env=env, capture_output=True, text=True, check=True).stdout
finally:
    os.remove(f"{DASH}/_upimg.mjs")
urls = json.loads(out.strip().splitlines()[-1])

now = datetime.datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%S.000Z")
q = lambda s: "NULL" if s is None else "'" + str(s).replace("'", "''") + "'"
kind = "IMAGE" if len(slides) == 1 else "CAROUSEL"
pid = f"(SELECT id FROM feed_posts WHERE client_key={q(a.key)})"
sql = [f"INSERT OR IGNORE INTO feed_posts (kind,title,caption,keyword,publish_at,status,client_key,created_at,updated_at) VALUES "
       f"({q(kind)},{q(a.title)},{q(caption)},{q(a.keyword.upper() if a.keyword else None)},{q(at.strftime('%Y-%m-%dT%H:%M:%S.000Z'))},'scheduled',{q(a.key)},{q(now)},{q(now)});"]
for i, (s, u) in enumerate(zip(slides, urls), 1):
    sql.append(f"INSERT OR IGNORE INTO feed_items (post_id,position,image_url,width,height,bytes) VALUES ({pid},{i},{q(u)},{s['width']},{s['height']},{s['bytes']});")
open("/tmp/feed_insert.sql", "w").write("\n".join(sql))
r = subprocess.run(["npx", "wrangler", "d1", "execute", "datavidhya-autodm", "--remote", "--file", "/tmp/feed_insert.sql"], cwd=WORKER, capture_output=True, text=True)
if r.returncode: sys.exit("insert failed: " + r.stderr[-500:])
print(json.dumps({"key": a.key, "urls": urls}, indent=1))
