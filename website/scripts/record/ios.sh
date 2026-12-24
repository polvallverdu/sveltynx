#!/usr/bin/env bash
# Records the docs' short clips of the real apps on an iPhone Simulator.
# Build the examples with build-ios.sh first, using the same port as RECORD_PORT.
# Open a booted iPhone 17 in the Device panel and use its bound agent-device command.
# IOS_UDID=<udid> AGENT_DEVICE=<command-path> website/scripts/record/ios.sh [clip...]
# If iOS asks to open a deep link for the first time, accept the prompt.
set -euo pipefail
: "${IOS_UDID:?Set IOS_UDID to the simulator to record}"
: "${AGENT_DEVICE:?Set AGENT_DEVICE to the bound agent-device command}"
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../../.." && pwd)"
out="$repo/website/public/recordings"
raw="$(mktemp -d)"
port="${RECORD_PORT:-5391}"
server=
recorder=
installed=()

stop_server() {
	if [ -n "$server" ]; then
		kill "$server" 2>/dev/null || true
		wait "$server" 2>/dev/null || true
		server=
	fi
}

stop_recording() {
	if [ -n "$recorder" ]; then
		kill -INT "$recorder" 2>/dev/null || true
		wait "$recorder" || true
		recorder=
	fi
}

cleanup() {
	stop_recording
	stop_server
	local id
	for id in "${installed[@]}"; do
		xcrun simctl uninstall "$IOS_UDID" "$id" || true
	done
	rm -rf "$raw"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
mkdir -p "$out"

# --- The apps and their servers. ---

gallery_id=dev.sveltynx.gallery
native_id=dev.sveltynx.modules

use_app() {
	local app="$1" id="$2"
	if xcrun simctl get_app_container "$IOS_UDID" "$id" app >/dev/null 2>&1; then
		echo "$id is already installed. Choose a simulator without it." >&2
		return 1
	fi
	stop_server
	(cd "$repo/examples/$app" && HOST=localhost PORT="$port" ORIGIN="http://localhost:$port" exec node build) &
	server=$!
	sleep 1
	kill -0 "$server"
	xcrun simctl install "$IOS_UDID" "$repo/examples/$app/ios/build/Build/Products/Release-iphonesimulator/App.app"
	installed+=("$id")
	"$AGENT_DEVICE" open "$id"
}

fresh() {
	local id="$1" link="$2" delay="$3"
	xcrun simctl terminate "$IOS_UDID" "$id" 2>/dev/null || true
	xcrun simctl openurl "$IOS_UDID" "$link"
	sleep "$delay"
}

# --- Taps and swipes. ---

tap_text() {
	local nodes ref
	nodes="$("$AGENT_DEVICE" snapshot -i)"
	ref="$(awk -v label="$1" 'index($0, "\"" label "\"") && $2 == "[button]" && !found++ {print $1}' <<< "$nodes")"
	if [ -z "$ref" ]; then
		echo "No button on the screen says \"$1\"" >&2
		return 1
	fi
	"$AGENT_DEVICE" press "$ref"
}

# iPhone 17 coordinates are in points. Keep the drag above the tab bar.
scroll() { "$AGENT_DEVICE" gesture pan 201 "$1" 0 "$2" "$3"; }

# --- Recording. ---

record() {
	local name="$1" id="$2" link="$3" delay=2.5
	# The video demo's checks enter fullscreen a few seconds after the page opens.
	if [ "$name" = video ]; then delay=0.7; fi
	fresh "$id" "$link" "$delay"
	echo "recording $name"
	xcrun simctl io "$IOS_UDID" recordVideo --codec h264 "$raw/$name.mp4" &
	recorder=$!
	sleep 1
	"clip_$name"
	sleep 0.6
	stop_recording
	encode "$raw/$name.mp4" "$out/$name-ios"
}

encode() {
	ffmpeg -loglevel error -y -i "$1" -an -vf "fps=30,scale=360:-2:flags=lanczos" \
		-c:v libx264 -preset slow -crf 30 -pix_fmt yuv420p -movflags +faststart "$2.mp4"
	local length
	length="$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$2.mp4")"
	ffmpeg -loglevel error -y -ss "$(python3 -c "print($length * 0.6)")" -i "$2.mp4" -frames:v 1 -q:v 6 "$2.jpg"
	echo "  $(du -k "$2.mp4" | cut -f1) kB  $2.mp4"
}

# --- The clips. ---

clip_components() {
	scroll 690 -360 1400
	sleep 1
	scroll 690 -430 1400
	sleep 1
	scroll 690 -430 1400
	sleep 1.5
}

clip_dialog() {
	tap_text "Show dialog"
	sleep 2.2
	tap_text "Cancel"
	sleep 1
}

clip_drawer() {
	tap_text "Open drawer"
	sleep 1.8
	tap_text "Close drawer"
	sleep 1.2
}

clip_dialogs() {
	sleep 2
	scroll 650 -290 1200
	sleep 2
}

clip_video() { sleep 7; }

gallery_clips=(components dialog drawer)
native_clips=(dialogs video)
wanted=("$@")
if [ "$#" -eq 0 ]; then wanted=("${gallery_clips[@]}" "${native_clips[@]}"); fi

has() { local item; for item in "${@:2}"; do [ "$item" = "$1" ] && return 0; done; return 1; }

if printf '%s\n' "${wanted[@]}" | grep -qxF -f <(printf '%s\n' "${gallery_clips[@]}"); then
	use_app gallery "$gallery_id"
	for clip in "${gallery_clips[@]}"; do
		if has "$clip" "${wanted[@]}"; then record "$clip" "$gallery_id" sveltynx-gallery://components; fi
	done
fi
if printf '%s\n' "${wanted[@]}" | grep -qxF -f <(printf '%s\n' "${native_clips[@]}"); then
	use_app native "$native_id"
	for clip in "${native_clips[@]}"; do
		if has "$clip" "${wanted[@]}"; then record "$clip" "$native_id" "sveltynx-modules://$clip"; fi
	done
fi
