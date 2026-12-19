import { device } from "sveltynx/device";
import { elementId, nativeModule } from "sveltynx/module";
import { desktopElementFrame } from "sveltynx/renderer";

/** Whether the app runs in a desktop window, where Lynx draws the controls in the system's look. */
export const isDesktop = () => device.platform === "desktop";

/** Which look the drawn controls have: AppKit's on macOS, Fluent's on Windows and Linux. */
export const look = () => (device.desktopOs && device.desktopOs !== "macos" ? "fluent" : "mac");

/**
 * Where an element is in the window, or null when it is not visible.
 * @returns {Promise<{ left: number, top: number, width: number, height: number } | null>}
 */
export const frameOf = (target) => desktopElementFrame(elementId(target));

/**
 * Opens the system's menu under an element and gives the index of the item the user chose, or null.
 * `items` are `{ text, checked, disabled }`.
 */
export async function popUp(target, items) {
	const frame = await frameOf(target);
	if (!frame || !items.length) return null;
	return nativeModule("Dialogs").callAsync("menu", frame, items);
}
