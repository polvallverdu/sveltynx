---
"@sveltynx/kit": patch
"@sveltynx/dialogs": patch
---

Websites: the menu of `Header` and the options of `Select` are made with bits-ui. They close with a click outside and with escape, take the arrows and first letters, and `Select` opens under its field and not in a sheet. Buttons, boxes, switches, segments, menus and dialogs move, and show the mouse and the keyboard's focus. The last button of an alert is filled. Menus and dialogs take the font of `:root`, and the color `--popover` if the theme has it.

On the phone, the menu of a `Header` that is drawn has its real height, its items take taps, and a tap outside and the back button close it.
