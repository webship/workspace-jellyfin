#!/bin/sh
# The project's media, made by the media server image's own ffmpeg from its built-in generators (no file is downloaded and
# none is shipped): two 10 s test-pattern movies with a tone, and an album of three 8 s tagged tones, 1.3 MB in all.
#   sh jellyfin-make-media.sh <folder> [<ffmpeg>]      (in the image: /usr/lib/jellyfin-ffmpeg/ffmpeg)
set -eu
OUT="$1" ; FF="${2:-/usr/lib/jellyfin-ffmpeg/ffmpeg}"
mkdir -p "$OUT/Movies/Webship Colour Bars (2026)" "$OUT/Movies/Webship Test Circles (2026)" "$OUT/Music/Webship Tones"
movie() { # <title> <pattern> <tone>
  "$FF" -loglevel error -y -f lavfi -i "$2=size=640x360:rate=25:duration=10" -f lavfi -i "sine=frequency=$3:duration=10" \
    -c:v libx264 -preset veryfast -pix_fmt yuv420p -c:a aac -shortest -movflags +faststart "$OUT/Movies/$1/$1.mp4"
}
movie 'Webship Colour Bars (2026)' smptebars 440
movie 'Webship Test Circles (2026)' testsrc2 660
for f in 220 330 440 ; do
  "$FF" -loglevel error -y -f lavfi -i "sine=frequency=$f:duration=8" -metadata title="Tone $f Hz" -metadata artist=Webship \
    -metadata album_artist=Webship -metadata album="Webship Tones" -metadata track="$(( f / 110 - 1 ))" "$OUT/Music/Webship Tones/Tone $f Hz.mp3"
done
