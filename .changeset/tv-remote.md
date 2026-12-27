---
"@sveltynx/android": minor
"sveltynx": minor
"@sveltynx/kit": minor
"@sveltynx/video": minor
"@sveltynx/maps": minor
"@sveltynx/dialogs": minor
---

An app works with a TV's remote on Android TV and Google TV, without focus code of its own. See the new [TV guide](https://sveltynx.polv.dev/guides/tv/).

- The arrows move the focus to the nearest button, link, field, row of a `List`, or on a TV a `<View ontap>`. A `List` shows its next rows first. Select presses, and back closes what is open, then goes back.
- A new screen gives the focus to its first thing, going back gives it to what had it, and dialogs, sheets, menus and the drawer keep it inside. `autofocus` wins.
- On a TV what has the focus gets a ring, and the Compose controls grow a little. A `focus:` class or `focus-ring="false"` turns the ring off.
- On a TV, `Tabs` is a menu at the side that opens while the remote is in it, and the page keeps clear of the edges that a TV may cut off.
- `@sveltynx/video` hears the remote's play, pause, forward and back keys. A map takes no focus.
- A keyboard's arrows and Tab use the same code on phones, tablets and Chromebooks. Tab no longer stops on the app's root view.
