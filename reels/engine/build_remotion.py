"""Build a reel whose visuals are a Remotion composition (looks L13–L16), audio from our engine.

reel_dir has: vo/body.wav (tightened), vo/words.json, cues.json (must include "end"), events.json, optional captions.json,
and remotion.json {"composition": "<Id>"}.
usage: python3 build_remotion.py <reel_dir> [stills: comma-separated seconds]
"""
import json, os, subprocess, sys
import numpy as np
ENGINE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ENGINE)
import sfx  # noqa: E402
from build_single import wav, chunks, SR  # noqa: E402

REMOTION = os.path.join(os.path.dirname(ENGINE), "remotion")


def main(d, stills=None):
    d = os.path.abspath(d); os.chdir(d)
    slug = os.path.basename(d)
    os.makedirs("out", exist_ok=True); os.makedirs("tmp", exist_ok=True)
    cues = json.load(open("cues.json")); words = json.load(open("vo/words.json"))
    opt = json.load(open("captions.json")) if os.path.exists("captions.json") else {}
    comp = json.load(open("remotion.json"))["composition"]
    vo = wav("vo/body.wav")
    dur = max(len(vo) / SR + 0.8, cues.get("end", 0))
    cues["end"] = dur
    json.dump({"cues": cues, "caps": chunks(words, cues, opt)}, open("tmp/props.json", "w"))
    if stills:
        os.makedirs("stills", exist_ok=True)
        subprocess.run(["node", f"{REMOTION}/render_reel.mjs", comp, "tmp/props.json", "stills/s", stills], check=True, cwd=d)
        return
    subprocess.run(["node", f"{REMOTION}/render_reel.mjs", comp, "tmp/props.json", "tmp/video.mp4"], check=True, cwd=d)
    ev = json.load(open("events.json"))
    events = [((cues[t] if isinstance(t, str) else t), k) for t, k in ev["body"]]
    a = np.zeros(int(dur * SR), dtype=np.float32); a[:len(vo)] += vo
    mix = a + sfx.render(dur, events)[:len(a)]
    mix /= max(1.0, np.abs(mix).max() / 0.95)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "tmp/a.wav"], input=mix.astype(np.float32).tobytes(), check=True)
    subprocess.run(["python3", "-I", f"{ENGINE}/master.py", "tmp/a.wav", "tmp/m.wav", "--fade", "0.25", "--ceiling", "0.6", "--json", "tmp/master.json"], check=True, capture_output=True)
    out = f"out/{slug}.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", "tmp/video.mp4", "-i", "tmp/m.wav", "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
                    "-ar", "48000", "-shortest", "-movflags", "+faststart", out], check=True)
    print("built", out, round(dur, 2), "s", json.load(open("tmp/master.json")))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
