---
"@sveltynx/android": minor
"@sveltynx/ios": minor
"@sveltynx/kit": minor
---

Add more of each platform's own views, after Expo UI.

`@sveltynx/kit/jetpack-compose` gains `AlertDialog`, `BasicAlertDialog`, `ModalBottomSheet`, `DatePicker`, `DatePickerDialog`, `TimePicker`, the four chips, `SingleChoiceSegmentedButtonRow`, `MultiChoiceSegmentedButtonRow` and `SegmentedButton`, `RadioButton`, `ExposedDropdownMenuBox`, `ListItem`, `Badge`, `BadgedBox`, `FlowRow`, `LazyColumn`, `LazyRow`, `HorizontalPager`, `Carousel`, `PullToRefreshBox`, `Snackbar`, `Tooltip` and the small, large and extended floating action buttons.

`@sveltynx/kit/swift-ui` gains `Alert`, `ConfirmationDialog`, `BottomSheet`, `Popover`, `ContextMenu`, `Picker`, `DatePicker`, `ColorPicker`, `SecureField`, `Stepper`, `Gauge`, `Form`, `List`, `Section`, `SwipeActions`, `DisclosureGroup`, `ScrollView`, `LazyVStack`, `LazyHStack`, `ControlGroup` and `Link`.

`@sveltynx/kit/ui` gains `Slider`, `Picker`, `DateTimePicker`, `BottomSheet`, `Collapsible` and `Menu`, which are SwiftUI on iOS, Material 3 on Android and HTML on the website.

`@sveltynx/kit/ui` also gains `TabBar`, and `controls`: set `controls.style = 'glass'` and Android draws `Button`, `NavigationBar`, `Menu` and `TabBar` after iOS, with translucent surfaces that blur the page, a centered title, buttons that grow under the finger and a tab bar that floats.

`@sveltynx/kit/components` gains `View`, `Text`, `Image` and `ScrollView`: Lynx's elements as components with typed props.

Fix the scrim behind a Compose bottom sheet, which was magenta where the colors came from the phone.

On iOS the drawer now reveals: the page slides to the right as a card and the menu is under it. `reveal={false}` on `Drawer` brings the menu over the page again. Copy `Drawer.svelte` again to get the prop.

On Android a drag opens the drawer on every page, not only the first: going back is the system's gesture from the edge there.
