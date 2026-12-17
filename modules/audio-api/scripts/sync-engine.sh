#!/usr/bin/env bash
# Copies the sound engine of react-native-audio-api (MIT) into cpp/, without its React Native parts.
# Usage: scripts/sync-engine.sh <checkout of software-mansion/react-native-audio-api> <checkout of facebook/react-native>
# Then build, run scripts/test-android.sh, and write the new commits into cpp/ENGINE.md.
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd)
engine=$1/packages/react-native-audio-api
jsi=$2/packages/react-native/ReactCommon/jsi/jsi
cpp=$here/cpp

rm -rf "$cpp/engine" "$cpp/android" "$cpp/ios" "$cpp/jsi"
mkdir -p "$cpp/engine" "$cpp/android/audioapi/android/core/utils" "$cpp/ios/audioapi" "$cpp/jsi/jsi"

# The engine, and its tests. HostObjects is its bridge to React Native: only two of its files are
# built (see CMakeLists.txt), and the rest shows what ours, in cpp/sveltynx, has to do. FFmpeg and
# the Opus and Vorbis libraries are left out.
cp -R "$engine/common/cpp/audioapi" "$engine/common/cpp/test" "$cpp/engine/"
cp "$1/LICENSE" "$cpp/engine/LICENSE"
rm -rf "$cpp/engine/audioapi/"{react,libs/ffmpeg,external}

# What plays and decodes on Android. Its NativeFileInfo needs fbjni, so cpp/sveltynx has its own.
a=$engine/android/src/main/cpp/audioapi/android
for name in AndroidDecoding AndroidDecodingDataSource ThroughputHintSession AndroidEncoder AndroidRemux; do
	cp "$a/$name.h" "$a/$name.cpp" "$cpp/android/audioapi/android/"
done
cp "$a"/core/AndroidAudioPlayer.{h,cpp} "$cpp/android/audioapi/android/core/"
cp "$a"/core/utils/* "$cpp/android/audioapi/android/core/utils/"

# What plays and decodes on iOS.
cp -R "$engine/ios/audioapi/ios" "$cpp/ios/audioapi/"
rm -rf "$cpp/ios/audioapi/ios/AudioAPIModule."* "$cpp/ios/audioapi/ios/system/notification"

# The Web Audio classes, which run on the engine's glue through src/bridge.ts.
python3 "$here/scripts/sync-web-audio.py" "$1"
(cd "$here" && bun scripts/members.ts)

# The few parts of React Native's JSI that the engine's headers still name. No JavaScript engine runs it.
cp "$jsi"/{jsi.h,jsi-inl.h,jsi.cpp,instrumentation.h} "$cpp/jsi/jsi/"
cp "$2/LICENSE" "$cpp/jsi/LICENSE"
