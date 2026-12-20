#!/usr/bin/env python3
"""Re-splice the recorded voiceover (aligned to the OLD 170 s timeline) onto the v2 timeline.

Each OLD scene window is cut out of the recording and placed at the NEW scene start with the same
offset (shift only, never stretched). Cut points sit in silence: when a scene boundary falls inside
speech (a line starting a little before its scene), the cut moves back to just before that speech.
The S9b window and the S12 window (old S12 clip dropped, line re-recorded) are left empty (new line recorded separately). Verifies every clip's speech ends
inside its new window. Writes out/voice-respliced.wav (48 kHz mono, full film length).

Usage: python3 scripts/splice_voice.py [~/Downloads/Winter Hacks.m4a]
"""
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser("~/Downloads/Winter Hacks.m4a"))
OUT = ROOT / "out/voice-respliced.wav"
FPS = 30
IDS = ["S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8", "S9", "S10", "S11", "S12", "S13"]
DROP = {"S12"}  # re-recorded as a whole new line (placed by final_mix.sh)
OLD = [0, 420, 660, 1020, 1440, 1860, 2280, 2820, 3120, 3600, 3900, 4260, 4800, 5100]


def new_timeline():
    src = (ROOT / "src/timeline.ts").read_text()
    rows = re.findall(r"id: '(\w+)', name: '[^']*', from: (\d+), duration: (\d+)", src)
    return {i: (int(f), int(d)) for i, f, d in rows}


def silences(path):
    err = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(path), "-af", "silencedetect=noise=-38dB:d=0.4", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    st = [float(x) for x in re.findall(r"silence_start: ([\d.]+)", err)]
    en = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", err)]
    return list(zip(st, en + [1e9] * (len(st) - len(en))))


def main():
    new = new_timeline()
    total = max(f + d for f, d in new.values()) / FPS
    sil = silences(SRC)
    # cut points (old seconds) between scenes
    cuts = [0.0]
    for b in OLD[1:-1]:
        t = b / FPS
        inside = [s for s in sil if s[0] + 0.1 <= t <= s[1] - 0.1]
        if inside:
            cuts.append(t)
        else:  # boundary in speech: cut in the silence before it
            prev = max((s for s in sil if s[1] <= t), key=lambda s: s[1])
            cuts.append(round(prev[1] - 0.15, 3))
            print(f"boundary {t:.2f}s is inside speech; cut moved to {cuts[-1]:.2f}s")
    cuts.append(OLD[-1] / FPS)
    parts, ok = [], True
    for i, sid in enumerate(IDS):
        a, b = cuts[i], cuts[i + 1]
        old0 = OLD[i] / FPS
        nf, nd = new[sid]
        place = nf / FPS + (a - old0)
        # last speech end inside [a, b]
        sp_end = max((s[0] for s in sil if a < s[0] < b and s[1] >= b - 0.05), default=b)
        new_end = (nf + nd) / FPS
        spoken_end_new = place + (sp_end - a)
        fits = spoken_end_new <= new_end + 1e-6
        ok &= fits
        print(f"{sid:4s} old {a:7.2f}-{b:7.2f}  -> new {place:7.2f}-{place + b - a:7.2f}  speech ends {spoken_end_new:7.2f} "
              f"(window end {new_end:7.2f}, margin {new_end - spoken_end_new:+.2f}s) {'OK' if fits else 'CUT!'}")
        if sid in DROP:
            print(f"{sid:4s} dropped (window left empty)")
            continue
        parts.append((a, b, place))
    inputs, fl = [], []
    for k, (a, b, place) in enumerate(parts):
        inputs += ["-ss", f"{a:.3f}", "-t", f"{b - a:.3f}", "-i", str(SRC)]
        ms = int(round(place * 1000))
        fl.append(f"[{k}:a]aresample=48000,pan=mono|c0=0.5*c0+0.5*c1,adelay={ms}:all=1[p{k}]" if False else
                  f"[{k}:a]aresample=48000,aformat=channel_layouts=mono,adelay={ms}:all=1[p{k}]")
    fl.append("".join(f"[p{k}]" for k in range(len(parts))) + f"amix=inputs={len(parts)}:normalize=0,apad,atrim=0:{total:.3f}[a]")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *inputs, "-filter_complex", ";".join(fl), "-map", "[a]",
                    "-ar", "48000", "-c:a", "pcm_s16le", str(OUT)], check=True)
    print("wrote", OUT, f"{total:.2f}s", "ALL OK" if ok else "SPEECH CUT, fix timeline")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
