# Trying immersive media on a Quest

For the first person with a Meta Quest 2, 3, 3S or Pro. On a Quest 3, opening a 360
top-bottom picture and a 360 film, and going back, work in a release build. The rest has not been
tried (see [the design](quest-immersive.md)). Note what you see against each step, and open an
issue with the steps that fail.

## Once: developer mode

1. Make or join an organization at https://developers.meta.com/horizon/ (it is free) and verify the
   account, as Meta asks.
2. In the Meta Horizon app on your phone: Devices, the headset, Headset settings, Developer mode, on.
3. Restart the headset. Connect it to the computer with a USB-C cable, put it on, and allow USB
   debugging ("Always allow from this computer").
4. `adb devices` lists it. Note its serial for `-s` and `--device`.

## Build and install

From the repository, after `bun install` and `bun run build`:

```sh
cd examples/gallery
bunx sveltynx android --quest --device <serial>
```

Without the CLI's `--quest` yet, the same by hand:

```sh
bunx sveltynx android --build                          # writes .sveltynx/android
(cd android && ./gradlew -Psveltynx.quest=true assembleDebug)
adb -s <serial> install -r android/app/build/outputs/apk/debug/app-debug.apk
```

The app is in the library under "Unknown sources". `adb -s <serial> logcat -s SveltynxXR AndroidRuntime`
shows what goes wrong.

## What to try

On the gallery's XR page, with its test patterns, or any page with `<ImmersiveVideo>` and
`<ImmersiveImage>`. A pattern that says which eye it is meant for makes a wrong stereo mode easy to
see: close one eye at a time.

### Opening and the picture

- [ ] The app opens as a panel, as on a phone, not immersive.
- [ ] A 360 film, mono: the panel goes, the film is all around, and straight ahead is the middle of
      the frame. Look behind and up: no seam, no stretching at the poles.
- [ ] 360 top-bottom: each eye sees its own pattern, and depth looks right, not inside out.
- [ ] 180 side-by-side: the hemisphere is in front, not behind or to a side. Each eye sees its own half.
- [ ] Flat: a screen 3.5 m ahead at eye height, with the film's proportions, sharp. Flat
      side-by-side and top-bottom show one eye's picture each, in 3D.
- [ ] A flat film whose size was not known at open (a stream) gets its right shape when it loads.
- [ ] A 360 picture and a 180 stereo picture: sharp, the right way up, not mirrored. If a picture is
      blurred, the surface did not get the size asked (see "A picture" in the design).

### The film keeps playing

- [ ] Start a film on the page, then open it immersive: it goes on from the same second, without
      starting again or pausing, with the same sound track and subtitles.
- [ ] Pause and seek with the controls in the immersive space.
- [ ] Leave: the page is where it was (same scroll, same page), and the film plays on in its
      `<VideoView>` from where it got to.
- [ ] A paused film shows its frame both in the space and back on the page.

### The controls

- [ ] The controls are low in front, tilted up to you, within reach, and in front of a sphere.
- [ ] The laser of a controller and the pinch of a hand press their buttons. The subtitles show.

### Leaving, every way

Each one must go back to the page, with `open` false in JavaScript:

- [ ] The close button (✕).
- [ ] B on the right controller, Y on the left, ☰ on the left.
- [ ] Hands only: the left hand's menu pinch (look at your left palm and pinch).
- [ ] The system menu's Quit, from the Meta button. Then open the app again: it is the page, not an
      empty space.
- [ ] Taking the headset off and on again: the film keeps going or pauses, and nothing is stuck.
- [ ] The app setting `open = false` while it is open, such as from a timer.

### Recentering and edge cases

- [ ] Hold the Meta button to recenter: the screen or the sphere comes in front again.
- [ ] Switch from 360 to flat while open: the panel changes, the film goes on.
- [ ] Open, leave, open again ten times: no black panel, no crash, memory stays flat
      (`adb shell dumpsys meminfo <app id>`).
- [ ] From the recent apps, the immersive activity does not show alone.
- [ ] A protected (Widevine) film: write down what happens. `isDRM` is not set yet.

## What to send back

The headset, its Horizon OS version (Settings, System, About), the steps that failed, what you saw
instead, and the logcat around it.
