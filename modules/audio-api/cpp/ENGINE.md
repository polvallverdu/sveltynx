# The engine

`engine/`, `android/`, `ios/` and `../src/web-audio/` come from
[react-native-audio-api](https://github.com/software-mansion/react-native-audio-api) (MIT), and
`jsi/` from [React Native](https://github.com/facebook/react-native) (MIT). Do not change them here:
`scripts/sync-engine.sh` copies them again, and anything changed by hand is lost.

| Copied from                | Commit                                             |
| -------------------------- | -------------------------------------------------- |
| react-native-audio-api     | `2bc8acebac16b80a729b8e44473243b8722d8115` (1.1.0) |
| react-native (JSI)         | `d47dd4e9519a3befc2618b0d397e0d08d9ada06d`         |
| Oboe (downloaded by CMake) | tag `1.11.2`                                       |

## What is ours

- `sveltynx/Runtime.*`: a JSI runtime without JavaScript, so that upstream's glue (`HostObjects`) runs
  unchanged. The page's JavaScript never runs in it.
- `sveltynx/Bridge.*`: turns the page's batches of operations into calls on that runtime, and what
  settles later (promises, events) into messages. `../src/bridge.ts` is the page's half.
- `sveltynx/nodes/`: what the engine lacks: `DynamicsCompressorNode`, and `ProcessorNode` for
  `AudioWorkletNode`.
- `sveltynx/android/`, `sveltynx/ios/`: the JNI and the C API for Swift, and how each finds processors.
- `sveltynx/macos/`: the C API for the macOS desktop host, and what plays there in place of iOS's
  `IOSAudioPlayer`, which needs AVAudioSession. `scripts/build-macos.sh` builds it without CMake.
- `sveltynx/shim/`: stand-ins for fbjni and React headers that upstream's files include.
- `test/`: tests of the above, built with upstream's suite by `scripts/test-android.sh`.

## What the sync changes

- `sync-engine.sh` leaves out React Native's parts, FFmpeg, and the lock screen.
- `sync-web-audio.py` adds the `.js` endings of imports, puts `scripts/shims` in place of React
  Native's modules, and patches `AudioNode.ts` and `AudioParam.ts` so that making a node or param,
  and each ramp, waits for no answer from the engine. A patch that no longer fits stops the sync.
- `scripts/members.ts` writes `../src/members.ts` from `jsi-interfaces.ts`: how the bridge calls each
  member of a host object.

## Updating

1. Check out both projects at the new commits and run
   `scripts/sync-engine.sh <react-native-audio-api> <react-native>`.
2. Build an app with `-Psveltynx.abis=x86_64`, then `ANDROID_SERIAL=<device> scripts/test-android.sh`.
3. Run the Web Audio checks of the example app on a phone and in a browser.
4. Write the new commits in the table above.
