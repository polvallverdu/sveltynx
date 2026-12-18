import { nativeModule, type Subscription } from "sveltynx/module";
import { activityTemplate, propsText, widgetTemplate } from "./build.js";
import type {
	DismissalPolicy,
	LiveActivity,
	LiveActivityFactory,
	LiveActivityLayoutFunction,
	Widget,
	WidgetInstance,
	WidgetLayout,
	WidgetTimelineEntry,
} from "./types.js";

export * from "./template.js";
export * from "./types.js";

const widgets = nativeModule("Widgets");

/** Whether the app has widgets: false on the web. */
export const isAvailable: boolean = widgets.isAvailable;

/**
 * A `file://` folder that widgets and Live Activities can read pictures from. The App Group's on
 * iOS.
 */
export const sharedDirectory: string = widgets.isAvailable
	? widgets.call<string>("sharedDirectory")
	: "";

/** Draws every widget of the app again. */
export async function reloadAllWidgets(): Promise<void> {
	await widgets.callAsync("reloadAll");
}

/**
 * A widget that `widgets.widgets` in sveltynx.config.js lists under the same name. Its layout runs in
 * the app, with placeholders, each time the app updates it.
 */
export function createWidget<Props extends object>(
	name: string,
	layout: WidgetLayout<Props>,
): Widget<Props> {
	const timeline = (entries: WidgetTimelineEntry<Props>[]) =>
		widgets.callAsync(
			"updateTimeline",
			name,
			widgetTemplate(layout),
			entries.map(({ date, props }) => ({ date: date.getTime(), props: propsText(props) })),
		);
	return {
		name,
		async updateSnapshot(props) {
			await timeline([{ date: new Date(), props }]);
		},
		async updateTimeline(entries) {
			if (!entries.length) throw new TypeError("A timeline needs at least one entry");
			await timeline([...entries].sort((a, b) => a.date.getTime() - b.date.getTime()));
		},
		async getTimeline() {
			const entries = await widgets.callAsync<{ date: number; props: string }[]>(
				"getTimeline",
				name,
			);
			return entries.map(({ date, props }) => ({
				date: new Date(date),
				props: JSON.parse(props) as Props,
			}));
		},
		async reload() {
			await widgets.callAsync("reload", name, widgetTemplate(layout));
		},
		getInstancesAsync: () => widgets.callAsync<WidgetInstance[]>("instances", name),
		requestPinAsync: () => widgets.callAsync<boolean>("requestPin", name),
	};
}

/** The templates of every Live Activity, for those that a server starts. */
const templates = new Map<string, () => string>();
const saveTemplates = () =>
	widgets.call(
		"saveActivityTemplates",
		Object.fromEntries([...templates].map(([name, template]) => [name, template()])),
	);

class NativeLiveActivity<Props> implements LiveActivity<Props> {
	constructor(
		readonly id: string,
		readonly name: string,
	) {}

	async update(props: Props): Promise<void> {
		await widgets.callAsync("updateActivity", this.id, propsText(props));
	}

	async end(policy: DismissalPolicy = "default", props?: Props): Promise<void> {
		const after = typeof policy === "object" ? policy.after.getTime() : null;
		const kind = typeof policy === "object" ? "after" : policy;
		await widgets.callAsync(
			"endActivity",
			this.id,
			kind,
			after,
			props === undefined ? null : propsText(props),
		);
	}

	getPushToken(): Promise<string | null> {
		return widgets.callAsync<string | null>("activityPushToken", this.id);
	}

	addPushTokenListener(listener: (token: string) => void): Subscription {
		return widgets.on<string>(`token:${this.id}`, listener);
	}
}

/**
 * A Live Activity on iOS 16.1 and newer, and an ongoing notification with progress on Android,
 * which Android 16 shows as a Live Update.
 */
export function createLiveActivity<Props extends object>(
	name: string,
	layout: LiveActivityLayoutFunction<Props>,
): LiveActivityFactory<Props> {
	const template = () => activityTemplate(layout);
	templates.set(name, template);
	return {
		name,
		async start(props, url) {
			const id = await widgets.callAsync<string>(
				"startActivity",
				name,
				template(),
				propsText(props),
				url ?? null,
			);
			return new NativeLiveActivity<Props>(id, name);
		},
		getInstances: () =>
			widgets
				.call<string[]>("activities", name)
				.map((id) => new NativeLiveActivity<Props>(id, name)),
	};
}

/** Whether the user allows Live Activities (iOS) or notifications (Android) for the app. */
export const areActivitiesEnabled = (): boolean => widgets.call<boolean>("activitiesEnabled");

/**
 * iOS 17.2: the token a server starts Live Activities with. It also leaves every Live Activity's
 * template where the extension finds it, since a server cannot send one. Android has no such token,
 * but keeps the templates too, for a start through Firebase.
 */
export function addPushToStartTokenListener(listener: (token: string) => void): Subscription {
	saveTemplates();
	return widgets.on<string>("pushToStartToken", listener);
}
