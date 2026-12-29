---
"sveltynx": patch
---

`setTimeout` and `setInterval` wait for a delay with a fraction on the phone, as `1000 * Math.random()` gives. They ran at once before. They also take no delay, or one that is not a number, and give their function what comes after the delay.
