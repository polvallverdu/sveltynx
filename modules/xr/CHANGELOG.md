# @sveltynx/xr

## 0.5.0

### Patch Changes

- Updated dependencies [8a802df]
- Updated dependencies [400886e]
- Updated dependencies [698a843]
- Updated dependencies [24f502e]
- Updated dependencies [400886e]
- Updated dependencies [8a802df]
- Updated dependencies [400886e]
  - sveltynx@0.5.0
  - @sveltynx/video@0.5.0

## 0.4.1

### Patch Changes

- @sveltynx/video@0.4.1
  - sveltynx@0.4.1

## 0.4.0

### Minor Changes

- 31e8de0: On Meta Quest, `<ImmersiveVideo>` and `<ImmersiveImage>` open Meta's immersive space: a flat screen, 180° or 360°, mono, side by side or top and bottom. A film plays on with its own player and comes back to the page at the end. Back, the controller's B, Y and menu buttons, a hand's menu pinch and the close button leave it.
  
  It is only in the build for Quest (`sveltynx android --quest`), which then has Meta Spatial SDK under Meta's SDK licence. It has run on a Quest 3.
- 9ce0a81: New module `@sveltynx/xr`: `<ImmersiveVideo>` and `<ImmersiveImage>` show a picture or a film around the user, flat, 180° or 360°, mono or stereo. On Android XR it is the immersive space of Jetpack XR, on Meta Quest the headset's, in a browser with WebXR a WebXR session, and elsewhere a view to look around in by dragging. `<Panel>` puts a part of the page in space on Android XR, and leaves it on the page elsewhere.
  
  `@sveltynx/video`: a player that `<ImmersiveVideo>` shows keeps playing while the app is in the background.

### Patch Changes

- 7c53280: Large pictures are sharper. A headset shows up to 7168 pixels across, and a phone always gets 4096: before, a 360° photo of 11904 pixels was read at 2976.
- Updated dependencies [4d7151a]
- Updated dependencies [f2e0e46]
- Updated dependencies [39d9e56]
- Updated dependencies [9ce0a81]
  - @sveltynx/video@0.4.0
  - sveltynx@0.4.0
