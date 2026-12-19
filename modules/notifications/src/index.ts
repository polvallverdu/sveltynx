/// <reference lib="dom" />

import { device } from "sveltynx/device";
import {
	nativeModule,
	Permission,
	type PermissionResponse,
	type Subscription,
} from "sveltynx/module";
import { LastNotificationResponseBase } from "./reactive.js";
import { parseTrigger } from "./trigger.js";
import {
	type DevicePushToken,
	type ExpoPushToken,
	type Notification,
	type NotificationAction,
	type NotificationCategory,
	type NotificationCategoryOptions,
	type NotificationChannel,
	type NotificationChannelInput,
	type NotificationHandler,
	type NotificationPermissionsRequest,
	type NotificationPermissionsStatus,
	type NotificationRequest,
	type NotificationRequestInput,
	type NotificationResponse,
	NotificationTimeoutError,
	type PushTokenListener,
	type SchedulableNotificationTriggerInput,
} from "./types.js";

export {
	type PermissionResponse,
	PermissionStatus,
	type Subscription,
	type Subscription as EventSubscription,
} from "sveltynx/module";
export * from "./types.js";

const native = nativeModule("Notifications");

/** The phone keeps `data` as text, so that everything JSON can hold comes back as it was. */
type Kept<Value> = Value & { dataString?: string | null };

function readRequest(request: NotificationRequest): NotificationRequest {
	const { dataString, ...content } = request.content as Kept<NotificationRequest["content"]>;
	return {
		...request,
		content: { ...content, data: dataString ? JSON.parse(dataString) : {} },
	} as NotificationRequest;
}
const read = (notification: Notification): Notification => ({
	...notification,
	request: readRequest(notification.request),
});
const readResponse = (response: NotificationResponse): NotificationResponse => ({
	...response,
	notification: read(response.notification),
});

let lastDesktopResponse: NotificationResponse | null = null;
if (device.platform === "desktop" && native.isAvailable) {
	native.on<{ response: NotificationResponse | null }>("responseSnapshot", ({ response }) => {
		lastDesktopResponse = response && readResponse(response);
	});
}

// Permissions

export const getPermissionsAsync = (): Promise<NotificationPermissionsStatus> =>
	native.callAsync("getPermissions");

/** Asks the user to let the app show notifications. Android does so from version 13 on. */
export const requestPermissionsAsync = (
	permissions: NotificationPermissionsRequest = {
		ios: { allowAlert: true, allowBadge: true, allowSound: true },
	},
): Promise<NotificationPermissionsStatus> =>
	native.callAsync("requestPermissions", {
		...(device.platform === "desktop" ? (permissions.macos ?? permissions.ios) : permissions.ios),
	});

const ALWAYS: PermissionResponse = {
	status: "granted",
	granted: true,
	canAskAgain: true,
	expires: "never",
};

/** Whether notifications can come at the exact time. Without it Android can be late by minutes. */
export const getExactAlarmPermissionsAsync = async (): Promise<PermissionResponse> =>
	device.platform === "android" ? native.callAsync("getExactAlarmPermissions") : ALWAYS;

/**
 * Opens the phone's settings for it. The app's AndroidManifest.xml has to ask for
 * `android.permission.SCHEDULE_EXACT_ALARM`, and Google Play wants a reason.
 */
export const requestExactAlarmPermissionsAsync = async (): Promise<PermissionResponse> =>
	device.platform === "android" ? native.callAsync("requestExactAlarmPermissions") : ALWAYS;

// What to do with a notification while the app is open

let handling: Subscription[] = [];

/** Without a handler, with `null`, nothing shows while the app is open. The first one shows all. */
export function setNotificationHandler(handler: NotificationHandler | null): void {
	for (const subscription of handling.splice(0)) subscription.remove();
	if (!handler) return;
	type Handled = { id: string; notification: Notification };
	handling = [
		native.on<Handled>("handle", async ({ id, notification }) => {
			try {
				const behavior = await handler.handleNotification(read(notification));
				await native.callAsync("handle", id, { ...behavior });
				handler.handleSuccess?.(id);
			} catch (error) {
				handler.handleError?.(id, error as Error);
			}
		}),
		native.on<Handled>("handleTimeout", ({ id, notification }) =>
			handler.handleError?.(id, new NotificationTimeoutError(id, read(notification))),
		),
	];
}

if (native.isAvailable) {
	setNotificationHandler({
		handleNotification: async () => ({
			shouldShowBanner: true,
			shouldShowList: true,
			shouldPlaySound: true,
			shouldSetBadge: true,
		}),
	});
}

// What came, and what the user tapped

