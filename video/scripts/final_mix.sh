#!/usr/bin/env bash
# Final v2 mix: picture (out/explainer-v2.mp4) + SFX only (out/sfx-only-v2.wav) + the re-spliced
# recorded voice (out/voice-respliced.wav, S9b and S12 windows empty) + the two new takes.
#   scripts/final_mix.sh <s9b_line_audio> <s12_line_audio> [output]   (default out/explainer-v2-final.mp4)
#   scripts/final_mix.sh --guide [output]    (Kokoro guides out/s9b-guide.mp3 + out/s12-guide.mp3)
# Each take has its leading silence trimmed to the first word, then starts at its scene start + 0.2 s.
# Warns if a take is longer than its window minus 0.3 s. Voices are summed and loudness-normalised
# to -16 LUFS (TP -1.5); SFX mixed at file level.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ "${1:-}" = "--guide" ]; then A=out/s9b-guide.mp3; B=out/s12-guide.mp3; OUT="${2:-out/explainer-v2-preview.mp4}"
else A="${1:?usage: final_mix.sh <s9b_line> <s12_line> [output] | --guide [output]}"; B="${2:?missing s12 line}"; OUT="${3:-out/explainer-v2-final.mp4}"; fi
for f in out/explainer-v2.mp4 out/sfx-only-v2.wav out/voice-respliced.wav "$A" "$B"; do [ -f "$f" ] || { echo "missing $f"; exit 1; }; done
scene() { grep -oP "id: '$1', name: '[^']*', from: \K\d+, duration: \d+" src/timeline.ts | tr -d ' ' | tr ',' ' ' | sed 's/duration://'; }
read F9 D9 <<<"$(scene S9b)"; read F12 D12 <<<"$(scene S12)"
TRIM="aresample=48000,aformat=channel_layouts=mono,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.02,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05,areverse"
check() { # file window_frames name
  local tmp d; tmp=$(mktemp --suffix=.wav); ffmpeg -y -loglevel error -i "$1" -af "$TRIM" "$tmp"
  d=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$tmp"); rm -f "$tmp"
  local max; max=$(awk "BEGIN{print $2/30 - 0.2 - 0.3}")
  echo "$3 take: ${d}s (fits up to ${max}s)"
  if awk "BEGIN{exit !($d > $max)}"; then echo "WARNING: $3 take is longer than its window minus 0.3 s"; fi
}
check "$A" "$D9" S9b; check "$B" "$D12" S12
MS9=$(( F9 * 1000 / 30 + 200 )); MS12=$(( F12 * 1000 / 30 + 200 ))
DUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 out/explainer-v2.mp4)
ffmpeg -y -loglevel error -i out/explainer-v2.mp4 -i out/sfx-only-v2.wav -i out/voice-respliced.wav -i "$A" -i "$B" -filter_complex \
  "[3:a]${TRIM},adelay=${MS9}:all=1[l9];[4:a]${TRIM},adelay=${MS12}:all=1[l12];[2:a]aresample=48000,aformat=channel_layouts=mono[v];[v][l9][l12]amix=inputs=3:normalize=0:duration=first,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,aformat=channel_layouts=stereo[vo];[1:a]aresample=48000,aformat=channel_layouts=stereo[fx];[vo][fx]amix=inputs=2:normalize=0:duration=longest,atrim=0:${DUR}[a]" \
  -map 0:v -map "[a]" -c:v copy -c:a aac -b:a 192k -movflags +faststart "$OUT"
echo "wrote $OUT (S9b take at $(awk "BEGIN{print $MS9/1000}") s, S12 take at $(awk "BEGIN{print $MS12/1000}") s)"
ffprobe -v error -show_entries format=duration -of csv=p=0 "$OUT"
