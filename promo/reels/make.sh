#!/bin/sh
# promo/reels/make.sh <reel> [workers, 0 = the frames that are there]: the sound, every frame, and the finished video in promo/out/reels. Needs the vite server and the stems.
set -e
cd "$(dirname "$0")/../.."
r=$1; n=${2:-3}; f=promo/out/frames/$r; o=promo/out/reels
mkdir -p "$f" "$o"; [ "$n" = 0 ] || rm -f "$f"/[0-9]*.jpg
node promo/reels/rec.cjs "$r" audio > "$f/score.json"
python3 promo/reels/mix.py "$f/score.json" "$f/sound.wav"
pids=''
for k in $(seq 0 $((n - 1))); do node promo/reels/rec.cjs "$r" video "$k" "$n" & pids="$pids $!"; done
for p in $pids; do wait "$p"; done
ffmpeg -v error -y -framerate 30 -i "$f/%05d.jpg" -i "$f/sound.wav" -vf "scale=in_color_matrix=bt601:in_range=pc:out_color_matrix=bt709:out_range=tv:flags=lanczos+accurate_rnd+full_chroma_int+full_chroma_inp,format=yuv420p" -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:v libx264 -preset medium -crf 17 -profile:v high -c:a aac -aac_tns 0 -b:a 256k -movflags +faststart -shortest "$o/$r.mp4"
ffprobe -v error -show_entries stream=codec_name,width,height,nb_frames,duration -of csv=p=0 "$o/$r.mp4"
