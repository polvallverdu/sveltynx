import {
	addNotificationResponseReceivedListener,
	requestPermissionsAsync,
	SchedulableTriggerInputTypes,
	scheduleNotificationAsync,
} from "@sveltynx/notifications";
import { onMount } from "svelte";
import { device } from "sveltynx/device";
import { goto } from "$app/navigation";

/** Opens the page in a notification's `data.url` when the user taps it. For the outermost layout. */
export function openTapped() {
	onMount(() => {
		const taps = addNotificationResponseReceivedListener(({ notification }) => {
			const { url } = notification.request.content.data ?? {};
			if (typeof url === "string") goto(url);
		});
		return () => taps.remove();
	});
}

/**
 * Shows a notification in some seconds, also if the app is closed by then. A website cannot wait, so
 * there it comes at once. False if the user does not want notifications.
 */
export async function remind(title: string, url: string, seconds: number): Promise<boolean> {
	const { granted } = await requestPermissionsAsync();
	if (!granted) return false;
	await scheduleNotificationAsync({
		content: { title, data: { url } },
		trigger:
			device.platform === "web"
				? null
				: { type: SchedulableTriggerInputTypes.TIME_INTERVAL, seconds },
	});
	return true;
}
