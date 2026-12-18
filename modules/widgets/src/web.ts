import type { Subscription } from "sveltynx/module";
import type {
	LiveActivityFactory,
	LiveActivityLayoutFunction,
	Widget,
	WidgetLayout,
} from "./types.js";

export * from "./template.js";
export * from "./types.js";

/** A browser has no widgets. Everything here does nothing. */
export const isAvailable = false;
export const sharedDirectory = "";
export const reloadAllWidgets = async (): Promise<void> => {};
const none: Subscription = { remove() {} };

export function createWidget<Props extends object>(
	name: string,
	_layout: WidgetLayout<Props>,
): Widget<Props> {
	return {
		name,
		updateSnapshot: async () => {},
		updateTimeline: async () => {},
		getTimeline: async () => [],
		reload: async () => {},
		getInstancesAsync: async () => [],
		requestPinAsync: async () => false,
	};
}

export function createLiveActivity<Props extends object>(
	name: string,
	_layout: LiveActivityLayoutFunction<Props>,
): LiveActivityFactory<Props> {
	return {
		name,
		start: async () => {
			throw new Error("A browser has no Live Activities");
		},
		getInstances: () => [],
	};
}

export const areActivitiesEnabled = (): boolean => false;
export const addPushToStartTokenListener = (_listener: (token: string) => void): Subscription =>
	none;
