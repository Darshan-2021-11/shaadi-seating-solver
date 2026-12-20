set -e
cd /home/darshan/winter_hacks/video/capture
node reseed.mjs; node flows2.mjs s5; node flows2.mjs s6; node pin.mjs pin; node flows2.mjs s7; node pin.mjs unpin
