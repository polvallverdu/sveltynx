#!/bin/bash
# Compiles SQLite for Android, without encryption in `src/main` and with it in `src/sqlcipher`. Its result is in git and in the package, so that building an app needs
# no NDK. Run it after a change in `native` or `jni.c`:
#
#   ANDROID_NDK_HOME=... ./build-native.sh
set -euo pipefail
cd "$(dirname "$0")"
tools=$(echo "${ANDROID_NDK_HOME:?has to be the folder of the NDK, 28 or newer}"/toolchains/llvm/prebuilt/*/bin)

# The kind, what it defines, the ABI and the target.
build() {
	mkdir -p "src/$1/jniLibs/$3"
	"$tools/clang" --target="$4" $2 -O2 -Wall -Wextra -Wno-unused-parameter -fPIC -fvisibility=hidden \
		-ffile-prefix-map="$PWD/.."=. -I../native/include \
		../native/sveltynx_sqlite.c src/main/c/jni.c -shared -s -lm -ldl \
		-Wl,-z,max-page-size=16384 -Wl,--gc-sections -Wl,--build-id=none \
		-o "src/$1/jniLibs/$3/libsveltynx_sqlite.so"
}
all() {
	build "$1" "$2" arm64-v8a aarch64-linux-android24 &
	build "$1" "$2" armeabi-v7a armv7a-linux-androideabi24 &
	build "$1" "$2" x86 i686-linux-android24 &
	build "$1" "$2" x86_64 x86_64-linux-android24 &
	for job in $(jobs -p); do wait "$job"; done
}
all main ""
all sqlcipher -DSVELTYNX_SQLCIPHER
ls -l src/*/jniLibs/*/*.so
