import { NativeError, type Subscription } from "sveltynx/module";
import { latestAction, QuickActionBase } from "./reactive.js";
import type { Action } from "./types.js";

export type { Action, AppleBuiltInIcons } from "./types.js";

/**
 * A browser has no menu on the app's icon. The manifest's `shortcuts` open pages, and
 * `sveltynx.config.js` lists the quick actions that have an `href` there.
 */
export const initial: Action | undefined = undefined;
export const maxCount: number | undefined = undefined;

/** Does nothing, as in expo-quick-actions, since a page cannot change the manifest's shortcuts. */
export async function setItems<TAction extends Action = Action>(_data?: TAction[]): Promise<void> {}

export async function isSupported(): Promise<boolean> {
	return false;
}

export function addListener<TAction extends Action = Action>(
	_listener: (action: TAction) => void,
): Subscription {
	return { remove() {} };
}

const latest = latestAction(undefined, addListener);

export class QuickAction extends QuickActionBase {
	constructor() {
		super(latest);
	}
}

export async function isPinShortcutSupportedAsync(): Promise<boolean> {
	return false;
}

export async function requestPinShortcutAsync(_action: Action): Promise<boolean> {
	throw new NativeError("ERR_UNAVAILABLE", "A browser cannot put a shortcut on the home screen");
}
