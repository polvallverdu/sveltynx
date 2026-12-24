#!/usr/bin/env bash
# Records the docs' short clips of the real apps on an Android emulator, and makes each a small MP4
# and a poster in website/public/recordings.
#
#   ANDROID_SERIAL=emulator-5554 website/scripts/record/android.sh [clip...]
#
# Without a clip it records all of them. Build the apps first with build-android.sh gallery and
# build-android.sh native. The emulator is a Pixel 8 (1080 x 2400); the taps find their buttons by
# their text where Android can see it, and use places on that screen otherwise.
set -euo pipefail
: "${ANDROID_SERIAL:?Set ANDROID_SERIAL to the emulator to record}"
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../../.." && pwd)"
out="$repo/website/public/recordings"
raw="$(mktemp -d)"
port=5391
adb="${ANDROID_HOME:-$HOME/Android/Sdk}/platform-tools/adb"
mkdir -p "$out"
servers=()
cleanup() {
	for pid in "${servers[@]}"; do kill "$pid" 2>/dev/null || true; done
	"$adb" reverse --remove "tcp:$port" 2>/dev/null || true
	rm -rf "$raw"
}
trap cleanup EXIT

# --- The apps and their servers. ---

gallery_id=dev.sveltynx.gallery
native_id=dev.sveltynx.modules

# Installs an app and starts its website's server, which the app reaches at localhost:$port.
use_app() {
	local app="$1" id="$2"
	for pid in "${servers[@]}"; do kill "$pid" 2>/dev/null || true; done
	servers=()
	"$adb" install -r "$repo/examples/$app/android/app/build/outputs/apk/release/app-release.apk" >/dev/null
	(cd "$repo/examples/$app" && PORT=$port ORIGIN="http://localhost:$port" exec node build >/dev/null 2>&1) &
	servers+=($!)
	"$adb" reverse "tcp:$port" "tcp:$port" >/dev/null
	"$adb" shell pm grant "$id" android.permission.CAMERA 2>/dev/null || true
	"$adb" shell pm grant "$id" android.permission.POST_NOTIFICATIONS 2>/dev/null || true
	sleep 1
}

# Opens a screen of the app by its link, as another app would.
open_link() {
	"$adb" shell am start -W -a android.intent.action.VIEW -d "$1" >/dev/null
}

# Starts the app again on a screen, scrolled to its top, and waits for it to draw.
fresh() {
	"$adb" shell am force-stop "$1"
	open_link "$2"
	sleep 2.5
}

restart() {
	"$adb" shell am force-stop "$1"
	"$adb" shell monkey -p "$1" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
}

# --- Taps and swipes. ---

# Taps the middle of what has this text or description, as Android's accessibility sees it.
tap_text() {
	local bounds
	bounds="$("$adb" exec-out uiautomator dump /dev/tty 2>/dev/null | python3 -c '
import re, sys
xml, want = sys.stdin.read(), sys.argv[1]
for node in re.findall(r"<node [^>]*>", xml):
	text = re.search(r" text=\"([^\"]*)\"", node).group(1)
	desc = re.search(r" content-desc=\"([^\"]*)\"", node).group(1)
	if want in (text, desc):
		x1, y1, x2, y2 = map(int, re.search(r"bounds=\"\[(\d+),(\d+)\]\[(\d+),(\d+)\]\"", node).groups())
		print((x1 + x2) // 2, (y1 + y2) // 2)
		break
' "$1")"
	if [ -z "$bounds" ]; then
		echo "Nothing on the screen says \"$1\"" >&2
		return 1
	fi
	# shellcheck disable=SC2086
	"$adb" shell input tap $bounds
}
tap() { "$adb" shell input tap "$1" "$2"; }
# A slow drag, as a finger reads a page: from y1 to y2 in the middle of the screen.
scroll() { "$adb" shell input swipe 540 "$1" 540 "$2" "${3:-900}"; }
back() { "$adb" shell input keyevent KEYCODE_BACK; }
wait_for() { sleep "$1"; }

# --- Recording. ---

# record <name> <function>: records what the function does, then makes the MP4 and the poster.
record() {
	local name="$1"
	shift
	echo "recording $name"
	"$adb" shell rm -f "/sdcard/$name.mp4"
	"$adb" shell screenrecord --size 720x1600 --bit-rate 6000000 --time-limit 40 "/sdcard/$name.mp4" &
	local recorder=$!
	sleep 1
	"$@"
	sleep 0.6
	"$adb" shell pkill -INT screenrecord || true
	wait "$recorder" || true
	sleep 1
	"$adb" pull "/sdcard/$name.mp4" "$raw/$name.mp4" >/dev/null
	"$adb" shell rm -f "/sdcard/$name.mp4"
	encode "$raw/$name.mp4" "$out/$name-android"
}

# A small file: 360 pixels wide, 30 frames a second, H.264, no sound, and a JPEG poster.
encode() {
	ffmpeg -loglevel error -y -i "$1" -an -vf "fps=30,scale=360:-2:flags=lanczos" \
		-c:v libx264 -preset slow -crf 30 -pix_fmt yuv420p -movflags +faststart "$2.mp4"
	# The poster is a frame 60% of the way in, when the screen has drawn.
	local length
	length="$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$2.mp4")"
	ffmpeg -loglevel error -y -ss "$(python3 -c "print($length * 0.6)")" -i "$2.mp4" -frames:v 1 -q:v 6 "$2.jpg"
	echo "  $(du -k "$2.mp4" | cut -f1) kB  $2.mp4"
}

# --- The clips. Each is short, and shows one thing. ---

clip_components() {
	fresh "$gallery_id" "sveltynx-gallery://components"
	scroll 1900 900 1400
	wait_for 1
	scroll 1900 700 1400
	wait_for 1
	scroll 1900 700 1400
	wait_for 1.5
}

clip_dialog() {
	fresh "$gallery_id" "sveltynx-gallery://components"
	tap 632 600 # Show dialog
	wait_for 2.2
	back
	wait_for 1
}

clip_drawer() {
	fresh "$gallery_id" "sveltynx-gallery://components"
	tap 237 600 # Open drawer
	wait_for 1.8
	back
	wait_for 1.2
}

clip_dialogs() {
	fresh "$native_id" "sveltynx-modules://dialogs"
	wait_for 2
	scroll 1800 1000 1200
	wait_for 2
}

clip_camera() {
	fresh "$native_id" "sveltynx-modules://camera-capture"
	wait_for 5
}

clip_video() {
	fresh "$native_id" "sveltynx-modules://video"
	wait_for 7
}

gallery_clips=(components dialog drawer)
native_clips=(dialogs camera video)
wanted=("$@")
[ ${#wanted[@]} -eq 0 ] && wanted=("${gallery_clips[@]}" "${native_clips[@]}")

has() { local item; for item in "${@:2}"; do [ "$item" = "$1" ] && return 0; done; return 1; }

if printf '%s\n' "${wanted[@]}" | grep -qxF -f <(printf '%s\n' "${gallery_clips[@]}"); then
	use_app gallery "$gallery_id"
	restart "$gallery_id"
	sleep 3
	for clip in "${gallery_clips[@]}"; do has "$clip" "${wanted[@]}" && record "$clip" "clip_$clip"; done
fi
if printf '%s\n' "${wanted[@]}" | grep -qxF -f <(printf '%s\n' "${native_clips[@]}"); then
	use_app native "$native_id"
	restart "$native_id"
	sleep 3
	for clip in "${native_clips[@]}"; do has "$clip" "${wanted[@]}" && record "$clip" "clip_$clip"; done
fi
