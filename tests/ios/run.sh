#!/bin/sh
# Runs the XCUITest tests against the notes example, which is already installed on a simulator.
#
#   tests/ios/run.sh <simulator id> [test name...]
#
# Without test names, it runs the online scenario, the edge swipe and the back arrow. `restore`
# runs the state restoration check. Screenshots
# go to $SVELTYNX_SHOTS, or to .build/shots here. See README.md.
set -e
here="$(cd "$(dirname "$0")" && pwd)"
device="${1:?a simulator id, from xcrun simctl list devices booted}"
shift
if [ "$1" = restore ]; then
	# The app goes to the background, its process ends, and the system starts it again.
	"$0" "$device" test9a_openThenHome
	xcrun simctl terminate "$device" "${SVELTYNX_APP:-dev.sveltynx.notes}"
	xcrun simctl launch "$device" "${SVELTYNX_APP:-dev.sveltynx.notes}"
	sleep 5
	exec "$0" "$device" test9b_afterRestart
fi
[ $# -gt 0 ] || set -- test1_online test8_backHandler test5_backArrow
build="$here/.build"
mkdir -p "$build"
ruby "$here/make.rb" "$build"
export TEST_RUNNER_SVELTYNX_SHOTS="${SVELTYNX_SHOTS:-$build/shots}"
only=""
for name in "$@"; do only="$only -only-testing:Driver/DriverTests/$name"; done
# shellcheck disable=SC2086
xcodebuild test -project "$build/Driver.xcodeproj" -scheme Driver -destination "id=$device" $only
