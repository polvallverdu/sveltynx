import type { PermissionResponse } from "sveltynx/module";

export enum SchedulableTriggerInputTypes {
	CALENDAR = "calendar",
	DAILY = "daily",
	WEEKLY = "weekly",
	MONTHLY = "monthly",
	YEARLY = "yearly",
	DATE = "date",
	TIME_INTERVAL = "timeInterval",
}

/**
 * `alarmClock` shows it at the exact time, and the phone shows an alarm clock in its status bar. It
 * needs the permission for exact alarms. Android only.
 */
export type NotificationDelivery = "bestEffort" | "alarmClock";

type InChannel = {
	/** One made with `setNotificationChannelAsync`. Android only. */
	channelId?: string;
};
type OnTime = InChannel & { delivery?: NotificationDelivery };

/** Shows it now, in a channel of Android. */
export type ChannelAwareTriggerInput = { channelId: string };
/** When all the given parts of the date fit. iOS only. Months go from 1 to 12 here. */
export type CalendarTriggerInput = InChannel & {
	type: SchedulableTriggerInputTypes.CALENDAR;
	repeats?: boolean;
	timezone?: string;
	year?: number;
	month?: number;
	weekday?: number;
	weekOfMonth?: number;
	weekOfYear?: number;
	weekdayOrdinal?: number;
	day?: number;
	hour?: number;
	minute?: number;
	second?: number;
};
export type DailyTriggerInput = OnTime & {
	type: SchedulableTriggerInputTypes.DAILY;
	hour: number;
	minute: number;
};
export type WeeklyTriggerInput = OnTime & {
	type: SchedulableTriggerInputTypes.WEEKLY;
	/** 1 is Sunday, and 7 is Saturday. */
	weekday: number;
	hour: number;
	minute: number;
};
export type MonthlyTriggerInput = OnTime & {
	type: SchedulableTriggerInputTypes.MONTHLY;
	/** A month without this day has no notification. */
	day: number;
	hour: number;
	minute: number;
};
export type YearlyTriggerInput = OnTime & {
	type: SchedulableTriggerInputTypes.YEARLY;
	day: number;
	/** 0 is January, as in a `Date`. */
	month: number;
	hour: number;
	minute: number;
};
export type DateTriggerInput = OnTime & {
	type: SchedulableTriggerInputTypes.DATE;
	/** A number is in milliseconds since 1970. */
	date: Date | number;
};
export type TimeIntervalTriggerInput = InChannel & {
	type: SchedulableTriggerInputTypes.TIME_INTERVAL;
	/** On iOS it takes a minute at least. */
	repeats?: boolean;
	seconds: number;
};
export type SchedulableNotificationTriggerInput =
	| CalendarTriggerInput
	| TimeIntervalTriggerInput
	| DailyTriggerInput
	| WeeklyTriggerInput
	| MonthlyTriggerInput
	| YearlyTriggerInput
	| DateTriggerInput;
/** `null` shows it now. */
export type NotificationTriggerInput =
	null | ChannelAwareTriggerInput | SchedulableNotificationTriggerInput;

/** What Firebase tells of a message. Times are in milliseconds, and `ttl` in seconds. */
export interface FirebaseRemoteMessage {
	data: Record<string, string>;
	messageId?: string;
	messageType?: string;
	from?: string;
	to?: string;
	collapseKey?: string;
	/** 1 is high, 2 is normal, and 0 is not known. */
	priority: number;
	originalPriority: number;
	sentTime: number;
	ttl: number;
}
/** It came from a server. iOS has the `payload`, and Android the `remoteMessage`. */
export interface PushNotificationTrigger {
	type: "push";
	payload?: Record<string, unknown>;
	remoteMessage?: FirebaseRemoteMessage;
	channelId?: string;
}
export interface CalendarNotificationTrigger {
	type: "calendar";
	repeats: boolean;
	dateComponents: Record<string, unknown>;
}
export interface UnknownNotificationTrigger {
	type: "unknown";
}
export type NotificationTrigger =
	| PushNotificationTrigger
	| CalendarNotificationTrigger
	| NotificationTriggerInput
	| UnknownNotificationTrigger;

