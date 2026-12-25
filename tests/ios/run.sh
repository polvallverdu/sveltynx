#!/bin/sh
# Runs the XCUITest tests against the notes example, which is already installed on a simulator.
#
#   tests/ios/run.sh <simulator id> [test name...]
#
# Screenshots go to $SVELTYNX_SHOTS, or to .build/shots here. See README.md.
set -e
here="$(cd "$(dirname "$0")" && pwd)"
device="${1:?a simulator id, from xcrun simctl list devices booted}"
shift
build="$here/.build"
mkdir -p "$build"
ruby "$here/make.rb" "$build"
export TEST_RUNNER_SVELTYNX_SHOTS="${SVELTYNX_SHOTS:-$build/shots}"
export TEST_RUNNER_SVELTYNX_APP="${SVELTYNX_APP:-dev.sveltynx.notes}"
only=""
for name in "$@"; do only="$only -only-testing:Driver/DriverTests/$name"; done
# shellcheck disable=SC2086
xcodebuild test -project "$build/Driver.xcodeproj" -scheme Driver -destination "id=$device" -derivedDataPath "$build/derived" $only
