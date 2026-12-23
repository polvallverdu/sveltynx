---
"@sveltynx/ios": patch
---

On iOS, touches reach what is under an element with `user-interaction-enabled={false}`, such as a map under a shade, and what is under a transparent `NavigationBar`, between its buttons.
