# @sveltynx/notifications

Shows notifications, now or later, and tells when the user taps one. The functions are those of
[expo-notifications](https://docs.expo.dev/versions/latest/sdk/notifications/).

```ts
import * as Notifications from "@sveltynx/notifications";

await Notifications.requestPermissionsAsync();
await Notifications.scheduleNotificationAsync({
	content: { title: "Your tea is ready", data: { url: "/tea/3" } },
	trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 180 },
});
```

## Open a screen with a tap

Listen in the root layout. If the tap started the app, the listener gets it as soon as it is added.

```svelte
<script lang="ts">
	import { goto } from '$app/navigation';
	import { addNotificationResponseReceivedListener } from '@sveltynx/notifications';
	import { onMount } from 'svelte';

	let { children } = $props();

	onMount(() => {
		const taps = addNotificationResponseReceivedListener(({ notification }) => {
			const { url } = notification.request.content.data ?? {};
			if (typeof url === 'string') goto(url);
		});
		return () => taps.remove();
	});
</script>

{@render children()}
```

## Android is not on time to the second

A notification for later comes also if the app is closed, and after a restart of the phone. But
Android chooses the moment, and it can be some minutes late. To be on time, the app needs the
permission `android.permission.SCHEDULE_EXACT_ALARM` in its manifest, and the user's yes in
`requestExactAlarmPermissionsAsync()`. Google Play allows it only to apps that need it, such as an
alarm clock.

The icon is a bell. To have your own, add a drawable and
`<meta-data android:name="dev.sveltynx.notifications.icon" android:resource="@drawable/…" />` to the
manifest of a module in your app. `dev.sveltynx.notifications.color` is its color.

From Android 15 on, a notification that the user answered with a text stays until they swipe it away,
and the app cannot dismiss it. Show another one with the same `identifier` to take its place.

## From a server

`getDevicePushTokenAsync()` gives the phone's token: for Firebase on Android, and for Apple's push
service on iOS.

On Android, name the `google-services.json` of your Firebase project in the app's configuration:

```js
android: {
	googleServicesFile: "google-services.json";
}
```

On iOS, add the entitlement, and turn on push notifications for the app at Apple:

```js
ios: { entitlements: { "aps-environment": "development" } }
```