export enum AndroidNotificationPriority {
	MIN = "min",
	LOW = "low",
	DEFAULT = "default",
	HIGH = "high",
	MAX = "max",
}
export type InterruptionLevel = "passive" | "active" | "timeSensitive" | "critical";

export type NotificationContentAttachmentIos = {
	identifier: string | null;
	url: string | null;
	type: string | null;
	typeHint?: string;
	hideThumbnail?: boolean;
	thumbnailClipArea?: { x: number; y: number; width: number; height: number };
	thumbnailTime?: number;
};

export type NotificationContentInput = {
	title?: string | null;
	/** Android shows it next to the app's name. */
	subtitle?: string | null;
	/** With neither a title nor a body nothing shows, but the app gets it if it is open. */
	body?: string | null;
	/** Goes with the notification, and comes back when the user taps it. Only what JSON can hold. */
	data?: Record<string, unknown>;
	/** The number on the app's icon. On Android some launchers show it. */
	badge?: number;
	/** The name of a sound file in the app. On Android the channel has the sound, from version 8. */
	sound?: boolean | "default" | "defaultCritical" | "defaultRingtone" | (string & {}) | null;
	/** iOS only. */
	launchImageName?: string;
	/** Milliseconds of rest and of vibration, in turns. For Android 7, as the channel has it later. */
	vibrate?: number[];
	/** For Android 7, as the channel has it later. */
	priority?: string;
	/** Of the icon, such as `#rrggbb`. Android only. */
	color?: string;
	/** Whether a tap takes it away. Android only, and true by default. */
	autoDismiss?: boolean;
	/** Its buttons. See `setNotificationCategoryAsync`. */
	categoryIdentifier?: string;
	/** Those with the same one are shown together. */
	threadIdentifier?: string;
	/** The user cannot swipe it away. Android only, and up to version 13. */
	sticky?: boolean;
	/** iOS only. */
	attachments?: NotificationContentAttachmentIos[];
	/** The address of a picture in the phone, such as `file:///…`. */
	image?: string;
	/** iOS only. */
	interruptionLevel?: InterruptionLevel;
};

export type NotificationContentIos = {
	launchImageName: string | null;
	badge: number | null;
	attachments: NotificationContentAttachmentIos[];
	threadIdentifier: string | null;
	targetContentIdentifier?: string;
	interruptionLevel?: InterruptionLevel;
};
export type NotificationContentAndroid = {
	badge?: number;
	color?: string;
	priority?: AndroidNotificationPriority;
	vibrationPattern?: number[];
	threadIdentifier: string | null;
	autoDismiss?: boolean;
	sticky?: boolean;
};
export type NotificationContent = {
	title: string | null;
	subtitle: string | null;
	body: string | null;
	data?: Record<string, unknown>;
	categoryIdentifier: string | null;
	sound: "default" | "defaultCritical" | "custom" | "defaultRingtone" | null;
	image: string | null;
} & (NotificationContentIos | NotificationContentAndroid);

export interface NotificationRequest {
	identifier: string;
	content: NotificationContent;
	trigger: NotificationTrigger;
}
export interface NotificationRequestInput {
	/** A name of your own, to cancel it with. It takes the place of one that has it. */
	identifier?: string;
	content: NotificationContentInput;
	trigger: NotificationTriggerInput;
}
export interface Notification {
	/** Milliseconds since 1970. */
	date: number;
	request: NotificationRequest;
}

export interface NotificationResponse {
	notification: Notification;
	/** The button, or `DEFAULT_ACTION_IDENTIFIER` for a tap on the notification. */
	actionIdentifier: string;
	/** What the user wrote, if the button has a text field. */
	userText?: string;
}
export type MaybeNotificationResponse = NotificationResponse | null | undefined;

export interface NotificationBehavior {
	/** @deprecated Use `shouldShowBanner` and `shouldShowList`. */
	shouldShowAlert?: boolean;
	/** Android has one answer to this and the next: it shows if one of them is true. */
	shouldShowBanner: boolean;
	shouldShowList: boolean;
	shouldPlaySound: boolean;
	shouldSetBadge: boolean;
	/** For Android 7, as the channel has it later. */
	priority?: AndroidNotificationPriority;
}

