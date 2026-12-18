#!/usr/bin/env bash
# Builds the engine for the macOS desktop host into macos/libsveltynx-audio-api.a, with clang alone (no
# CMake). The sources and flags are CMakeLists.txt's Apple ones, but the platform layer is macOS's: what
# plays is cpp/sveltynx/macos/MacAudioPlayer.mm, on an AVAudioEngine of its own, as macOS has no
# AVAudioSession. The objects are kept in cpp/build-macos, so a second build only compiles what changed.
#
#   scripts/build-macos.sh [--clean]
#
# ARCHS="arm64 x86_64" builds both kinds of Mac; the default is this one's.
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd)
cpp=$here/cpp
out=$cpp/build-macos
library=$here/macos/libsveltynx-audio-api.a
archs=${ARCHS:-$(uname -m)}
jobs=${JOBS:-$(sysctl -n hw.ncpu)}

if [[ ${1:-} == --clean ]]; then rm -rf "$out" "$library"; fi
mkdir -p "$out/obj" "$(dirname "$library")"

arch_flags=()
for arch in $archs; do
	arch_flags+=(-arch "$arch")
	case $arch in
	arm64) arch_flags+=(-Xarch_arm64 -DHAVE_ARM_NEON_INTRINSICS=1) ;;
	x86_64) arch_flags+=(-Xarch_x86_64 -DHAVE_X86_SSE2=1) ;;
	esac
done
common=(-mmacosx-version-min=13.0 "${arch_flags[@]}" -Wno-unused-command-line-argument
	-fno-omit-frame-pointer -fvisibility=hidden -DNDEBUG
	-DRN_AUDIO_API_STATIC_EXTERNAL_LIBS_DISABLED=1 -DRN_AUDIO_API_AUDIO_RECORDER_DISABLED=1
	-DMA_NO_LIBOPUS=1 -DMA_NO_LIBVORBIS=1
	-I "$cpp/sveltynx/shim" -I "$cpp/engine" -I "$cpp/ios" -I "$cpp/jsi" -I "$cpp")
cxx=(-std=c++20 -fexceptions -frtti -fvisibility-inlines-hidden)

# The objects follow the flags: other flags, other objects.
key=$(printf '%s\n' "${common[@]}" "${cxx[@]}" | shasum | cut -c1-12)
obj=$out/obj/$key

{
	find "$cpp/engine/audioapi" \( -name '*.cpp' -o -name '*.c' \) |
		grep -Ev '(FfmpegDecoder|AudioRecorderHostObject|AudioThreadGuard)\.cpp$|miniaudio_lib(opus|vorbis)\.c$'
	echo "$cpp/jsi/jsi/jsi.cpp"
	ls "$cpp"/sveltynx/{Bridge,Runtime}.cpp "$cpp"/sveltynx/nodes/*.cpp "$cpp"/sveltynx/macos/*.mm
	# iOS's platform layer, but for its audio session and what plays through it.
	find "$cpp/ios/audioapi/ios" -name '*.mm' |
		grep -Ev '/(IOSRecorderInput|IOSAudioPlayer|AudioSessionManager|AudioEngine|AudioEngineToken|SystemNotificationManager)\.mm$'
} | sort >"$out/sources.new"
# Kept as it was when nothing changed, so that it says when the list did.
if cmp -s "$out/sources.new" "$out/sources"; then rm "$out/sources.new"; else mv "$out/sources.new" "$out/sources"; fi

# Rebuilt when a source, one of the platform's or our headers, or this script is newer than its object.
newest=$(find "$cpp/sveltynx" "$cpp/ios" "$0" -type f \( -name '*.h' -o -name '*.hpp' -o -name '*.sh' \) \
	-print0 | xargs -0 stat -f '%m %N' | sort -rn | head -1 | cut -d' ' -f2-)

export cpp obj newest
export COMMON="${common[*]}" CXX_FLAGS="${cxx[*]}"
compile() {
	set -euo pipefail
	local source=$1 relative=${1#"$cpp"/}
	local object=$obj/${relative%.*}.o
	if [[ -f $object && $object -nt $source && $object -nt $newest ]]; then return 0; fi
	mkdir -p "$(dirname "$object")"
	local opt=-O2 language=()
	case $relative in
	engine/audioapi/dsp/* | engine/audioapi/utils/MiniaudioImplementation.cpp | sveltynx/nodes/DynamicsCompressorNode.cpp) opt=-O3 ;;
	engine/audioapi/HostObjects/* | engine/audioapi/encoding/* | engine/audioapi/events/* | engine/audioapi/jsi/* | \
		jsi/jsi/jsi.cpp | sveltynx/Bridge.cpp | sveltynx/Runtime.cpp | sveltynx/nodes/DynamicsCompressorNodeHostObject.cpp | \
		sveltynx/nodes/ProcessorNode.cpp) opt=-Oz ;;
	esac
	# shellcheck disable=SC2086
	case $source in
	*.c) xcrun clang $COMMON $opt -c "$source" -o "$object" ;;
	*.mm) xcrun clang++ $COMMON $CXX_FLAGS -fobjc-arc $opt -c "$source" -o "$object" ;;
	*) xcrun clang++ $COMMON $CXX_FLAGS $opt -c "$source" -o "$object" ;;
	esac
	echo "  ${relative}"
}
export -f compile

start=$(date +%s)
tr '\n' '\0' <"$out/sources" | xargs -0 -n1 -P "$jobs" bash -c 'compile "$0"'

objects=()
while IFS= read -r source; do
	relative=${source#"$cpp"/}
	objects+=("$obj/${relative%.*}.o")
done <"$out/sources"
# Made again when an object or the list changed, or when the last one was for other flags or Macs.
if [[ ! -f $library ]] || [[ -n $(find "${objects[@]}" -newer "$library" -print -quit) ]] ||
	[[ $out/sources -nt $library ]] || [[ $(cat "$out/library-key" 2>/dev/null) != "$key" ]]; then
	rm -f "$library"
	xcrun libtool -static -no_warning_for_no_symbols -o "$library" "${objects[@]}"
	echo "$key" >"$out/library-key"
fi
echo "Built $(basename "$library") for ${archs} in $(($(date +%s) - start))s"
