#!/usr/bin/env bash
# Builds an example and its server for recording on an iPhone Simulator.
# Usage: build-ios.sh gallery|native [port]
# Run bun install and bun run build at the repo root first.
set -euo pipefail
app="${1:-}"
port="${2:-5391}"
repo="$(cd "$(dirname "$0")/../../.." && pwd)"

case "$app" in
	gallery) export GALLERY_SERVER="http://localhost:$port" ;;
	native) export MODULES_SERVER="http://localhost:$port" ;;
	*) echo "Only gallery and native have recordings" >&2; exit 1 ;;
esac

cd "$repo/examples/$app"
bunx sveltynx build
bun -e '
	import { readConfig } from "../../packages/cli/dist/config.js";
	import { syncIos } from "../../packages/cli/dist/ios.js";
	const root = process.cwd();
	syncIos(root, await readConfig(root));
'
xcodebuild -project ios/App.xcodeproj -scheme App -configuration Release \
	-destination 'generic/platform=iOS Simulator' -derivedDataPath ios/build \
	-clonedSourcePackagesDirPath "$repo/.sveltynx-ios-packages" -quiet build
