"""Tighten a voiceover: shorten every pause longer than MAX_GAP to KEEP_GAP and
remap cue times (seconds in the original take) onto the tightened audio.

usage: python3 audio_prep.py in.mp3 out.wav cues.json out_cues.json
cues.json: {"name": seconds_in_original, ...}
"""
import json, re, subprocess, sys
import numpy as np

SR = 48000
MAX_GAP, KEEP_GAP, LEAD, TAIL = 0.30, 0.18, 0.04, 0.12


def load(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()


def silences(path):
    err = subprocess.run(["ffmpeg", "-hide_banner", "-i", path, "-af", "silencedetect=n=-40dB:d=0.25", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    s = [float(x) for x in re.findall(r"silence_start: ([0-9.]+)", err)]
    e = [float(x) for x in re.findall(r"silence_end: ([0-9.]+)", err)]
    return list(zip(s, e))


def tighten(path):
    a = load(path)
    dur = len(a) / SR
    cuts = []  # (start, end) ranges to remove, in original seconds
    # leading silence
    nz = np.where(np.abs(a) > 0.01)[0]
    first, last = (nz[0] / SR, nz[-1] / SR) if len(nz) else (0, dur)
    if first > LEAD:
        cuts.append((0.0, first - LEAD))
    for s, e in silences(path):
        if s <= first or e >= last:
            continue
        if e - s > MAX_GAP:
            mid = (s + e) / 2
            cuts.append((mid - (e - s - KEEP_GAP) / 2, mid + (e - s - KEEP_GAP) / 2))
    if dur - last > TAIL:
        cuts.append((last + TAIL, dur))
    keep, prev = [], 0.0
    for s, e in cuts:
        keep.append(a[int(prev * SR):int(s * SR)])
        prev = e
    keep.append(a[int(prev * SR):])
    out = np.concatenate(keep)
    # 8 ms fades at each splice are implicit: splices fall inside silence, so no clicks

    def remap(t):
        removed = 0.0
        for s, e in cuts:
            if t >= e:
                removed += e - s
            elif t > s:
                removed += t - s
        return round(t - removed, 3)

    return out, remap


if __name__ == "__main__":
    src, dst, cues_in, cues_out = sys.argv[1:5]
    audio, remap = tighten(src)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", dst],
                   input=audio.astype(np.float32).tobytes(), check=True)
    cues = json.load(open(cues_in))
    out = {k: remap(v) for k, v in cues.items()}
    out["_duration"] = round(len(audio) / SR, 3)
    json.dump(out, open(cues_out, "w"), indent=1)
    print(dst, out["_duration"], "s")
