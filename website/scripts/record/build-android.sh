#!/usr/bin/env bash
# Builds the release APK of an example for the recordings, without a phone, as
# `sveltynx android --release` does. The app finds its server at http://localhost:<port>, which
# android.sh forwards from the emulator to a server on this computer.
#
# Usage: build-android.sh gallery|native [port]
# Leaves examples/<app>/build (the website's server) and android/app/build/outputs/apk/release.
set -euo pipefail
app="$1"
port="${2:-5391}"
repo="$(cd "$(dirname "$0")/../../.." && pwd)"

cd "$repo/examples/$app"
case "$app" in
	gallery) export GALLERY_SERVER="http://localhost:$port" ;;
	native) export MODULES_SERVER="http://localhost:$port" ;;
	*) echo "Only gallery and native have recordings" >&2; exit 1 ;;
esac

# The phone's bundle and the website, whose server the app talks to.
bunx sveltynx build
# The name, icon, colors and server that `sveltynx android` writes, then Gradle.
bun -e '
	const cli = process.argv[1] + "/packages/cli/dist";
	const { readConfig } = await import(cli + "/config.js");
	const { environment, gradle, syncAndroid } = await import(cli + "/android.js");
	const config = await readConfig(process.cwd());
	syncAndroid(process.cwd(), config);
	gradle(process.cwd(), ["assembleRelease", "--no-daemon"], environment());
' "$repo"
ls -la android/app/build/outputs/apk/release/*.apk