export interface NotificationAction {
	identifier: string;
	buttonTitle: string;
	/** Makes the button a text field. */
	textInput?: {
		/** iOS only. */
		submitButtonTitle: string;
		placeholder: string;
	};
	options?: {
		/** Red. iOS only. */
		isDestructive?: boolean;
		/** The phone has to be unlocked. On Android from version 12. */
		isAuthenticationRequired?: boolean;
		/**
		 * The default is true. With false, and the app closed, the answer waits for the app only as long
		 * as the phone keeps its process.
		 */
		opensAppToForeground?: boolean;
	};
}
/** iOS only. */
export type NotificationCategoryOptions = {
	previewPlaceholder?: string;
	intentIdentifiers?: string[];
	categorySummaryFormat?: string;
	/** Tells a swipe as a response too. */
	customDismissAction?: boolean;
	allowInCarPlay?: boolean;
	showTitle?: boolean;
	showSubtitle?: boolean;
};
export interface NotificationCategory {
	identifier: string;
	actions: NotificationAction[];
	options?: NotificationCategoryOptions;
}

export enum IosAlertStyle {
	NONE = 0,
	BANNER = 1,
	ALERT = 2,
}
export enum IosAllowsPreviews {
	NEVER = 0,
	ALWAYS = 1,
	WHEN_AUTHENTICATED = 2,
}
export enum IosAuthorizationStatus {
	NOT_DETERMINED = 0,
	DENIED = 1,
	AUTHORIZED = 2,
	/** Notifications come without a sound, and the user was not asked yet. */
	PROVISIONAL = 3,
	EPHEMERAL = 4,
}
export interface NotificationPermissionsStatus extends PermissionResponse {
	android?: { importance: number; interruptionFilter?: number };
	macos?: {
		status: Exclude<IosAuthorizationStatus, IosAuthorizationStatus.EPHEMERAL>;
		allowsDisplayInNotificationCenter: boolean | null;
		allowsDisplayOnLockScreen: boolean | null;
		allowsAlert: boolean | null;
		allowsBadge: boolean | null;
		allowsSound: boolean | null;
		allowsCriticalAlerts: boolean | null;
		alertStyle: IosAlertStyle;
		allowsPreviews: IosAllowsPreviews;
		providesAppNotificationSettings: boolean;
	};
	ios?: {
		status: IosAuthorizationStatus;
		allowsDisplayInNotificationCenter: boolean | null;
		allowsDisplayOnLockScreen: boolean | null;
		allowsDisplayInCarPlay: boolean | null;
		allowsAlert: boolean | null;
		allowsBadge: boolean | null;
		allowsSound: boolean | null;
		allowsCriticalAlerts: boolean | null;
		alertStyle: IosAlertStyle;
		allowsPreviews: IosAllowsPreviews | null;
		providesAppNotificationSettings: boolean | null;
		allowsAnnouncements: boolean | null;
	};
}
export interface IosNotificationPermissionsRequest {
	allowAlert?: boolean;
	allowBadge?: boolean;
	allowSound?: boolean;
	allowDisplayInCarPlay?: boolean;
	/** Needs an entitlement from Apple. */
	allowCriticalAlerts?: boolean;
	provideAppNotificationSettings?: boolean;
	/** Does not ask the user, and shows notifications without a sound. */
	allowProvisional?: boolean;
}
export interface NotificationPermissionsRequest {
	ios?: IosNotificationPermissionsRequest;
	macos?: Omit<IosNotificationPermissionsRequest, "allowDisplayInCarPlay">;
	android?: object;
}

