"""Build every hook variant of a reel.

python3 build.py <reel_dir>
reel_dir has: scene.html, cfg_body.json, cfg_hook_<X>.json, vo/body.wav, vo/hook_<X>.wav, events.json
events.json: {"body": [[t, kind], ...], "hook": [["hit"|seconds, kind], ...]}  (hook times may name a hook cue)
Output: out/<slug>_hook-<X>.mp4 (1080x1920, 30 fps, H.264 + AAC)
"""
import glob, json, os, subprocess, sys
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
import sfx

FPS, SR = 30, 48000
ENGINE = os.path.dirname(os.path.abspath(__file__))


def wav(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()


def frames(sec):
    return round(sec * FPS) / FPS


def render(cfg, out, dur):
    if os.path.exists(out) and os.environ.get("REUSE"):
        return
    subprocess.run(["python3", f"{ENGINE}/render.py", "video", "scene.html", cfg, out, str(dur), str(FPS)], check=True)


def main(d):
    os.chdir(d)
    slug = os.path.basename(os.path.abspath(d))
    os.makedirs("out", exist_ok=True); os.makedirs("tmp", exist_ok=True)
    ev = json.load(open("events.json"))
    body_cfg = json.load(open("cfg_body.json"))
    bd = frames(body_cfg["cues"]["_duration"] + 0.9)
    render("cfg_body.json", "tmp/body.mp4", bd)
    body_vo = wav("vo/body.wav")
    for cfgp in sorted(glob.glob("cfg_hook_*.json")):
        x = cfgp[len("cfg_hook_"):-5]
        hc = json.load(open(cfgp))["hook"]["cues"]
        hd = frames(hc["_duration"] + 0.12)
        render(cfgp, f"tmp/hook_{x}.mp4", hd)
        # video: hook + body
        open("tmp/list.txt", "w").write(f"file 'hook_{x}.mp4'\nfile 'body.mp4'\n")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", "tmp/list.txt", "-c", "copy", f"tmp/v_{x}.mp4"], check=True)
        # audio: VO + sfx bed
        total = hd + bd
        vo = np.zeros(int(total * SR) + SR, dtype=np.float32)
        h = wav(f"vo/hook_{x}.wav"); vo[:len(h)] += h
        o = int(hd * SR); vo[o:o + len(body_vo)] += body_vo
        events = [((hc[t] if isinstance(t, str) else t), k) for t, k in ev["hook"]]
        events += [(hd + (body_cfg["cues"][t] if isinstance(t, str) else t), k) for t, k in ev["body"]]
        fx = sfx.render(len(vo) / SR, events)
        mix = vo * 1.0 + fx  # fx already at sfx.GAIN
        mix = mix[: int(total * SR)]
        mix /= max(1.0, np.abs(mix).max() / 0.95)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", f"tmp/a_{x}.wav"],
                       input=mix.astype(np.float32).tobytes(), check=True)
        # Master with earshot's real-sound master.py: -14 LUFS, true-peak limiter, gate +-0.5 LU and <= -1.5 dBTP
        subprocess.run(["python3", "-I", f"{ENGINE}/master.py", f"tmp/a_{x}.wav", f"tmp/m_{x}.wav", "--fade", "0.25", "--ceiling", "0.6",
                        "--json", f"tmp/master_{x}.json"], check=True, capture_output=True)
        out = f"out/{slug}_hook-{x}.mp4"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", f"tmp/v_{x}.mp4", "-i", f"tmp/m_{x}.wav", "-map", "0:v", "-map", "1:a",
                        "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-shortest", "-movflags", "+faststart", out], check=True)
        print("built", out, round(total, 2), "s")


def main_variants(d):
    """Voice test: variants.json = [{"id": "V1", "vo_dir": "vo", "hook": "A", "label": "Darshil"}, ...].
    Each vo_dir has its own body/hook audio + cues (pacing differs per voice), so the body is rendered once per vo_dir."""
    os.chdir(d)
    slug = os.path.basename(os.path.abspath(d))
    os.makedirs("out", exist_ok=True); os.makedirs("tmp", exist_ok=True)
    ev = json.load(open("events.json"))
    variants = json.load(open("variants.json"))
    bodies = {}
    for v in variants:
        vd, x = v["vo_dir"], v["hook"]
        bcues = json.load(open(f"{vd}/body.cues.json"))
        if vd not in bodies:
            cfgp = f"tmp/cfg_body_{vd}.json"
            json.dump({"mode": "body", "cues": bcues}, open(cfgp, "w"))
            bd = frames(bcues["_duration"] + 0.9)
            render(cfgp, f"tmp/body_{vd}.mp4", bd)
            bodies[vd] = (bd, wav(f"{vd}/body.wav"))
        bd, body_vo = bodies[vd]
        hook_html = json.load(open(f"cfg_hook_{x}.json"))["hook"]["html"]
        hc = json.load(open(f"{vd}/hook_{x}.cues.json"))
        cfgp = f"tmp/cfg_hook_{v['id']}.json"
        json.dump({"mode": "hook", "cues": bcues, "hook": {"html": hook_html, "cues": hc}}, open(cfgp, "w"))
        hd = frames(hc["_duration"] + 0.12)
        render(cfgp, f"tmp/hook_{v['id']}.mp4", hd)
        open("tmp/list.txt", "w").write(f"file 'hook_{v['id']}.mp4'\nfile 'body_{vd}.mp4'\n")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", "tmp/list.txt", "-c", "copy", f"tmp/v_{v['id']}.mp4"], check=True)
        total = hd + bd
        vo = np.zeros(int(total * SR) + SR, dtype=np.float32)
        h = wav(f"{vd}/hook_{x}.wav"); vo[:len(h)] += h
        o = int(hd * SR); vo[o:o + len(body_vo)] += body_vo
        events = [((hc[t] if isinstance(t, str) else t), k) for t, k in ev["hook"]]
        events += [(hd + (bcues[t] if isinstance(t, str) else t), k) for t, k in ev["body"]]
        mix = (vo + sfx.render(len(vo) / SR, events))[: int(total * SR)]
        mix /= max(1.0, np.abs(mix).max() / 0.95)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", f"tmp/a_{v['id']}.wav"],
                       input=mix.astype(np.float32).tobytes(), check=True)
        subprocess.run(["python3", "-I", f"{ENGINE}/master.py", f"tmp/a_{v['id']}.wav", f"tmp/m_{v['id']}.wav", "--fade", "0.25", "--ceiling", "0.6",
                        "--json", f"tmp/master_{v['id']}.json"], check=True, capture_output=True)
        out = f"out/{slug}_{v['id']}.mp4"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", f"tmp/v_{v['id']}.mp4", "-i", f"tmp/m_{v['id']}.wav", "-map", "0:v", "-map", "1:a",
                        "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-shortest", "-movflags", "+faststart", out], check=True)
        print("built", out, v.get("label", ""), round(total, 2), "s")


if __name__ == "__main__":
    d = sys.argv[1]
    (main_variants if os.path.exists(os.path.join(d, "variants.json")) else main)(d)
