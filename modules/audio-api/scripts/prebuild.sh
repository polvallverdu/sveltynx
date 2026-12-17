#!/usr/bin/env bash
# Builds the engine for every Android ABI into android/prebuilt, which a published package ships so
# that an app needs no C++ tools. Run it before `npm publish`; prebuilt/ is not in git.
# Usage: scripts/prebuild.sh [checkout of google/oboe at 1.11.2, which is downloaded otherwise]
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd)
sdk=${ANDROID_HOME:-$HOME/Android/Sdk}
ndk=$sdk/ndk/30.0.16248370
cmake=$sdk/cmake/4.1.2/bin
oboe=()
[[ $# -gt 0 ]] && oboe=("-DSVELTYNX_OBOE_SOURCE=$(cd "$1" && pwd)")

rm -rf "$here/android/prebuilt"
for abi in arm64-v8a armeabi-v7a x86_64 x86; do
	build=$here/cpp/build-release-$abi
	"$cmake/cmake" -S "$here/cpp" -B "$build" -G Ninja -DCMAKE_MAKE_PROGRAM="$cmake/ninja" \
		-DCMAKE_TOOLCHAIN_FILE="$ndk/build/cmake/android.toolchain.cmake" -DANDROID_ABI="$abi" \
		-DANDROID_PLATFORM=android-24 -DANDROID_STL=c++_static -DCMAKE_BUILD_TYPE=Release \
		"${oboe[@]}" >/dev/null
	"$cmake/ninja" -C "$build" sveltynx-audio-api
	mkdir -p "$here/android/prebuilt/$abi"
	"$ndk/toolchains/llvm/prebuilt/linux-x86_64/bin/llvm-strip" --strip-unneeded \
		-o "$here/android/prebuilt/$abi/libsveltynx-audio-api.so" "$build/libsveltynx-audio-api.so"
done
du -h "$here"/android/prebuilt/*/libsveltynx-audio-api.so
