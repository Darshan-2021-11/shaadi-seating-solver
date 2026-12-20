"""Kokoro guide takes of the new lines (S9b, S12): out/<id>-guide.mp3 (line only) and out/vo-<id>-guide.wav
(full film length, line at scene start + 0.2 s). Usage: ~/tts/.venv/bin/python scripts/make_s9b_guide.py [S9b|S12]"""
import re, subprocess
from pathlib import Path
import numpy as np, soundfile as sf
from kokoro_onnx import Kokoro
ROOT = Path(__file__).resolve().parent.parent
TTS = Path.home() / "tts"
import sys
LINES = {
 "S9b": "And when the hall is tight, set a Chaos Cap: how many people may move. If it can't be done, it tells you. Otherwise, preview it, and accept.",
 "S12": "Under the hood, it's fully serverless in Mumbai, in one SAM template. The fast solver runs first, about two cents per thousand solves. The exact solver steps in only when it's needed, so we pay for proofs only when they matter.",
}
SID = sys.argv[1] if len(sys.argv) > 1 else "S9b"
LINE = LINES[SID]
NAME = SID.lower()
src = (ROOT / "src/timeline.ts").read_text()
m = re.search(r"id: '%s', name: '[^']*', from: (\d+), duration: (\d+)" % SID, src)
f0, dur = int(m.group(1)), int(m.group(2))
total = int(re.search(r"expected (\d+)`", src).group(1))
k = Kokoro(str(TTS / "kokoro-v1.0.onnx"), str(TTS / "voices-v1.0.bin"))
speed = 0.92
while True:  # speed up slightly only if the line would overrun its window (0.3 s margin)
    a, sr = k.create(LINE, voice="am_michael", speed=speed, lang="en-us")
    nz = np.nonzero(np.abs(a) > 0.01)[0]; a = a[nz[0]:nz[-1] + 1]
    if 0.2 + len(a) / sr <= dur / 30 - 0.3 or speed > 1.3: break
    speed = round(speed * 1.04, 3)
sf.write(str(ROOT / f"out/_{NAME}.wav"), a, sr)
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(ROOT / f"out/_{NAME}.wav"), "-ar", "48000", "-b:a", "192k", str(ROOT / f"out/{NAME}-guide.mp3")], check=True)
start = f0 / 30 + 0.2
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(ROOT / f"out/_{NAME}.wav"), "-af",
                f"aresample=48000,adelay={int(start*1000)}:all=1,apad,atrim=0:{total/30:.3f}", "-ac", "1", "-c:a", "pcm_s16le", str(ROOT / f"out/vo-{NAME}-guide.wav")], check=True)
print(f"{SID} speed {speed}; start {f0/30:.3f}s; line at {start:.3f}s, duration {len(a)/sr:.2f}s, ends {start+len(a)/sr:.2f}s ({SID} ends {(f0+dur)/30:.2f}s)")
