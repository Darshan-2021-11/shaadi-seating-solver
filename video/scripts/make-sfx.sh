#!/usr/bin/env bash
# Synthesises every SFX used by src/audio/cues.ts with ffmpeg only (no samples, no downloads),
# so the sounds are our own work and carry no third-party licence. 48 kHz mono 24-bit WAV,
# each normalised to -1 dBFS sample peak; loudness in the film comes from the cue volumes.
# Run from video/:  bash scripts/make-sfx.sh
set -euo pipefail
OUT=public/audio/sfx
mkdir -p "$OUT"
SR=48000
gen() { # name duration expr [extra filters]
  local name=$1 dur=$2 expr=$3 post=${4:-anull}
  ffmpeg -v error -y -f lavfi -i "aevalsrc='$expr':s=$SR:d=$dur" -af "$post" -c:a pcm_s24le "$OUT/.$name.wav"
  local peak
  peak=$(ffmpeg -hide_banner -i "$OUT/.$name.wav" -af volumedetect -f null - 2>&1 | sed -n 's/.*max_volume: \(-\?[0-9.]*\) dB/\1/p')
  ffmpeg -v error -y -i "$OUT/.$name.wav" -af "volume=$(awk -v p="$peak" "BEGIN{print -1-p}")dB" -c:a pcm_s24le "$OUT/$name.wav"
  rm "$OUT/.$name.wav"
}
# tick: soft UI click on each cursor press ring (glassy 2.2 kHz ping, 3 ms noise transient)
gen tick 0.09 '0.55*sin(2*PI*2200*t)*exp(-t/0.010)+0.45*(random(0)*2-1)*exp(-t/0.0025)' 'highpass=f=500,lowpass=f=9000'
# tick-b: second tick, lower and darker, alternated so runs of clicks don't machine-gun
gen tick-b 0.09 '0.55*sin(2*PI*1750*t)*exp(-t/0.011)+0.45*(random(0)*2-1)*exp(-t/0.0025)' 'highpass=f=450,lowpass=f=7000'
# pop: small falling blip for dots / pills / tile pops (900 -> 480 Hz)
gen pop 0.16 'sin(2*PI*(480*t+420*0.025*(1-exp(-t/0.025))))*exp(-t/0.035)*(1-exp(-t/0.0015))' 'lowpass=f=6000'
# thunk: caption slab / tile landing. Low body (150 -> 55 Hz) + soft felt transient
gen thunk 0.4 '0.85*sin(2*PI*(55*t+95*0.03*(1-exp(-t/0.03))))*exp(-t/0.09)*(1-exp(-t/0.002))+0.25*(random(0)*2-1)*exp(-t/0.005)' 'lowpass=f=2500,highpass=f=35'
# hit: bigger thunk for the cold open / title / camera punch / big slams (adds a sub tail)
gen hit 0.7 '0.8*sin(2*PI*(42*t+120*0.04*(1-exp(-t/0.04))))*exp(-t/0.18)*(1-exp(-t/0.002))+0.3*(random(0)*2-1)*exp(-t/0.008)' 'lowpass=f=3000,highpass=f=28'
# whoosh: band-limited noise, 0.5 s, swells to its peak at 0.30 s then falls off (seam wipes)
gen whoosh 0.5 '(random(0)*2-1)*pow(sin(PI*min(t/0.30,1)/2),3)*if(lt(t,0.30),1,exp(-(t-0.30)/0.06))' 'highpass=f=350,lowpass=f=2600,bandpass=f=1100:width_type=o:w=2.2'
# riser: 1.6 s noise + rising tone (180 -> 900 Hz) that ends on its peak at 1.60 s (S7 winner)
gen riser 1.62 '(0.55*(random(0)*2-1)+0.45*sin(2*PI*(180*1.6/log(5))*(pow(5,t/1.6)-1)))*pow(min(t/1.6,1),2.4)*if(lt(t,1.6),1,exp(-(t-1.6)/0.006))' 'highpass=f=150,lowpass=f=6000'
# chime: soft two-note bell (E6 then B6, 70 ms apart), long gentle decay (S9 result, S13 CTA)
gen chime 1.8 '(1-exp(-t/0.003))*(0.5*sin(2*PI*1318.5*t)*exp(-t/0.55)+0.18*sin(2*PI*2637*t)*exp(-t/0.25))+if(gt(t,0.07),(1-exp(-(t-0.07)/0.003))*(0.42*sin(2*PI*1975.5*(t-0.07))*exp(-(t-0.07)/0.6)+0.12*sin(2*PI*3951*(t-0.07))*exp(-(t-0.07)/0.22)),0)' 'lowpass=f=9000'
ls -l "$OUT"
