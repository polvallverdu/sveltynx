import {
	Permission,
	type PermissionResponse,
	PermissionStatus,
	type Subscription,
} from "sveltynx/module";
import { LastNotificationResponseBase } from "./reactive.js";
import { parseTrigger } from "./trigger.js";
import {
	DEFAULT_ACTION_IDENTIFIER,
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

interface BrowserNotification {
	onclick: (() => void) | null;
	onclose: (() => void) | null;
	close(): void;
}
type Browser = {
	Notification?: {
		new (
			title: string,
			options: { body?: string; tag?: string; icon?: string; silent?: boolean },
		): BrowserNotification;
		permission: "granted" | "denied" | "default";
		requestPermission(): Promise<string>;
	};
	navigator?: { setAppBadge?(count: number): Promise<void> };
	crypto: { randomUUID(): string };
	focus?(): void;
	setTimeout(body: () => void, milliseconds: number): unknown;
	clearTimeout(timer: unknown): void;
};
const browser = globalThis as unknown as Browser;

const refuse = (name: string, why: string): never => {
	throw new Error(`Notifications.${name} is not in browsers. ${why}`);
};
const NO_SERVER = "Use the browser's Push API, with a service worker";

// Permissions

const response = (): NotificationPermissionsStatus => {
	const permission = browser.Notification?.permission ?? "denied";
	const status = permission === "default" ? PermissionStatus.UNDETERMINED : permission;
	return {
		status,
		granted: status === PermissionStatus.GRANTED,
		canAskAgain: status !== PermissionStatus.DENIED,
		expires: "never",
	};
};
export const getPermissionsAsync = async (): Promise<NotificationPermissionsStatus> => response();
/** Browsers ask only right after a click. */
export async function requestPermissionsAsync(
	_permissions?: NotificationPermissionsRequest,
): Promise<NotificationPermissionsStatus> {
	await browser.Notification?.requestPermission();
	return response();
}

const ALWAYS: PermissionResponse = {
	status: "granted",
	granted: true,
	canAskAgain: true,
	expires: "never",
};
export const getExactAlarmPermissionsAsync = async (): Promise<PermissionResponse> => ALWAYS;
export const requestExactAlarmPermissionsAsync = async (): Promise<PermissionResponse> => ALWAYS;

// What came, and what the user tapped

let handler: NotificationHandler | null = {
	handleNotification: async () => ({
		shouldShowBanner: true,
		shouldShowList: true,
		shouldPlaySound: true,
		shouldSetBadge: true,
	}),
};
export function setNotificationHandler(next: NotificationHandler | null): void {
	handler = next;
}

function listeners<Event>() {
	const all = new Set<(event: Event) => void>();
	return {
		add(listener: (event: Event) => void): Subscription {
			const own = (event: Event) => listener(event);
			all.add(own);
			return { remove: () => void all.delete(own) };
		},
		tell(event: Event) {
			for (const listener of [...all]) listener(event);
		},
	};
}
const received = listeners<Notification>();
const responses = listeners<NotificationResponse>();
const cleared = listeners<void>();
let last: NotificationResponse | null = null;

export const addNotificationReceivedListener = received.add;
export const addNotificationResponseReceivedListener = responses.add;
export const addNotificationResponseClearedListener: (listener: () => void) => Subscription =
	cleared.add;
export const getLastNotificationResponse = (): NotificationResponse | null => last;
export const getLastNotificationResponseAsync = async (): Promise<NotificationResponse | null> =>
	last;
export function clearLastNotificationResponse(): void {
	last = null;
	cleared.tell();
}
export const clearLastNotificationResponseAsync = async (): Promise<void> =>
	clearLastNotificationResponse();

// Showing them

const shown = new Map<string, { notification: Notification; close(): void }>();

/** Shows a notification now, while the page is open. A browser has no way to show one later. */
export async function scheduleNotificationAsync({
	identifier = browser.crypto.randomUUID(),
	content,
	trigger,
}: NotificationRequestInput): Promise<string> {
	const when = parseTrigger(trigger);
	if (when && when.type !== "channel") {
		refuse("scheduleNotificationAsync with a trigger", "Send it from your server when it is time");
	}
	const { title = null, subtitle = null, body = null, data = {}, sound, image = null } = content;
	const notification: Notification = {
		date: Date.now(),
		request: {
			identifier,
			content: {
				title,
				subtitle,
				body,
				data,
				image,
				sound: sound === false || sound === null ? null : "default",
				categoryIdentifier: null,
				threadIdentifier: content.threadIdentifier ?? null,
			},
			trigger: null,
		},
	};
	received.tell(notification);
	if (handler) await handle(handler, notification);
	return identifier;
}

async function handle(by: NotificationHandler, notification: Notification): Promise<void> {
	const id = notification.request.identifier;
	let timer: unknown;
	const late = new Promise<never>((_, reject) => {
		timer = browser.setTimeout(() => reject(new NotificationTimeoutError(id, notification)), 3000);
	});
	try {
		const behavior = await Promise.race([by.handleNotification(notification), late]);
		if (behavior.shouldShowAlert || behavior.shouldShowBanner || behavior.shouldShowList) {
			show(notification, behavior.shouldPlaySound);
		}
		by.handleSuccess?.(id);
	} catch (error) {
		if (error instanceof NotificationTimeoutError) show(notification, true);
		by.handleError?.(id, error as Error);
	} finally {
		browser.clearTimeout(timer);
	}
}

function show(notification: Notification, sounds: boolean): void {
	const { identifier, content } = notification.request;
	if (browser.Notification?.permission !== "granted") return;
	if (content.title === null && content.body === null) return;
	const open = new browser.Notification(content.title ?? "", {
		body: content.body ?? undefined,
		icon: content.image ?? undefined,
		tag: identifier,
		silent: !sounds || content.sound === null,
	});
	shown.set(identifier, { notification, close: () => open.close() });
	open.onclose = () => void shown.delete(identifier);
	open.onclick = () => {
		browser.focus?.();
		open.close();
		last = { notification, actionIdentifier: DEFAULT_ACTION_IDENTIFIER };
		responses.tell(last);
	};
}

export const getPresentedNotificationsAsync = async (): Promise<Notification[]> =>
	[...shown.values()].map(({ notification }) => notification);
export async function dismissNotificationAsync(identifier: string): Promise<void> {
	shown.get(identifier)?.close();
	shown.delete(identifier);
}
export async function dismissAllNotificationsAsync(): Promise<void> {
	for (const identifier of [...shown.keys()]) await dismissNotificationAsync(identifier);
}

const NO_LATER = "A page cannot show a notification later";
export const getAllScheduledNotificationsAsync = async (): Promise<NotificationRequest[]> => [];
export const cancelScheduledNotificationAsync = async (_identifier: string): Promise<void> => {};
export const cancelAllScheduledNotificationsAsync = async (): Promise<void> => {};
export const getNextTriggerDateAsync = async (
	_trigger: SchedulableNotificationTriggerInput,
): Promise<number | null> => refuse("getNextTriggerDateAsync", NO_LATER);

// The number on the app's icon, if the user installed the page

let badge = 0;
export const getBadgeCountAsync = async (): Promise<number> => badge;
export async function setBadgeCountAsync(badgeCount: number): Promise<boolean> {
	if (!browser.navigator?.setAppBadge) return false;
	await browser.navigator.setAppBadge(badgeCount);
	badge = badgeCount;
	return true;
}

// Android's channels. Elsewhere there are none, as in Expo.

export const getNotificationChannelsAsync = async (): Promise<NotificationChannel[]> => [];
export const getNotificationChannelAsync = async (
	_channelId: string,
): Promise<NotificationChannel | null> => null;
export const setNotificationChannelAsync = async (
	_channelId: string,
	_channel: NotificationChannelInput,
): Promise<NotificationChannel | null> => null;
export const deleteNotificationChannelAsync = async (_channelId: string): Promise<void> => {};

const NO_BUTTONS = "Only a service worker can show buttons";
export const getNotificationCategoriesAsync = async (): Promise<NotificationCategory[]> => [];
export const setNotificationCategoryAsync = async (
	_identifier: string,
	_actions: NotificationAction[],
	_options?: NotificationCategoryOptions,
): Promise<NotificationCategory> => refuse("setNotificationCategoryAsync", NO_BUTTONS);
export const deleteNotificationCategoryAsync = async (_identifier: string): Promise<boolean> =>
	false;

export const getDevicePushTokenAsync = async (): Promise<DevicePushToken> =>
	refuse("getDevicePushTokenAsync", NO_SERVER);
export const unregisterForNotificationsAsync = async (): Promise<void> =>
	refuse("unregisterForNotificationsAsync", NO_SERVER);
export const addPushTokenListener = (_listener: PushTokenListener): Subscription =>
	refuse("addPushTokenListener", NO_SERVER);
export const getExpoPushTokenAsync = async (_options?: object): Promise<ExpoPushToken> =>
	refuse("getExpoPushTokenAsync", "Expo's push service is only for Expo's apps");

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

/** A closed page runs nothing. A service worker could, and is not the app's code. */
export const registerTaskAsync = async (_taskName: string): Promise<null> =>
	refuse("registerTaskAsync", "A closed page runs no tasks");
export const unregisterTaskAsync = async (_taskName: string): Promise<null> =>
	refuse("unregisterTaskAsync", "A closed page runs no tasks");
