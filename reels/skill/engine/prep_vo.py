"""Tighten a single-take voiceover and its hook takes, and get word timings with faster-whisper.
usage: python3 prep_vo.py <reel_dir> "<initial prompt with key terms>"
reads vo/full.mp3 (+ vo/hook_*.mp3) → vo/body.wav, vo/words.json, vo/hook_*.wav"""
import glob, json, os, subprocess, sys
import numpy as np
E = os.path.dirname(os.path.abspath(__file__))
d, prompt = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else "")
os.chdir(d)
def prep(src, dst):
    json.dump({"end": 999}, open("/tmp/_c.json", "w"))
    subprocess.run(["python3", f"{E}/audio_prep.py", src, dst, "/tmp/_c.json", "/tmp/_c.out.json"], check=True, capture_output=True)
prep("vo/full.mp3", "vo/body.wav")
for h in sorted(glob.glob("vo/hook_*.mp3")):
    prep(h, h[:-4] + ".wav")
from faster_whisper import WhisperModel
raw = subprocess.run(["ffmpeg", "-v", "error", "-i", "vo/body.wav", "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], capture_output=True, check=True).stdout
m = WhisperModel("small.en", device="cpu", compute_type="int8")
segs, _ = m.transcribe(np.frombuffer(raw, dtype=np.float32), word_timestamps=True, beam_size=5, initial_prompt=prompt)
W = [[w.word.strip(), round(w.start, 3), round(w.end, 3)] for s in segs for w in s.words]
json.dump(W, open("vo/words.json", "w"))
print(" ".join(f"{w[0]}@{w[1]}" for w in W))