export enum AndroidNotificationVisibility {
	UNKNOWN = 0,
	PUBLIC = 1,
	PRIVATE = 2,
	SECRET = 3,
}
export enum AndroidAudioContentType {
	UNKNOWN = 0,
	SPEECH = 1,
	MUSIC = 2,
	MOVIE = 3,
	SONIFICATION = 4,
}
export enum AndroidImportance {
	UNKNOWN = 0,
	UNSPECIFIED = 1,
	NONE = 2,
	MIN = 3,
	LOW = 4,
	DEFAULT = 5,
	/** Comes down over what the user looks at. */
	HIGH = 6,
	MAX = 7,
}
export enum AndroidAudioUsage {
	UNKNOWN = 0,
	MEDIA = 1,
	VOICE_COMMUNICATION = 2,
	VOICE_COMMUNICATION_SIGNALLING = 3,
	ALARM = 4,
	NOTIFICATION = 5,
	NOTIFICATION_RINGTONE = 6,
	NOTIFICATION_COMMUNICATION_REQUEST = 7,
	NOTIFICATION_COMMUNICATION_INSTANT = 8,
	NOTIFICATION_COMMUNICATION_DELAYED = 9,
	NOTIFICATION_EVENT = 10,
	ASSISTANCE_ACCESSIBILITY = 11,
	ASSISTANCE_NAVIGATION_GUIDANCE = 12,
	ASSISTANCE_SONIFICATION = 13,
	GAME = 14,
}
export interface AudioAttributes {
	usage: AndroidAudioUsage;
	contentType: AndroidAudioContentType;
	flags: { enforceAudibility: boolean; requestHardwareAudioVideoSynchronization: boolean };
}
export type AudioAttributesInput = Partial<AudioAttributes>;
export interface NotificationChannel {
	id: string;
	name: string | null;
	importance: AndroidImportance;
	bypassDnd: boolean;
	description: string | null;
	groupId?: string | null;
	/** As `#AARRGGBB`. */
	lightColor: string;
	/** Android keeps this for the user: what an app sets is not used, and it says `UNKNOWN`. */
	lockscreenVisibility: AndroidNotificationVisibility;
	showBadge: boolean;
	sound: "default" | "custom" | null;
	audioAttributes: AudioAttributes;
	vibrationPattern: number[] | null;
	enableLights: boolean;
	enableVibrate: boolean;
}
export type NotificationChannelInput = Partial<
	Omit<NotificationChannel, "id" | "name" | "importance" | "audioAttributes" | "sound">
> & {
	name: string | null;
	importance: AndroidImportance;
	audioAttributes?: AudioAttributesInput;
	/** A file in the app's `res/raw`, "default", or `null` for none. */
	sound?: string | null;
};

export interface NativeDevicePushToken {
	type: "ios" | "android";
	data: string;
}
export interface WebDevicePushToken {
	type: "web";
	data: { endpoint: string; keys: { p256dh: string; auth: string } };
}
export type DevicePushToken = NativeDevicePushToken | WebDevicePushToken;
export type PushTokenListener = (token: DevicePushToken) => void;
export interface ExpoPushToken {
	type: "expo";
	data: string;
}

export interface NotificationHandler {
	/** Says what to do with a notification that comes while the app is open. It has 3 seconds. */
	handleNotification: (notification: Notification) => Promise<NotificationBehavior>;
	handleSuccess?: (notificationId: string) => void;
	handleError?: (notificationId: string, error: NotificationHandlingError) => void;
}
/** The handler took too long, and the notification was shown. */
export class NotificationTimeoutError extends Error {
	readonly code = "ERR_NOTIFICATION_TIMEOUT";
	info: { notification: Notification; id: string };
	constructor(id: string, notification: Notification) {
		super(`Notification handling timed out for ID ${id}.`);
		this.info = { id, notification };
	}
}
export type NotificationHandlingError = NotificationTimeoutError | Error;

/** What `actionIdentifier` is if the user tapped the notification itself. */
export const DEFAULT_ACTION_IDENTIFIER = "expo.modules.notifications.actions.DEFAULT";

/** What a task of `registerTaskAsync` returns on iOS, which tells iOS whether it fetched anything. */
export enum BackgroundNotificationTaskResult {
	NewData = 0,
	NoData = 1,
	Failed = 2,
}

/** What a task of `registerTaskAsync` gets: the push as Firebase or Apple's service sent it. */
export type NotificationTaskPayload = {
	/** Its title and body, or `null` for a push with data only. */
	notification: Record<string, unknown> | null;
	/** The push's data. `dataString` has it as JSON. */
	data: { dataString?: string; [key: string]: unknown };
	/** What Apple sent, untouched. @platform ios */
	aps?: Record<string, unknown>;
};
