---
"@sveltynx/build": minor
"@sveltynx/android": minor
"@sveltynx/ios": minor
---

Rules in `@media` work in the native apps: `min-width`, `max-width`, `orientation` and `prefers-color-scheme`, in a `<style>`, in a CSS file and as `sm:`, `md:`, `lg:` and `max-md:` of Tailwind. They count the width of the app's window as the website does, and follow it while it changes. An app without such rules has the same bundle as before. An element that gets `display: none`, such as `hidden md:flex`, no longer leaves its text on the screen on Android.
