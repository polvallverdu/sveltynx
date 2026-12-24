---
"@sveltynx/maps": patch
---

On iOS, a marker with MapLibre no longer fades in again each time it moves. A marker whose own `icon` is still loading is not drawn until then, where it was the default pin for a moment, also with Apple's map. One whose `icon` cannot be loaded gets the pin.