/** Tells each notification that comes while the app runs. */
export const addNotificationReceivedListener = (
	listener: (event: Notification) => void,
): Subscription =>
	native.on<Notification>("received", (notification) => listener(read(notification)));

/**
 * Tells each tap on a notification or on one of its buttons. If the tap opened the app, the first
 * listener gets it as soon as it is added. To open a screen, add it in the root layout:
 *
 * ```ts
 * onMount(() => {
 * 	const taps = addNotificationResponseReceivedListener(({ notification }) => {
 * 		const { url } = notification.request.content.data ?? {};
 * 		if (typeof url === 'string') goto(url);
 * 	});
 * 	return () => taps.remove();
 * });
 * ```
 */
export const addNotificationResponseReceivedListener = (
	listener: (event: NotificationResponse) => void,
): Subscription =>
	native.on<NotificationResponse>("response", (response) => listener(readResponse(response)));

/** The last tap, until it is cleared. It is also here after the page loads again. */
export function getLastNotificationResponse(): NotificationResponse | null {
	if (device.platform === "desktop") return lastDesktopResponse;
	const response = native.call<NotificationResponse | null>("lastResponse");
	return response && readResponse(response);
}
export async function getLastNotificationResponseAsync(): Promise<NotificationResponse | null> {
	if (device.platform !== "desktop") return getLastNotificationResponse();
	const response = await native.callAsync<NotificationResponse | null>("lastResponse");
	return response && readResponse(response);
}

const cleared = new Set<() => void>();

function notifyResponseCleared(): void {
	lastDesktopResponse = null;
	for (const listener of [...cleared]) listener();
}

export function clearLastNotificationResponse(): void {
	if (device.platform === "desktop") {
		void clearLastNotificationResponseAsync().catch((error) => console.error(error));
		return;
	}
	native.call("clearResponse");
	notifyResponseCleared();
}

export async function clearLastNotificationResponseAsync(): Promise<void> {
	if (device.platform !== "desktop") return clearLastNotificationResponse();
	notifyResponseCleared();
	await native.callAsync("clearResponse");
}

export function addNotificationResponseClearedListener(listener: () => void): Subscription {
	const own = () => listener();
	cleared.add(own);
	return { remove: () => void cleared.delete(own) };
}

// Showing them, now or later

/**
 * Shows a notification now, with `trigger: null`, or later, also if the app is closed by then or the
 * phone was off. Gives its identifier. Android can be late by minutes: see
 * `getExactAlarmPermissionsAsync`.
 */
export async function scheduleNotificationAsync({
	identifier,
	content,
	trigger,
}: NotificationRequestInput): Promise<string> {
	const { data, sound, ...rest } = content;
	return native.callAsync(
		"schedule",
		identifier,
		{
			...rest,
			// `undefined` is the phone's sound, and the phone does not tell it from `null`.
			sound: sound === null ? false : sound,
			dataString: data && JSON.stringify(data),
		} as never,
		parseTrigger(trigger),
	);
}

export const getAllScheduledNotificationsAsync = async (): Promise<NotificationRequest[]> =>
	(await native.callAsync<NotificationRequest[]>("scheduled")).map(readRequest);
export const cancelScheduledNotificationAsync = (identifier: string): Promise<void> =>
	native.callAsync("cancel", identifier);
export const cancelAllScheduledNotificationsAsync = (): Promise<void> =>
	native.callAsync("cancelAll");

/** When a trigger would show its first notification, in milliseconds since 1970. */
export const getNextTriggerDateAsync = async (
	trigger: SchedulableNotificationTriggerInput,
): Promise<number | null> => native.callAsync("nextDate", parseTrigger(trigger));

/** What the phone shows of the app now. */
export const getPresentedNotificationsAsync = async (): Promise<Notification[]> =>
	(await native.callAsync<Notification[]>("presented")).map(read);
export const dismissNotificationAsync = (notificationIdentifier: string): Promise<void> =>
	native.callAsync("dismiss", notificationIdentifier);
export const dismissAllNotificationsAsync = (): Promise<void> => native.callAsync("dismissAll");

// The number on the app's icon

/** On Android it is always 0, as an app cannot ask for it. */
export const getBadgeCountAsync = async (): Promise<number> =>
	device.platform === "android" ? 0 : native.callAsync("getBadge");

/**
 * Gives false if the phone does not show it. On Android the number comes from the notifications, so
 * there 0 takes them all away, as in Expo, and any other number gives false.
 */
export async function setBadgeCountAsync(badgeCount: number): Promise<boolean> {
	if (device.platform !== "android") return native.callAsync("setBadge", badgeCount);
	if (badgeCount !== 0) return false;
	await dismissAllNotificationsAsync();
	return true;
}

