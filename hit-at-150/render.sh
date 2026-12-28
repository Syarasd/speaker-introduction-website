#!/bin/sh
# Renders the finished film: ./render.sh [out.mp4]
# Frames are cached as raw 480x270 RGB in build/ (840 MB), so changing only the sound or the encode is quick:
#   KEEP_FRAMES=1 ./render.sh   reuses the cached picture.
set -e
cd "$(dirname "$0")"; ./build.sh; OUT="${1:-build/hit-at-150.mp4}"
./build/synth build/audio.f32
[ -n "$KEEP_FRAMES" ] && [ -f build/frames.rgb ] || ./build/film raw 0 2160 > build/frames.rgb
ffmpeg -v error -y -f rawvideo -pix_fmt rgb24 -s 480x270 -r 24 -i build/frames.rgb -f f32le -ar 48000 -ac 2 -i build/audio.f32 \
  -vf "scale=1920:1080:flags=neighbor:out_color_matrix=bt709:out_range=tv,format=yuv420p" \
  -c:v libx264 -preset "${PRESET:-medium}" -crf "${CRF:-18}" -g 48 -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv \
  -c:a aac -b:a 256k -map 0:v -map 1:a -movflags +faststart -t 90 "$OUT"
echo "wrote $OUT"
