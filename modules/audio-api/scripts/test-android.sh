#!/usr/bin/env bash
# Builds the engine's test suite (cpp/test) with the NDK and runs it on the device of ANDROID_SERIAL.
# Usage: ANDROID_SERIAL=emulator-5554 scripts/test-android.sh [abi]   (default x86_64; arm64-v8a for a phone)
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd)
abi=${1:-x86_64}
sdk=${ANDROID_HOME:-$HOME/Android/Sdk}
ndk=$sdk/ndk/30.0.16248370
cmake=$sdk/cmake/4.1.2/bin
build=$here/cpp/test/build-$abi
: "${ANDROID_SERIAL:?Set ANDROID_SERIAL to the device to test on}"

"$cmake/cmake" -S "$here/cpp/test" -B "$build" -G Ninja -DCMAKE_MAKE_PROGRAM="$cmake/ninja" \
	-DCMAKE_TOOLCHAIN_FILE="$ndk/build/cmake/android.toolchain.cmake" -DANDROID_ABI="$abi" \
	-DANDROID_PLATFORM=android-29 -DANDROID_STL=c++_static -DCMAKE_BUILD_TYPE=Release >/dev/null
"$cmake/ninja" -C "$build" tests

# Tests that expect a desktop: they write formats that only desktop builds can, or skip Android's
# media framework on purpose.
skip="RecorderConsumersPlatformTest.AFormatThePlatformCannotWriteIsRejected"
skip+=":AudioFileConcatenatorTest.*OnDesktop*"

place=/data/local/tmp/sveltynx-audio-api-tests
adb push "$build/tests" "$place" >/dev/null
trap 'adb shell rm -f "$place"' EXIT
adb shell "$place" --gtest_brief=1 "--gtest_filter=-$skip"
