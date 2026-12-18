# Purchases

Written on 18 December 2026, while building `@sveltynx/purchases` and `@sveltynx/purchases-ui`.

## The decisions

1. **RevenueCat, as Expo recommends.** Expo's guide for in-app purchases points to RevenueCat
   (`react-native-purchases`). It sits on top of Google Play Billing and StoreKit, checks receipts
   on its own server, and says which entitlements a user has. An app needs no server of its own for
   that.
2. **Two packages, as in React Native.** `@sveltynx/purchases` is `react-native-purchases`, and
   `@sveltynx/purchases-ui` is `react-native-purchases-ui`: the paywalls and the Customer Center.
   An app without paywalls does not carry them.
3. **The native side calls purchases-hybrid-common.** That is RevenueCat's own layer for its SDKs
   in other languages. React Native, Flutter, Capacitor, Cordova, Unity and KMP all use it. It turns
   RevenueCat's objects into maps and dictionaries, so our JavaScript gets the same values as
   `react-native-purchases`, field for field, without our own converters. We pin the version that
   `react-native-purchases` 12.3.1 uses: 21.10.0, with purchases-android 11.10.0 and purchases-ios
   5.110.0.
4. **One `Purchases` class for every platform.** `src/purchases.ts` is the class. It calls a
   bridge: the Kotlin and Swift module on the phone, purchases-js on the website. This is how
   `react-native-purchases` does it for its browser mode.
5. **The website uses RevenueCat's own mappings for purchases-js**
   (`@revenuecat/purchases-js-hybrid-mappings`), which `react-native-purchases` uses on the web. It
   loads when the app calls `configure`, not with the page: purchases-js is about 1.4 MB before
   minifying.
6. **Errors keep RevenueCat's fields.** A module's error has a code and a message, and RevenueCat's
   has more (`readableErrorCode`, `underlyingErrorMessage`, `userCancelled`, the store's own
   error). So the async functions answer `{ value }` or `{ error }`, and the JavaScript makes the
   `PurchasesError` with RevenueCat's own `normalizePurchasesError`.
7. **The Amazon Appstore is left out.** purchases-hybrid-common brings its SDK on Android. We
   exclude it in Gradle, with `-dontwarn` for R8.
8. **The keys come from the environment.** The docs use SvelteKit's `src/env.ts` and
   `$app/env/public`. Nothing in the repository has a key.

## Licences

| Part                                                                         | Licence                                                   |
| ---------------------------------------------------------------------------- | --------------------------------------------------------- |
| purchases-android, purchases-ios, purchases-hybrid-common, purchases-js      | MIT, RevenueCat                                           |
| react-native-purchases and -ui (API, some docs and checks followed)          | MIT, RevenueCat. In `NOTICE`                              |
| `@revenuecat/purchases-typescript-internal` (types, enums, error normalizer) | MIT, RevenueCat                                           |
| Google Play Billing Library                                                  | Android SDK terms, as every app that sells on Google Play |

## Size

Measured with release APKs of the same small app, for four kinds of processor. See the guide for the
numbers in plain words.

| App                        | APK                           |
| -------------------------- | ----------------------------- |
| Without the packages       | 47,424,753 bytes              |
| With `@sveltynx/purchases` | 48,370,043 bytes (+945,290)   |
| With both                  | 49,358,309 bytes (+1,933,556) |

The app already has Jetpack Compose, for `@sveltynx/kit`'s Compose views, so the paywalls add
RevenueCat's own code and little else. Neither adds native libraries: the growth is all in
`classes.dex` (2,792,855 → 4,365,855 bytes compressed, with both).

Lynx brings Kotlin's old `kotlin-android-extensions-runtime` and RevenueCat brings
`kotlin-parcelize-runtime`, which holds the same `kotlinx.android.parcel` classes. The release
build stops on the duplicates, so the module's Gradle file tells Gradle that the second replaces
the first. Only apps with the package get that rule.

## Testing without the user's accounts

