# Dialogs and Slider on iOS: what is left to build

Android and the website are done. iOS needs the native module `Dialogs` (in `modules/dialogs/ios`) and the
element `native-slider` (in `packages/ios`). The JavaScript, the types and the docs stay as they are. Until
then every call fails with `ERR_MODULE_MISSING`. Read the Android side first:
`modules/dialogs/android/src/main/kotlin/dev/sveltynx/dialogs/DialogsModule.kt` and
`packages/android/src/main/kotlin/dev/sveltynx/Slider.kt`.

## Module `Dialogs`

Every method runs on the main thread. Every answer is `null` when the user cancels.

- `alert(title: String, message: String?, buttons: [{ text?, style? }]) → Int?`
  - `UIAlertController(.alert)`. `style` is `default`, `cancel` or `destructive`, as `UIAlertAction.Style`.
  - Without `text` a button says "OK" (or "Cancel" for `cancel`), in the user's language.
  - Gives the index of the button. Tapping next to it cancels only with one button or a `cancel` button.
- `actionSheet(buttons, { title?, message?, at: Int? }) → Int?`
  - `UIAlertController(.actionSheet)`. On an iPad, `popoverPresentationController.sourceView` and
    `sourceRect` come from the frame of element `at`.
- `menu(at: Int, items: [{ text, icon: String?, checked: Bool?, disabled: Bool?, style? }]) → Int?`
  - Opens at the frame of element `at`. `icon` is an SVG path on a 24 by 24 grid, already absolute.
  - Suggested: a `UIMenu` on an invisible `UIButton` over that frame with `showsMenuAsPrimaryAction`.
    `checked` true/false is `.on`/`.off`, `disabled` is `.disabled`, `destructive` is `.destructive`.
  - Closes, and answers `null`, when the phone turns.
- `pick({ mode: "date" | "time" | "datetime", value: String, minimum: String?, maximum: String?, title: String?, is24Hour: Bool? }) → String?`
  - All texts are what an HTML field has, in `TimeZone.current`: `2026-12-17`, `09:40` or
    `2026-12-17T09:40`. The answer has the same form as `value`. JavaScript turns it into a `Date`.
  - Parse and format with a Gregorian `DateFormatter` and the `en_US_POSIX` locale.
  - Suggested: `UIDatePicker`, `.inline` for date and datetime, `.wheels` for time, in a sheet with a
    `.medium` detent and Cancel and OK. Without `is24Hour` follow the user's setting.
- `dismiss()` (not async): closes everything open, each answering `null`. The same when the page goes away.

Theme: `overrideUserInterfaceStyle` from the app's own dark or light choice, not the phone's, and
`tintColor` from the app's primary color.

## Element `native-slider`

- Props: `steps` (Int, how many steps), `step` (Int, where it is), `is-disabled`, `aria-label`, `value-text`.
- Events: `moved { step }` while it moves, `settled { step }` at the end.
- CSS `color` is the thumb and the filled track, `background-color` the rest of the track.
- Suggested: `UISlider` that snaps to whole steps. Override `accessibilityIncrement` and
  `accessibilityDecrement` to move one step, and send `moved` and `settled` for each, so VoiceOver can change it.
