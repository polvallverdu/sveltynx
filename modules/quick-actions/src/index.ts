import { NativeError, nativeModule, type Subscription } from "sveltynx/module";
import { latestAction, QuickActionBase } from "./reactive.js";
import type { Action } from "./types.js";

export type { Action, AppleBuiltInIcons } from "./types.js";

const quickActions = nativeModule("QuickActions");

/** Only what a property list and Android's intents can hold. */
function clean(action: Action): Action {
	if (!action || typeof action.id !== "string" || typeof action.title !== "string")
		throw new NativeError("ERR_INVALID_ARGUMENT", "An action needs an id and a title");
	const params = action.params
		? Object.fromEntries(Object.entries(action.params).filter(([, value]) => value != null))
		: null;
	return {
		id: action.id,
		title: action.title,
		subtitle: action.subtitle ?? null,
		icon: action.icon ?? null,
		params,
	};
}

/** The action that started the app, if one did. */
export const initial: Action | undefined = quickActions.isAvailable
	? (quickActions.call<Action | null>("initial") ?? undefined)
	: undefined;

/** How many actions the menu shows: 4 on iOS, and what the phone says on Android. */
export const maxCount: number | undefined = quickActions.isAvailable
	? (quickActions.call<number | null>("maxCount") ?? undefined)
	: undefined;

/**
 * Puts these actions in the menu of the app's icon, in place of the ones the app set before and of
 * `quickActions.actions` of `sveltynx.config.js`. Nothing, or an empty list, empties it.
 */
export async function setItems<TAction extends Action = Action>(data?: TAction[]): Promise<void> {
	await quickActions.callAsync("setItems", (data ?? []).map(clean));
}

/** Whether the phone has a menu on the app's icon: Android 7.1 and newer, and iOS. */
export async function isSupported(): Promise<boolean> {
	return quickActions.isAvailable && quickActions.callAsync<boolean>("isSupported");
}

/** Tells of each action that the user chooses while the app runs. `initial` has the one that started it. */
export function addListener<TAction extends Action = Action>(
	listener: (action: TAction) => void,
): Subscription {
	return quickActions.on<TAction>("quickAction", listener);
}

const latest = latestAction(initial, (listener) =>
	quickActions.isAvailable ? addListener(listener) : { remove() {} },
);

/** `new QuickAction().current` is the last action that opened the app, as Expo's `useQuickAction`. */
export class QuickAction extends QuickActionBase {
	constructor() {
		super(latest);
	}
}

/**
 * Whether the launcher can take a shortcut of the app's own, which `requestPinShortcutAsync` asks
 * for: Android 8 and newer, with a launcher that allows it. iOS has none.
 */
export async function isPinShortcutSupportedAsync(): Promise<boolean> {
	return quickActions.isAvailable && quickActions.callAsync<boolean>("isPinShortcutSupported");
}

/**
 * Asks the user to put a shortcut to the action on the home screen. Android shows its own dialog,
 * and the shortcut gives the app the action as the menu's do. `false` when the launcher cannot.
 * It is not in expo-quick-actions. iOS has no such shortcuts and throws `ERR_UNAVAILABLE`.
 */
export async function requestPinShortcutAsync(action: Action): Promise<boolean> {
	return quickActions.callAsync<boolean>("requestPinShortcut", clean(action));
}
