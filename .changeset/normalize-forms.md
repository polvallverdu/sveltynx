---
"sveltynx": patch
"@sveltynx/build": patch
"@sveltynx/android": patch
"@sveltynx/ios": patch
---

`text.normalize("NFD")` works on the phone, and so do the other forms, with the phone's own tables. It threw before. Build the app again with `sveltynx android` or `sveltynx ios`, as the native half does it.
