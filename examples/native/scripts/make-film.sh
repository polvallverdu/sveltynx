#!/usr/bin/env bash
# Makes the test film of the video checks: 12 seconds, each of its own colour and with its number,
# a tone, and English subtitles that say the second. As an MP4 and as HLS with the subtitles in the
# stream. Needs ffmpeg with libx264 and drawtext.
set -euo pipefail
out="$(cd "$(dirname "$0")/.." && pwd)/static/media"
font=${FONT:-/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# Second 5 is cyan, which a screenshot can look for.
colours=(red lime blue yellow magenta cyan orange purple white gray brown pink)
inputs=()
chain=""
for i in "${!colours[@]}"; do
	inputs+=(-f lavfi -i "color=c=${colours[$i]}:s=320x180:r=30:d=1")
	chain+="[$i:v]drawtext=fontfile=$font:text=$i:fontsize=96:fontcolor=black:x=(w-tw)/2:y=(h-th)/2[v$i];"
done
for i in "${!colours[@]}"; do chain+="[v$i]"; done
chain+="concat=n=${#colours[@]}:v=1:a=0[v]"

{
	echo "WEBVTT"
	echo
	for i in "${!colours[@]}"; do
		printf '%02d:%02d.000 --> %02d:%02d.900\nSecond %d\n\n' 0 "$i" 0 "$i" "$i"
	done
} >"$work/film.vtt"
# The same, as a file of its own: subtitles that are not in the film.
sed 's/^Second /Outside, second /' "$work/film.vtt" >"$out/film.vtt"

ffmpeg -hide_banner -loglevel error -y "${inputs[@]}" -f lavfi -i "sine=frequency=440:duration=12" \
	-filter_complex "$chain" -map "[v]" -map "${#colours[@]}:a" \
	-c:v libx264 -profile:v baseline -pix_fmt yuv420p -g 30 -b:v 150k -c:a aac -b:a 48k -ac 1 \
	-movflags +faststart "$out/film.mp4"

rm -rf "$out/film"
mkdir -p "$out/film"
ffmpeg -hide_banner -loglevel error -y -i "$out/film.mp4" -i "$work/film.vtt" \
	-map 0:v -map 0:a -map 1:s -c:v copy -c:a copy -c:s webvtt -metadata:s:s:0 language=eng \
	-muxdelay 0 -muxpreload 0 -f hls -hls_time 2 -hls_playlist_type vod -hls_segment_filename "$out/film/part%d.ts" \
	-master_pl_name index.m3u8 -var_stream_map "v:0,a:0,s:0,sgroup:subtitles,language:en,name:main" \
	"$out/film/%v.m3u8"
# Each part of subtitles says where its times are in the stream, or players place them wrongly.
start=$(ffprobe -v error -show_entries format=start_time -of csv=p=0 "$out/film/part0.ts")
ticks=$(awk -v s="$start" 'BEGIN { printf "%d", s * 90000 }')
for part in "$out"/film/main*.vtt; do
	sed -i "1a X-TIMESTAMP-MAP=MPEGTS:$ticks,LOCAL:00:00:00.000" "$part"
done
ls -la "$out/film.mp4" "$out/film.vtt" "$out/film"

# The same stream in two qualities, 160x90 and the 320x180 of above, to choose between.
ffmpeg -hide_banner -loglevel error -y -i "$out/film.mp4" -vf scale=160:90 \
	-c:v libx264 -profile:v baseline -b:v 40k -g 60 -keyint_min 60 -sc_threshold 0 -pix_fmt yuv420p -c:a copy \
	-muxdelay 0 -muxpreload 0 -f hls -hls_time 2 -hls_playlist_type vod -hls_segment_filename "$out/film/low%d.ts" "$out/film/low.m3u8"
cat > "$out/film/qualities.m3u8" <<'END'
#EXTM3U
#EXT-X-VERSION:3
#EXT-X-STREAM-INF:BANDWIDTH=138367,AVERAGE-BANDWIDTH=134106,RESOLUTION=320x180,FRAME-RATE=30.000,CODECS="avc1.42c00d,mp4a.40.2"
main.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=110000,AVERAGE-BANDWIDTH=108000,RESOLUTION=160x90,FRAME-RATE=30.000,CODECS="avc1.42c00b,mp4a.40.2"
low.m3u8
END
