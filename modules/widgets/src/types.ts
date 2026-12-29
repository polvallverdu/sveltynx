import type { Subscription } from "sveltynx/module";
import type { Child, Placeholders, Value } from "./template.js";

/** The sizes of a widget, by Expo's names. The `accessory` ones are on the iOS lock screen. */
export const WIDGET_FAMILIES = [
	"systemSmall",
	"systemMedium",
	"systemLarge",
	"accessoryCircular",
	"accessoryRectangular",
	"accessoryInline",
] as const;
export type WidgetFamily = (typeof WIDGET_FAMILIES)[number];

export interface WidgetEnvironment {
	/** A real value, not a placeholder: the layout runs once for each family. */
	family: WidgetFamily;
}

/** Draws a widget. `props` are placeholders, which the phone fills in each time it draws. */
export type WidgetLayout<Props> = (
	props: Placeholders<Props>,
	environment: WidgetEnvironment,
) => Child;

export interface WidgetTimelineEntry<Props> {
	date: Date;
	props: Props;
}

/** One placed on a home or lock screen. */
export interface WidgetInstance {
	family: WidgetFamily;
	/** Android's id for it. */
	id?: number;
}

export interface Widget<Props> {
	readonly name: string;
	/** Shows these props now. */
	updateSnapshot(props: Props): Promise<void>;
	/** Each entry is shown from its date on, without the app. */
	updateTimeline(entries: WidgetTimelineEntry<Props>[]): Promise<void>;
	getTimeline(): Promise<WidgetTimelineEntry<Props>[]>;
	/** Draws it again, with the template of this version of the app. */
	reload(): Promise<void>;
	/** Those on the home and lock screens. */
	getInstancesAsync(): Promise<WidgetInstance[]>;
	/**
	 * Android: asks the launcher to put it on the home screen. The launcher asks the user, and this is
	 * `true` once it asked. `false` where the launcher cannot, and always on iOS.
	 */
	requestPinAsync(): Promise<boolean>;
}

/** What a Live Activity shows. Each part is an element, with placeholders for its props. */
export interface LiveActivityLayout {
	/** The lock screen, and the banner on phones without a Dynamic Island. */
	banner: Child;
	/** The banner on Apple Watch and in CarPlay. iOS 18. */
	bannerSmall?: Child;
	compactLeading?: Child;
	compactTrailing?: Child;
	minimal?: Child;
	expandedLeading?: Child;
	expandedCenter?: Child;
	expandedTrailing?: Child;
	expandedBottom?: Child;
	/** Android: the parts of the ongoing notification, which Android 16 shows as a Live Update. */
	android?: AndroidLiveUpdate;
}

export interface AndroidLiveUpdate {
	title: Value<string>;
	text?: Value<string>;
	/** From 0 to 1. Without it, no bar. */
	progress?: Value<number>;
	/** Android 16: the status bar's chip. At most about 7 characters show. */
	shortText?: Value<string>;
	/** Counts down to this date, or up from it: a date, an ISO text or milliseconds. */
	timer?: Value<number | string | Date>;
	/**
	 * Android 8 and newer take the notification away at this date by themselves, also with the app
	 * closed: a date, an ISO text or milliseconds. Each update says it anew: a later date moves it, and
	 * without one the notification stays until `end`. One that starts or is updated after its date does
	 * not show. A location service's notification, which `replaces` stands in for, stays.
	 */
	dismissAt?: Value<number | string | Date | null | undefined>;
	/** A drawable of the app, such as `ic_notification`. The app's icon without it. */
	icon?: string;
	/** The accent color. */
	color?: Value<string>;
	/**
	 * Takes the place of the notification that `foregroundService` of `@sveltynx/location` shows, so an
	 * app that follows the phone has one notification and not two.
	 */
	replaces?: "location";
}

export type LiveActivityLayoutFunction<Props> = (props: Placeholders<Props>) => LiveActivityLayout;

export type DismissalPolicy = "default" | "immediate" | { after: Date };

export interface LiveActivity<Props> {
	readonly id: string;
	readonly name: string;
	update(props: Props): Promise<void>;
	/** `default` keeps it on the lock screen for up to four hours, on iOS. */
	end(policy?: DismissalPolicy, props?: Props): Promise<void>;
	/**
	 * iOS: the ActivityKit push token of this activity, in hex, once iOS gives one. It needs
	 * `widgets.enablePushNotifications`. Android: always `null`: a server uses the device's FCM token
	 * and `id`.
	 */
	getPushToken(): Promise<string | null>;
	addPushTokenListener(listener: (token: string) => void): Subscription;
}

export interface LiveActivityFactory<Props> {
	readonly name: string;
	/** Starts one. A tap opens `url`, a link of the app. */
	start(props: Props, url?: string): Promise<LiveActivity<Props>>;
	/** Those that run now, also those a server started. */
	getInstances(): LiveActivity<Props>[];
}
