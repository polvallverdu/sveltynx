#!/usr/bin/env bash
# Makes the test patterns of the XR page in src/lib/assets/xr: pictures and short films for each projection
# and stereo mode. Each eye says which it is, and the degrees say where the user looks.
# Needs ffmpeg with drawtext, and the URW fonts of Debian (fonts-urw-base35). Run from examples/gallery: bash scripts/xr-media.sh
set -euo pipefail
out=src/lib/assets/xr
mkdir -p "$out"
font="fontfile=/usr/share/fonts/opentype/urw-base35/NimbusSans-Bold.otf"

# One eye of an equirectangular picture, $1 wide and $2 high, covering $3 degrees, for eye $4.
eye() {
	local w=$1 h=$2 span=$3 name=$4 color=$5 time=${6:-}
	local step=$((w * 30 / span)) half=$((w / 2))
	local labels="drawtext=$font:text='$name':fontsize=$((h / 8)):fontcolor=white:x=(w-tw)/2:y=(h-th)/2"
	labels+=",drawtext=$font:text='0° ahead':fontsize=$((h / 20)):fontcolor=yellow:x=(w-tw)/2:y=h/2+$((h / 10))"
	labels+=",drawtext=$font:text='up':fontsize=$((h / 20)):fontcolor=white:x=(w-tw)/2:y=$((h / 20))"
	labels+=",drawtext=$font:text='down':fontsize=$((h / 20)):fontcolor=white:x=(w-tw)/2:y=h-$((h / 10))"
	for degrees in -150 -120 -90 -60 -30 30 60 90 120 150; do
		if ((degrees * 2 > -span && degrees * 2 < span)); then
			labels+=",drawtext=$font:text='${degrees}°':fontsize=$((h / 24)):fontcolor=white:x=$((half + degrees * w / span))-tw/2:y=h/2-$((h / 6))"
		fi
	done
	if ((span == 360)); then labels+=",drawtext=$font:text='180° behind':fontsize=$((h / 24)):fontcolor=white:x=8:y=h/2"; fi
	if [[ -n $time ]]; then labels+=",drawtext=$font:text='%{pts\\:hms}':fontsize=$((h / 12)):fontcolor=white:box=1:boxcolor=black@0.6:x=(w-tw)/2:y=h/2+$((h / 5))"; fi
	echo "color=c=$color:s=${w}x${h}:r=12,drawgrid=w=$step:h=$step:t=2:c=white@0.5,$labels"
}

picture() { ffmpeg -loglevel error -y -f lavfi -i "$1" -frames:v 1 -q:v 4 "$out/$2"; }

picture "$(eye 2048 1024 360 MONO 0x203060)" pattern-360-mono.jpg
ffmpeg -loglevel error -y -f lavfi -i "$(eye 2048 1024 360 LEFT 0x203060)" -f lavfi -i "$(eye 2048 1024 360 RIGHT 0x602020)" \
	-filter_complex vstack -frames:v 1 -q:v 4 "$out/pattern-360-top-bottom.jpg"
ffmpeg -loglevel error -y -f lavfi -i "$(eye 1024 1024 180 LEFT 0x203060)" -f lavfi -i "$(eye 1024 1024 180 RIGHT 0x602020)" \
	-filter_complex hstack -frames:v 1 -q:v 4 "$out/pattern-180-side-by-side.jpg"
picture "$(eye 1600 900 360 FLAT 0x205030)" pattern-flat.jpg

# The last argument is the file.
film() {
	local file=${*: -1}
	ffmpeg -loglevel error -y "${@:1:$#-1}" -t 12 -c:v libx264 -preset slow -tune stillimage -crf 38 -g 120 \
		-pix_fmt yuv420p -movflags +faststart -an "$file"
}
film -f lavfi -i "$(eye 1024 512 360 MONO 0x203060 time)" "$out/film-360-mono.mp4"
film -f lavfi -i "$(eye 512 512 180 LEFT 0x203060 time)" -f lavfi -i "$(eye 512 512 180 RIGHT 0x602020 time)" \
	-filter_complex hstack "$out/film-180-side-by-side.mp4"

cat > "$out/film.vtt" <<'VTT'
WEBVTT

00:00.000 --> 00:04.000
Subtitles show in front of you.

00:04.000 --> 00:08.000
The film plays on where it was.

00:08.000 --> 00:12.000
Back, or the button, closes it.
VTT
ls -la "$out"