// Android's channels. On iOS there are none, and these give `null` or an empty list, as in Expo.

const hasChannels = () => device.platform === "android";

export const getNotificationChannelsAsync = async (): Promise<NotificationChannel[]> =>
	hasChannels() ? native.callAsync("channels") : [];
export const getNotificationChannelAsync = async (
	channelId: string,
): Promise<NotificationChannel | null> =>
	hasChannels() ? native.callAsync("channel", channelId) : null;

/**
 * Makes a kind of notification that the user can turn off in the phone's settings. Once it is made,
 * only its name and description change.
 */
export const setNotificationChannelAsync = async (
	channelId: string,
	channel: NotificationChannelInput,
): Promise<NotificationChannel | null> =>
	hasChannels() ? native.callAsync("setChannel", channelId, channel as never) : null;
export async function deleteNotificationChannelAsync(channelId: string): Promise<void> {
	if (hasChannels()) await native.callAsync("deleteChannel", channelId);
}

// Buttons

export const getNotificationCategoriesAsync = (): Promise<NotificationCategory[]> =>
	native.callAsync("categories");
/** Names a set of buttons, for `categoryIdentifier`. The phone keeps it. */
export const setNotificationCategoryAsync = (
	identifier: string,
	actions: NotificationAction[],
	options: NotificationCategoryOptions = {},
): Promise<NotificationCategory> =>
	native.callAsync("setCategory", identifier, actions as never, options);
export const deleteNotificationCategoryAsync = (identifier: string): Promise<boolean> =>
	native.callAsync("deleteCategory", identifier);

// Notifications from a server

/**
 * The token that a server sends notifications to: with Firebase on Android, and with Apple's service
 * on iOS. Ask for it each time the app starts, as it can change. Android needs
 * `android.googleServicesFile` in the app's configuration, and iOS the entitlement `aps-environment`
 * under `ios.entitlements`.
 */
export const getDevicePushTokenAsync = async (): Promise<DevicePushToken> =>
	pushToken(await native.callAsync("pushToken"));
/** The token stops working. The next `getDevicePushTokenAsync` gives another one. */
export const unregisterForNotificationsAsync = (): Promise<void> => native.callAsync("unregister");
/** The phone can change the token while the app runs. */
export const addPushTokenListener = (listener: PushTokenListener): Subscription =>
	native.on<string>("token", (data) => listener(pushToken(data)));
const pushToken = (data: string): DevicePushToken => ({
	type: device.platform === "android" ? "android" : "ios",
	data,
});
/** It is always an error: the token is of Expo's own service, which works only for Expo's apps. */
export async function getExpoPushTokenAsync(_options?: object): Promise<ExpoPushToken> {
	throw new Error(
		"Expo's push service is only for Expo's apps. Use getDevicePushTokenAsync, and send with Firebase or Apple's service",
	);
}

/**
 * The permission to show notifications, which Android asks for from version 13 on. Read `granted`
 * or `current` in a component, and call `request()`. `permissions` is what `request()` asks for on iOS.
 */
export class NotificationsPermission extends Permission<NotificationPermissionsStatus> {
	constructor(permissions?: NotificationPermissionsRequest) {
		super({ get: getPermissionsAsync, request: () => requestPermissionsAsync(permissions) });
	}
}

/** The permission of Android 12 and later to show a notification at an exact time. */
export class ExactAlarmPermission extends Permission {
	constructor() {
		super({ get: getExactAlarmPermissionsAsync, request: requestExactAlarmPermissionsAsync });
	}
}

/**
 * The notification the user tapped last, for a component to read as `current`, as Expo's
 * `useLastNotificationResponse`. It listens only while something reads it.
 */
export class LastNotificationResponse extends LastNotificationResponseBase {
	constructor() {
		super({
			getLastNotificationResponse,
			addNotificationResponseReceivedListener,
			addNotificationResponseClearedListener,
		});
	}
}

/**
 * Runs a task of `src/tasks.ts` when a push comes, also while the app is closed. The task gets a
 * `NotificationTaskPayload`. Android sends it only a push with `data`, and none while the phone
 * dozes unless the push has high priority. iOS sends it a push with `content-available: 1`, and none
 * after the user swiped the app away.
 */
export async function registerTaskAsync(taskName: string): Promise<null> {
	await native.callAsync("registerTask", taskName);
	return null;
}

export async function unregisterTaskAsync(taskName: string): Promise<null> {
	await native.callAsync("unregisterTask", taskName);
	return null;
}
