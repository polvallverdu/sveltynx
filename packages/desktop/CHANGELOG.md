# @sveltynx/desktop

## 0.5.0

### Minor Changes

- 8a802df: `device.isActive` and `onActiveChange` of `sveltynx/device` tell when the app leaves the screen and comes back, as React Native's `AppState`. On the website they follow the tab. Build the app again with `sveltynx android` or `sveltynx ios`: in one built before, it is always active.
- 793375a: `@sveltynx/sqlite` can encrypt databases on the phone, with files like those of SQLCipher 4. Set `sqlite: { useSQLCipher: true }` in `sveltynx.config.js`, build the app again, and give `openDatabaseAsync` an `encryptionKey`. `encryptDatabaseAsync` encrypts a database that is there already, and changes a key. An app without it throws for a key, also for `PRAGMA key`, which did nothing before.

## 0.4.1

No changes in this release.

## 0.4.0

No changes in this release.

## 0.3.0

No changes in this release.

## 0.2.1

No changes in this release.

## 0.2.0

No changes in this release.

## 0.1.3

No changes in this release.

## 0.1.2

No changes in this release.

## 0.1.1

No changes in this release.

## 0.1.0

### Minor Changes

- f701d05: Add `sveltynx desktop`, a pre-alpha experiment that opens the app in a Mac or Windows window through Lynxtron, with AppKit and WinUI 3 controls. It is broken in many places and not for real apps.
