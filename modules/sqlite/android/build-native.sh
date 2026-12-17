#!/bin/bash
# Compiles SQLite for Android. Its result is in git and in the package, so that building an app needs
# no NDK. Run it after a change in `native` or `jni.c`:
#
#   ANDROID_NDK_HOME=... ./build-native.sh
set -euo pipefail
cd "$(dirname "$0")"
tools=$(echo "${ANDROID_NDK_HOME:?has to be the folder of the NDK, 28 or newer}"/toolchains/llvm/prebuilt/*/bin)

build() {
	mkdir -p "src/main/jniLibs/$1"
	"$tools/clang" --target="$2" -O2 -Wall -Wextra -Wno-unused-parameter -fPIC -fvisibility=hidden \
		-ffile-prefix-map="$PWD/.."=. -I../native/include \
		../native/sveltynx_sqlite.c src/main/c/jni.c -shared -s -lm -ldl \
		-Wl,-z,max-page-size=16384 -Wl,--gc-sections -Wl,--build-id=none \
		-o "src/main/jniLibs/$1/libsveltynx_sqlite.so"
}
build arm64-v8a aarch64-linux-android24 &
build armeabi-v7a armv7a-linux-androideabi24 &
build x86 i686-linux-android24 &
build x86_64 x86_64-linux-android24 &
for job in $(jobs -p); do wait "$job"; done
ls -l src/main/jniLibs/*/*.so
