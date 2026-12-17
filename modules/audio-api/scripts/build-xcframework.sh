#!/usr/bin/env bash
# Builds the engine for iOS into xcframework/SveltynxAudioApi.xcframework, which a published package ships.
# On a Mac with Xcode and CMake. Not run yet: the iOS half waits for a Mac to build and test it.
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd)
out=$here/cpp/build-ios
rm -rf "$out" "$here/xcframework/SveltynxAudioApi.xcframework"

build() { # sdk, architectures
	cmake -S "$here/cpp" -B "$out/$1" -G Xcode -DCMAKE_SYSTEM_NAME=iOS -DCMAKE_OSX_SYSROOT="$1" \
		-DCMAKE_OSX_ARCHITECTURES="$2" -DCMAKE_OSX_DEPLOYMENT_TARGET=15.0 >/dev/null
	cmake --build "$out/$1" --config Release --target sveltynx-audio-api
}
build iphoneos arm64
build iphonesimulator "arm64;x86_64"

headers=$out/headers
mkdir -p "$headers"
cp "$here"/cpp/sveltynx/include/{sveltynx_audio_api.h,sveltynx_audio_processor.h,module.modulemap} "$headers/"
xcodebuild -create-xcframework \
	-library "$out/iphoneos/Release-iphoneos/libsveltynx-audio-api.a" -headers "$headers" \
	-library "$out/iphonesimulator/Release-iphonesimulator/libsveltynx-audio-api.a" -headers "$headers" \
	-output "$here/xcframework/SveltynxAudioApi.xcframework"
