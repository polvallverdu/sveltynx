---
"@sveltynx/build": patch
---

`body instanceof ReadableStream`, `Blob` and `File` say `false` on the phone, which has none of them, instead of throwing. Libraries that only ask what a body is, such as oRPC, now work.
