# iOS tests

XCUITest tests that drive the notes example in the iOS Simulator. They are not part of the template's Xcode project, and `bun run test` does not run them.

## Run them

1. Start the example on a simulator. From `examples/notes`, `sveltynx ios` builds the app, installs it and keeps the dev server running.
2. Find the simulator: `xcrun simctl list devices booted`.
3. From the repository root, with the `xcodeproj` gem (CocoaPods brings it):

   ```sh
   tests/ios/run.sh <simulator id>            # sign in, tabs, long list, forms, swipe back, rotation, dark mode, edge swipe, back arrow
   tests/ios/run.sh <simulator id> restore    # state restoration: ends the app's process and starts it again
   tests/ios/run.sh <simulator id> test3_dark test8_backHandler   # chosen tests
   ```

Screenshots go to `tests/ios/.build/shots`, or to `$SVELTYNX_SHOTS`. The tests share one app and one dev server, which keeps its notes in memory: restart the server and `test1_online` starts again from an empty account. `test2a_visit` and `test2b_offline` need the dev server stopped (the offline answers), and `test4_link` needs a cold start by `xcrun simctl openurl <id> sveltynx-notes://search`.

Run on iOS 26.5 (iPhone 17 Pro). iOS 17.0 ran the online scenario before the later tests were added.

## What is not known

On iOS 26.5 the first touch after signing in does nothing. `test1_online` spends one touch on empty space for it. The touch reaches the window, and the JavaScript side of the tab bar gets nothing until the second touch. Tried, and not the cause:

- the keyboard (the keyboard is gone seconds before the touch, and typing in the search field first does not do it);
- the page being resized under the finger (`layoutLynx` only changes the keyboard height);
- Lynx's `focusedInputTarget` still pointing at the removed login input;
- `endEditing(true)` when the keyboard hides;
- iOS 26's `interactiveContentPopGestureRecognizer`, disabled.
