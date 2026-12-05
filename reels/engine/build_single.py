"""Single-version build: one voice track for the whole reel (hook included), captions from word timings.

reel_dir has: scene.html, vo/body.wav (tightened), vo/words.json [[word, start, end], ...] on the tightened audio,
cues.json {name: seconds} on the tightened audio, events.json {"body": [[cue|seconds, kind], ...]}.
Optional captions.json: {"from": cue, "to": cue, "highlight": [words], "max_words": 3}
usage: python3 build_single.py <reel_dir>
"""
import json, os, re, subprocess, sys
import numpy as np

ENGINE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ENGINE)
import sfx  # noqa: E402

SR, FPS = 48000, 30


def wav(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()


def chunks(words, cues, opt):
    a, b = cues[opt.get("from")] if opt.get("from") else 0, cues[opt.get("to")] if opt.get("to") else 1e9
    hl = {h.lower() for h in opt.get("highlight", [])}
    mx = opt.get("max_words", 3)
    out, cur = [], []
    for w, s, e in words:
        if s < a - 0.05 or s >= b:
            continue
        key = re.sub(r"[^\w'-]", "", w).lower()
        cur.append([w, s, key in hl])
        if len(cur) >= mx or re.search(r"[.,:?!]$", w):
            out.append(cur); cur = []
    if cur:
        out.append(cur)
    caps = []
    for i, c in enumerate(out):
        start = c[0][1]
        nxt = out[i + 1][0][1] if i + 1 < len(out) else b
        caps.append([start, min(nxt, start + 3.0), [[w[0], w[1], w[2]] for w in c]])
    return caps


def main(d):
    os.chdir(d)
    slug = os.path.basename(os.path.dirname(os.path.abspath(d))) if os.path.basename(os.path.abspath(d)).startswith("v") else os.path.basename(os.path.abspath(d))
    os.makedirs("out", exist_ok=True); os.makedirs("tmp", exist_ok=True)
    cues = json.load(open("cues.json"))
    words = json.load(open("vo/words.json"))
    opt = json.load(open("captions.json")) if os.path.exists("captions.json") else {}
    vo = wav("vo/body.wav")
    dur = len(vo) / SR + 0.8
    cfg = {"cues": cues, "caps": chunks(words, cues, opt)}
    json.dump(cfg, open("tmp/cfg.json", "w"))
    if not (os.path.exists("tmp/video.mp4") and os.environ.get("REUSE")):
        subprocess.run(["python3", f"{ENGINE}/render.py", "video", "scene.html", "tmp/cfg.json", "tmp/video.mp4", str(dur), str(FPS)], check=True)
    ev = json.load(open("events.json"))
    events = [((cues[t] if isinstance(t, str) else t), k) for t, k in ev["body"]]
    a = np.zeros(int(dur * SR), dtype=np.float32)
    a[:len(vo)] += vo
    fx = sfx.render(dur, events)
    mix = a + fx[:len(a)]
    mix /= max(1.0, np.abs(mix).max() / 0.95)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "tmp/a.wav"],
                   input=mix.astype(np.float32).tobytes(), check=True)
    subprocess.run(["python3", "-I", f"{ENGINE}/master.py", "tmp/a.wav", "tmp/m.wav", "--fade", "0.25", "--ceiling", "0.6",
                    "--json", "tmp/master.json"], check=True, capture_output=True)
    out = f"out/{slug}.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", "tmp/video.mp4", "-i", "tmp/m.wav", "-map", "0:v", "-map", "1:a",
                    "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-shortest", "-movflags", "+faststart", out], check=True)
    print("built", out, round(dur, 2), "s", json.load(open("tmp/master.json")))


def main_variants(d):
    """3 hook versions from one voice take. hooks.json:
    {"cut": "<cue where the body starts>", "variants": [
       {"id": "A", "hook": "orig", "tag": "...", "html": "...", "hook_cues": {...}},
       {"id": "B", "hook": "vo/hook_B.wav", "tag": "...", "html": "...", "hook_cues": {"hhit": 3.1}}]}
    "orig" keeps the take's own opening; any other hook wav (already tightened) replaces audio [0, cut).
    Cues/words/events at or after the cut shift by the hook length difference; cues before it come from hook_cues
    (missing ones move to the body start)."""
    os.chdir(d)
    slug = os.path.basename(os.path.dirname(os.path.abspath("."))) if os.path.basename(os.path.abspath(".")).startswith("v") else os.path.basename(os.path.abspath("."))
    os.makedirs("out", exist_ok=True)
    spec = json.load(open("hooks.json"))
    cues0 = json.load(open("cues.json"))
    words0 = json.load(open("vo/words.json"))
    opt = json.load(open("captions.json")) if os.path.exists("captions.json") else {}
    ev = json.load(open("events.json"))["body"]
    body = wav("vo/body.wav")
    T = max(0.0, cues0[spec["cut"]] - 0.06)
    iT = int(T * SR)
    for v in spec["variants"]:
        vid = v["id"]
        tmp = f"tmp_{vid}"; os.makedirs(tmp, exist_ok=True)
        if v["hook"] == "orig":
            hook = body[:iT]
        else:
            hook = np.concatenate([wav(v["hook"]), np.zeros(int(0.22 * SR), dtype=np.float32)])
        delta = len(hook) / SR - T
        vo = np.concatenate([hook, body[iT:]])
        cues = {}
        for k, x in cues0.items():
            if x >= T:
                cues[k] = x + delta
            elif v["hook"] == "orig":
                cues[k] = x
            else:
                cues[k] = len(hook) / SR
        cues.update(v.get("hook_cues", {}))
        words = [[w, s + delta, e + delta] for w, s, e in words0 if s >= T] if v["hook"] != "orig" else words0
        dur = len(vo) / SR + 0.8
        cfg = {"cues": cues, "caps": chunks(words, cues, opt), "hook": {"tag": v.get("tag"), "html": v.get("html")}}
        json.dump(cfg, open(f"{tmp}/cfg.json", "w"))
        if not (os.path.exists(f"{tmp}/video.mp4") and os.environ.get("REUSE")):
            subprocess.run(["python3", f"{ENGINE}/render.py", "video", "scene.html", f"{tmp}/cfg.json", f"{tmp}/video.mp4", str(dur), str(FPS)], check=True)
        events = []
        for t, k in ev:
            if isinstance(t, str):
                events.append((cues[t], k))
            else:
                events.append((t + delta if t >= T else t, k))
        a = np.zeros(int(dur * SR), dtype=np.float32); a[:len(vo)] += vo
        mix = a + sfx.render(dur, events)[:len(a)]
        mix /= max(1.0, np.abs(mix).max() / 0.95)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", f"{tmp}/a.wav"],
                       input=mix.astype(np.float32).tobytes(), check=True)
        subprocess.run(["python3", "-I", f"{ENGINE}/master.py", f"{tmp}/a.wav", f"{tmp}/m.wav", "--fade", "0.25", "--ceiling", "0.6",
                        "--json", f"{tmp}/master.json"], check=True, capture_output=True)
        out = f"out/{slug}_{vid}.mp4"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", f"{tmp}/video.mp4", "-i", f"{tmp}/m.wav", "-map", "0:v", "-map", "1:a",
                        "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-shortest", "-movflags", "+faststart", out], check=True)
        m = json.load(open(f"{tmp}/master.json"))
        print("built", out, round(dur, 2), "s", m["lufs"], m["true_peak_db"], m["pass"])


if __name__ == "__main__":
    if os.path.exists(os.path.join(sys.argv[1], "hooks.json")):
        main_variants(sys.argv[1])
    else:
        main(sys.argv[1])
