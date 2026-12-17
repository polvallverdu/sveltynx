---
"sveltynx": minor
"@sveltynx/android": minor
"@sveltynx/ios": minor
"@sveltynx/file-system": minor
---

Native modules can give JavaScript objects: a class declared with `sharedClass` in Kotlin and Swift becomes `nativeModule(name).class(...)` in JavaScript, with methods, properties, events of each object and `release()`. `@sveltynx/file-system` uses it for `FileHandle` and for each download and upload, whose `release()` now stops them, and adds `watch()` to `File` and `Directory`
