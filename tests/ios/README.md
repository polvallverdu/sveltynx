# iOS tests

XCUITest tests that drive the first notes example in the iOS Simulator. That app is gone: its components are in `examples/gallery`, and `examples/notes` is a new app, which these tests do not know yet. Check out commit `304fe2e` to run them, or change them to the new app on a Mac. They are not part of the template's Xcode project, and `bun run test` does not run them.

## Run them

1. Start the example on a simulator. From `examples/notes` of that commit, `sveltynx ios` builds the app, installs it and keeps the dev server running.
2. Find the simulator: `xcrun simctl list devices booted`.
3. From the repository root, with the `xcodeproj` gem (CocoaPods brings it):

   ```sh
   tests/ios/run.sh <simulator id>            # sign in, tabs, long list, forms, swipe back, rotation, dark mode, edge swipe, back arrow
   tests/ios/run.sh <simulator id> restore    # state restoration: ends the app's process and starts it again
   tests/ios/run.sh <simulator id> test3_dark test8_backHandler   # chosen tests
   ```

Screenshots go to `tests/ios/.build/shots`, or to `$SVELTYNX_SHOTS`. The tests share one app and one dev server, which keeps its notes in memory: restart the server and `test1_online` starts again from an empty account. `test2a_visit` and `test2b_offline` need the dev server stopped (the offline answers), and `test4_link` needs a cold start by `xcrun simctl openurl <id> sveltynx-notes://search`.

Run on iOS 26.5 (iPhone 17 Pro). iOS 17.0 ran the online scenario before the later tests were added.

## The first touch after signing in

On iOS 26.5 the system shows its "Save Password?" sheet over the app after signing in, as a password field with text in it went away. The next touch closes the sheet and does not reach the page. `test1_online` answers "Not Now". Without the password field (`type="text"`) there is no sheet, and the first touch works. With `autocomplete="one-time-code"` on it the sheet still comes.
