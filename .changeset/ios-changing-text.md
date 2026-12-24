---
"@sveltynx/ios": patch
---

On iOS, a text that changes while a slider is dragged is no longer blank in most frames. iOS 26 tells of a slider's move while it commits a frame, after it has drawn the layers, and Lynx removes the old picture of a text at once. A text now keeps its old picture until the new one is drawn, and a `Slider` tells the app of a move right after the frame.
