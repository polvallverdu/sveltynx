#!/usr/bin/env bash
# Lighthouse on a few pages of the built site (bun run build first), on a phone's settings.
# Usage: scripts/lighthouse.sh [port]. Prints one line a page: performance, accessibility, best practices, SEO, LCP, TBT, CLS, bytes.
set -euo pipefail
cd "$(dirname "$0")/.."
port="${1:-4391}"
out="$(mktemp -d)"
# A static server of our own, as `astro preview` may go to the background and outlive this script.
bun scripts/serve.ts "$port" >/dev/null 2>&1 &
server=$!
trap 'kill $server 2>/dev/null; rm -rf "$out"' EXIT
for _ in $(seq 50); do curl -sf "http://localhost:$port/" >/dev/null && break; sleep 0.2; done
pages=(/ /components/button/ /guides/styling/ /reference/what-is-missing/ ${EXTRA_PAGES:-})
for page in "${pages[@]}"; do
	file="$out/$(echo "$page" | tr / _).json"
	bunx lighthouse "http://localhost:$port$page" --quiet --output=json --output-path="$file" \
		--chrome-flags="--headless=new --no-sandbox" --only-categories=performance,accessibility,best-practices,seo >/dev/null 2>&1
	bun -e '
		const r = JSON.parse(await Bun.file(process.argv[1]).text());
		const c = r.categories, a = r.audits;
		const n = (k) => Math.round(c[k].score * 100);
		console.log([process.argv[2].padEnd(30), n("performance"), n("accessibility"), n("best-practices"), n("seo"),
			"LCP " + a["largest-contentful-paint"].displayValue, "TBT " + a["total-blocking-time"].displayValue,
			"CLS " + a["cumulative-layout-shift"].displayValue, Math.round(a["total-byte-weight"].numericValue / 1024) + " kB"].join("  "));
	' "$file" "$page"
done
