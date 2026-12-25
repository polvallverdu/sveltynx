# iOS tests

XCUITest tests that drive `examples/notes` in the iOS Simulator: come in as a guest, write a note with things to do, search, restart, and sign out. They are not part of the template's Xcode project, and `bun run test` does not run them.

## Run them

1. Start the example on an iPhone simulator. In `examples/notes`, `bun run ios` builds the app, installs it and keeps the server running on this computer.
2. Find the simulator: `xcrun simctl list devices booted`.
3. From the repository root, with the `xcodeproj` gem (CocoaPods brings it):

   ```sh
   tests/ios/run.sh <simulator id>                # all of them, in about two minutes
   tests/ios/run.sh <simulator id> test3_search   # chosen tests
   ```

Screenshots go to `tests/ios/.build/shots`, or to `$SVELTYNX_SHOTS`. `tests/ios/.build` can be deleted.

The tests share one app and one guest, and run in the order of their names: `test3_search` and `test4_restart` look for the note of `test2_note`. The last one signs out, which deletes the guest and its notes. If the app has a guest already, `test1_guest` signs it out first. Sign out of an account yourself before you run them.

They use the server that the app was built for. The server of `examples/notes` lets one address make 20 guests in a day, so use the one on this computer for repeated runs, and not the public one.

The tests type on the phone's keyboard, so it has to be on the screen, with Latin letters: in the Simulator turn off I/O > Keyboard > Connect Hardware Keyboard if it does not come.
