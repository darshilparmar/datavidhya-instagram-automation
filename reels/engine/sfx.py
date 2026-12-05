"""Quiet sound design for animated reels (numpy only).
Style: dark ambient drone bed + soft mechanical event sounds. No music, no arcade boops.

events: list of (time_seconds, kind). kinds: thud, ping, tick, ticks:<n>:<span>, whoosh, pop, chime, click
"""
import os, subprocess
import numpy as np

SR = 48000
LIB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sfx_lib")
GAIN = 0.3   # real SFX sit at 0.3 under the voice (Darshil, 4 Dec 2026)
_cache = {}
# per-sound trims found by earshot timeline: sharp transients overshoot after AAC, the tick run read as music
TRIM = {"click": 0.6, "tick": 0.5}


def sample(kind):
    """Real CC0 sound from sfx_lib/<kind>.mp3 (Openverse/Freesound), leading silence trimmed, peak-normalised."""
    if kind in _cache:
        return _cache[kind]
    path = next((os.path.join(LIB, kind + e) for e in (".wav", ".mp3") if os.path.exists(os.path.join(LIB, kind + e))), None)
    if path is None:
        return None
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    x = np.frombuffer(raw, dtype=np.float32).astype(np.float64)
    nz = np.where(np.abs(x) > 0.02 * np.abs(x).max())[0]
    x = x[max(0, nz[0] - int(.003 * SR)):] if len(nz) else x
    fade = min(len(x), int(.03 * SR))
    x[-fade:] *= np.linspace(1, 0, fade)
    x = x / (np.abs(x).max() + 1e-9)
    _cache[kind] = x
    return x


def _env(n, a=0.004, d=0.12):
    t = np.arange(n) / SR
    return np.minimum(1, t / a) * np.exp(-t / d)


def _lp(x, k=8):
    # cheap one-pole lowpass applied k times
    y = x.copy()
    for _ in range(k):
        y[1:] = y[1:] * 0.18 + y[:-1] * 0.82
    return y


def sound(kind):
    real = sample(kind)
    if real is not None:
        return real * GAIN * TRIM.get(kind, 1.0)
    return synth(kind) * GAIN / 0.5


def synth(kind):
    if kind == "thud":
        n = int(.35 * SR); t = np.arange(n) / SR
        f = 70 * np.exp(-t * 6) + 45
        return 0.55 * np.sin(2 * np.pi * np.cumsum(f) / SR) * _env(n, .003, .09)
    if kind == "ping":
        n = int(.6 * SR); t = np.arange(n) / SR
        return 0.22 * (np.sin(2 * np.pi * 1320 * t) + .4 * np.sin(2 * np.pi * 1980 * t)) * _env(n, .002, .16)
    if kind == "tick":
        n = int(.05 * SR)
        return 0.25 * _lp(np.random.default_rng(1).standard_normal(n), 3) * _env(n, .0005, .008)
    if kind == "click":
        n = int(.08 * SR); t = np.arange(n) / SR
        return 0.18 * np.sin(2 * np.pi * 900 * t) * _env(n, .001, .015)
    if kind == "whoosh":
        n = int(.7 * SR); t = np.arange(n) / SR
        w = _lp(np.random.default_rng(2).standard_normal(n), 6)
        return 0.07 * _lp(w, 6) * np.sin(np.pi * t / t[-1]) ** 2
    if kind == "pop":
        n = int(.9 * SR); t = np.arange(n) / SR
        f = 110 * np.exp(-t * 4) + 40
        return 0.7 * np.sin(2 * np.pi * np.cumsum(f) / SR) * _env(n, .004, .25)
    if kind == "chime":
        n = int(1.4 * SR); t = np.arange(n) / SR
        a = np.sin(2 * np.pi * 392 * t) * _env(n, .004, .5)
        b = np.zeros(n); off = int(.14 * SR)
        b[off:] = np.sin(2 * np.pi * 523.25 * t[:n - off]) * _env(n - off, .004, .6)
        return 0.16 * _lp(a + b, 2)
    raise ValueError(kind)


def bed(dur):
    n = int(dur * SR); t = np.arange(n) / SR
    x = sum(np.sin(2 * np.pi * f * t + i) * g for i, (f, g) in enumerate([(55, 1), (55.4, .7), (110, .5), (165.2, .25), (220, .15)]))
    air = _lp(np.random.default_rng(3).standard_normal(n), 10) * 3
    lfo = 0.75 + 0.25 * np.sin(2 * np.pi * t / 9)
    y = (x / 2.6 + air * .3) * lfo * 0.05
    fade = np.minimum(1, np.minimum(t / 1.0, (dur - t) / 1.2))
    return y * np.clip(fade, 0, 1)


def render(dur, events, with_bed=False):
    # No bed by default: Darshil heard it as background noise (4 Dec 2026). Voice + soft event sounds only.
    out = bed(dur) if with_bed else np.zeros(int(dur * SR), dtype=np.float64)
    for t0, kind in events:
        if kind.startswith("ticks:"):
            _, cnt, span = kind.split(":")
            cnt, span = int(cnt), float(span)
            for i in range(cnt):
                _place(out, t0 + i * span / cnt, sound("tick") * (0.55 + 0.45 * i / cnt))
        else:
            _place(out, t0, sound(kind))
    return out


def _place(buf, t0, s):
    i = int(t0 * SR)
    if i >= len(buf) or i < 0:
        return
    j = min(len(buf), i + len(s))
    buf[i:j] += s[: j - i]
