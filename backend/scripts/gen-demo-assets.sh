#!/bin/sh
# Gera os arquivos da live de demonstração (versionados em demo-assets/):
# - HLS fMP4: init.mp4 + 30 fragmentos de 1 s, sem B-frames e com GOP de 1 s
#   (cada fragmento é independente e pode ser recarimbado no tempo);
# - marca d'água em PNG, aplicada com overlay (o ffmpeg-static usado na
#   Vercel não tem o filtro drawtext).
# Precisa de um ffmpeg com drawtext (ex.: o do apt).
set -e
cd "$(dirname "$0")/.."
FFMPEG="${FFMPEG:-ffmpeg}"
FONT="${FONT:-/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf}"
OUT=demo-assets/live

rm -rf "$OUT" && mkdir -p "$OUT"
"$FFMPEG" -hide_banner -loglevel error -y \
  -f lavfi -i "testsrc2=size=640x360:rate=30" \
  -f lavfi -i "sine=frequency=330:sample_rate=48000" \
  -t 30 \
  -vf "drawtext=fontfile=$FONT:text='LANCE • AO VIVO (DEMO)':fontcolor=white:fontsize=26:box=1:boxcolor=black@0.55:boxborderw=10:x=20:y=20" \
  -c:v libx264 -preset veryfast -profile:v main -pix_fmt yuv420p -b:v 500k -maxrate 600k -bufsize 600k \
  -g 30 -keyint_min 30 -sc_threshold 0 -bf 0 \
  -c:a aac -b:a 64k -ac 1 \
  -f hls -hls_time 1 -hls_list_size 0 -hls_segment_type fmp4 \
  -hls_fmp4_init_filename init.mp4 -hls_segment_filename "$OUT/seg-%02d.m4s" "$OUT/source.m3u8"

"$FFMPEG" -hide_banner -loglevel error -y \
  -f lavfi -i "color=c=black@0.0:s=300x44,format=rgba" -frames:v 1 \
  -vf "drawbox=x=0:y=0:w=iw:h=ih:color=black@0.45:t=fill,drawtext=fontfile=$FONT:text='LANCE • DEMO':fontcolor=white:fontsize=24:x=(w-tw)/2:y=(h-th)/2" \
  demo-assets/watermark.png

echo "ok: $(ls "$OUT"/seg-*.m4s | wc -l) fragmentos"
