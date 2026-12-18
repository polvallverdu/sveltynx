---
"@sveltynx/android": patch
"@sveltynx/kit": patch
"@sveltynx/cli": patch
---

GIF and animated WebP pictures play on Android, without native code. Copied-in components use the platform's own controls again by default, and a `Button` no longer gets narrower than its label, which broke the label inside a word on iOS