| What                                                     | Without an account                                                                                          | Needs                                                                                                               |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| The whole path to RevenueCat and back, errors included   | Yes: a key of the right form that RevenueCat does not know gives `INVALID_CREDENTIALS_ERROR` (code 11)      | Nothing                                                                                                             |
| Anonymous user, attributes, listeners, logs, eligibility | Yes                                                                                                         | Nothing                                                                                                             |
| Offerings, customer, log in, purchases                   | No                                                                                                          | A RevenueCat project. Its Test Store, made with every new project, buys without a store on Android, iOS and the web |
| Google Play purchases                                    | No: Play Billing answers only for an app in Play Console, uploaded to a test track, with a tester's account | Play Console                                                                                                        |
| App Store purchases                                      | A StoreKit configuration file in the Simulator, only when the app runs from Xcode                           | RevenueCat needs the file's certificate to accept them                                                              |
| Web Billing                                              | No                                                                                                          | A RevenueCat Web Billing app with Stripe                                                                            |

On iOS, a Release build of the same kind of app for the arm64 Simulator: 28.0 MiB without the
packages, 61.1 MiB with both (+33.1 MiB, the `.app` folder before the App Store's compression and
thinning). Most of it is RevenueCat's SDK and its SwiftUI paywalls.

### What ran on Android

A release APK on an Android 16 emulator (Pixel 8 image with Google Play, no Google account), with a
key of the right form that RevenueCat does not know:

- The check page: 13 checks, 13 ok.
- RevenueCat answers 401, and every call that asks it fails with `INVALID_CREDENTIALS_ERROR`.
- Play Billing without a Play Console app and an account: `getProducts`, `restorePurchases` and
  `canMakePayments` say no (`PURCHASE_NOT_ALLOWED_ERROR`, "Billing service unavailable on device",
  `false`). No crash.
- The paywall opens, in Compose, shows RevenueCat's error and resolves `ERROR` when closed.
- The customer center opens, and resolves when the user goes back.

### What ran on iOS

Debug and Release builds on an iPhone 17 Simulator, iOS 26.5, with the same kind of key:

- The check page: 13 checks, 13 ok, in both.
- `getProducts` answers no products, `canMakePayments` answers `true`, and `restorePurchases`
  fails with code 11. RevenueCat's iOS SDK names that error `INVALID_CREDENTIALS`, where the
  Android one says `InvalidCredentialsError`, as in `react-native-purchases`.
- The paywall shows RevenueCat's alert about the key and resolves `CANCELLED` when closed. Android
  says `ERROR` there: each SDK answers its own way.
- The customer center opens, says "Something went wrong", and resolves when closed.
- A StoreKit configuration file works in the Simulator when the app runs from Xcode, with the file
  chosen in the scheme (Run, Options, StoreKit Configuration). Not tried here.

## Should there be a module for the stores without RevenueCat?

Like `expo-iap`, which speaks to Google Play Billing and StoreKit 2 directly. Not now, maybe later:

- **For:** no third party and no fee (RevenueCat is free up to a revenue limit, then takes a share).
  Some apps sell one thing once and need no server.
- **Against:** a direct module gives receipts, not entitlements. The app then needs its own server
  to check them with Google and Apple, to hear renewals and refunds, and to keep a subscription
  across phones. That is what RevenueCat is for, and what most apps get wrong alone.
- **Cost:** two stores whose APIs differ a lot (Play Billing 8 against StoreKit 2), and both change
  each year. `expo-iap` is a large, active project for this reason.

If users ask, it would be `@sveltynx/iap` with `expo-iap`'s API, built on Play Billing and StoreKit 2
alone, and it would not share code with these packages. Both could not run in one app, as both would
finish the same transactions.

## What is left out

See the guide's "What is not here". The largest parts: the Amazon and Galaxy stores, promotional and
win-back offers on iOS, purchases that start in the App Store, and paywalls as elements inside a
page. That last one needs a module element with a Compose or SwiftUI view, which Sveltynx can do
since the media work. It is the next step if apps want it.
