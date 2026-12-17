---
"@sveltynx/application": minor
"@sveltynx/cli": minor
"sveltynx": minor
"@sveltynx/battery": minor
"@sveltynx/brightness": minor
"@sveltynx/calendar": minor
"@sveltynx/contacts": minor
"@sveltynx/device": minor
"@sveltynx/image-picker": minor
"@sveltynx/keep-awake": minor
"@sveltynx/location": minor
"@sveltynx/mail-composer": minor
"@sveltynx/network": minor
"@sveltynx/notifications": minor
"@sveltynx/screen-orientation": minor
"@sveltynx/sensors": minor
"@sveltynx/sharing": minor
"@sveltynx/speech": minor
"@sveltynx/store-review": minor
"@sveltynx/updates": minor
---

Twelve more native modules for Android and the website, with the functions of Expo's: application, battery, brightness, calendar, contacts, device, keep awake, mail composer, screen orientation, sensors, speech and store review. `@sveltynx/device` is Expo's `expo-device`, and not `sveltynx/device` of the core.

`sveltynx.config.js` takes `android.playStoreUrl` and `ios.appStoreUrl`, the app's page in the store, which `@sveltynx/store-review` opens.

Instead of Expo's React hooks, classes that a component reads and that listen only while it does: `Battery` (`level`, `state`, `lowPowerMode`), and a permission class in each module that has permissions, such as `CalendarPermission`, `CameraPermission` or `NotificationsPermission`. `Network`, `LastNotificationResponse` and `Updates` do the same for Expo's `useNetworkState`, `useLastNotificationResponse` and `useUpdates`. `useKeepAwake` keeps the screen on while a component is there. `sveltynx/module` has `Permission`, which those classes extend.

The twelve modules also support iOS. Calendar adds reminders and sources, and Contacts adds groups, containers and the iOS contact access picker. Location supports Always authorization and motion activity permission on iOS.

`@sveltynx/sharing` gets what other apps share with this one, on Android and iOS: Expo's `getSharedPayloads`, `getResolvedSharedPayloadsAsync` and `clearSharedPayloads`, and the class `IncomingShare`. `sharing.android` in `sveltynx.config.js` names the kinds of files the app takes. `sharing.ios` generates a Share Extension and configures its activation rule and app group.

`@sveltynx/location` has Expo's background and motion activity permission functions, `watchMotionActivityAsync` and `getMotionActivityAsync` (on Android with `location.motionActivityPlayServicesEnabled` in `sveltynx.config.js`), and `BackgroundLocationPermission` and `MotionActivityPermission`. On Android, `Pedometer.getStepCountAsync` of `@sveltynx/sensors` gives the steps that Google Play services recorded, with `subscribeRecordingAsync`, `unsubscribeRecordingAsync` and `isRecordingAvailableAsync`, when `sensors.pedometerPlayServicesEnabled` is in `sveltynx.config.js`.
