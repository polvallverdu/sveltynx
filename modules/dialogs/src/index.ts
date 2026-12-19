import { device } from "sveltynx/device";
import { elementId, NativeError, nativeModule } from "sveltynx/module";
import { desktopElementFrame } from "sveltynx/renderer";
import { answer, type Mode, question } from "./time.js";
import type {
	ActionSheetOptions,
	AlertButton,
	ConfirmOptions,
	MenuItem,
	PickerOptions,
	TimePickerOptions,
} from "./types.js";

export { fromLocalText, toLocalText } from "./time.js";
export type * from "./types.js";

const dialogs = nativeModule("Dialogs");

/** Only what the phone knows, as an app's objects can have more. */
const plain = (buttons: readonly AlertButton[]) =>
	buttons.map(({ text, style }) => ({ text, style }));

/** The place of the chosen button in the list, or null for the one that cancels. */
const chosen = (buttons: readonly AlertButton[], index: number | null) =>
	index === null || buttons[index]?.style === "cancel" ? null : index;

/**
 * Says something, or asks it, with one to three buttons. Gives the index of the button that the user
 * chose, and null if they canceled. With one button, or with one of style `cancel`, the user can
 * also go back or tap next to it. Without buttons it has "OK".
 */
export async function alert(
	title: string,
	message?: string,
	buttons: readonly AlertButton[] = [{}],
): Promise<number | null> {
	if (!buttons.length || buttons.length > 3)
		throw new RangeError("An alert has one to three buttons. Use showActionSheet for more");
	return chosen(buttons, await dialogs.callAsync("alert", title, message, plain(buttons)));
}

/** Asks whether to do something. Gives true if the user wants to, and false for anything else. */
export async function confirm(
	title: string,
	message?: string,
	{ ok, cancel, destructive }: ConfirmOptions = {},
): Promise<boolean> {
	const style = destructive ? "destructive" : "default";
	return (
		(await alert(title, message, [
			{ text: cancel, style: "cancel" },
			{ text: ok, style },
		])) === 1
	);
}

/**
 * A list of things to do that comes from the bottom of the screen. Gives the index of the one that
 * the user chose, and null if they canceled.
 */
export async function showActionSheet(
	buttons: readonly AlertButton[],
	{ title, message, at }: ActionSheetOptions = {},
): Promise<number | null> {
	const options = { title, message, at: at && elementId(at) };
	return chosen(buttons, await dialogs.callAsync("actionSheet", plain(buttons), options));
}

/**
 * A menu next to what the user tapped: the event of that tap, or an element from `bind:this`. Gives
 * the index of the item that the user chose, and null if they chose none.
 */
export async function showMenu(
	at: Event | Element,
	items: readonly MenuItem[],
): Promise<number | null> {
	const list = items.map(({ text, icon, checked, disabled, style }) => ({
		text,
		icon: icon && path(icon),
		checked,
		disabled,
		style,
	}));
	const id = elementId(at);
	if (device.platform === "desktop" && list.length) {
		const frame = await desktopElementFrame(id);
		if (!frame)
			throw new NativeError("ERR_ELEMENT_GONE", "The menu's element is no longer visible");
		return dialogs.callAsync("menu", frame, list);
	}
	return dialogs.callAsync("menu", id, list);
}

/** As in `Icon`: a line that starts with `m` starts from the corner, not where the last one ended. */
const path = (icon: string | string[]) =>
	[icon]
		.flat()
		.map((line) => `M0 0${line}`)
		.join("");

async function pick(mode: Mode, options: TimePickerOptions): Promise<Date | null> {
	const asked = question(mode, options);
	const { title, is24Hour } = options;
	const text = await dialogs.callAsync<string | null>("pick", { ...asked, title, is24Hour });
	return text === null ? null : answer(asked, text, options.value);
}

/**
 * Lets the user choose a day. Gives the start of that day in the phone's time zone, and null if the
 * user canceled. Read it with `getFullYear()`, `getMonth()` and `getDate()`, or with `toLocalText`:
 * `toISOString()` gives the time in UTC, which can be the day before.
 */
export const pickDate = (options: PickerOptions = {}) => pick("date", options);

/**
 * Lets the user choose a time. Gives that time, in the phone's time zone, on the day of `value` or
 * today, and null if the user canceled. Read it with `getHours()` and `getMinutes()`.
 */
export const pickTime = (options: TimePickerOptions = {}) => pick("time", options);

/** Lets the user choose a day and then a time, both in the phone's time zone. Null if they canceled. */
export const pickDateTime = (options: TimePickerOptions = {}) => pick("datetime", options);

/** Closes what this package has open, as if the user canceled. A page can do it when it goes away. */
export function dismiss(): void {
	if (device.platform === "desktop") {
		if (dialogs.isAvailable) void dialogs.callAsync("dismiss");
		return;
	}
	dialogs.call("dismiss");
}
